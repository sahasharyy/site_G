/**
 * Admin security over HTTP (D1) — the four checks the brief names.
 *
 *   1. a new route under /api/admin with no guard of its own is still closed;
 *   2. a revoked session stops working immediately;
 *   3. ten failed sign-ins from one address and it stops answering;
 *   4. the server refuses to start without ADMIN_SESSION_SECRET.
 *
 * The fourth spawns a server of its own on another port, because the only
 * honest way to check "it does not start" is to try to start it.
 */

import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createServer } from "node:net";
import { readFile, writeFile } from "node:fs/promises";
import { PrismaClient } from "../../src/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { revokeAllSessions } from "../../src/lib/admin-session";
import { E2E_TOTP_SECRET, freshCode } from "../helpers/two-factor";

const BASE = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";

/**
 * An account belonging to this suite alone.
 *
 * Sharing the deployment's admin account across suites was a real bug: the
 * revocation test below signs that account out *everywhere*, which silently
 * killed the session another suite was holding, and both only failed when run
 * together. A suite that destroys shared state has to own that state.
 */
const USERNAME = `e2e-sec-${Date.now()}`;
const PASSWORD = "e2e-security-suite-password";

let prisma: PrismaClient;
let userId: number;

before(async () => {
  const connectionString = process.env.DATABASE_URL;
  assert.ok(connectionString, "DATABASE_URL is required");
  prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });

  const { hashPassword } = await import("../../src/lib/admin-auth");
  const user = await prisma.adminUser.create({
    data: { username: USERNAME, passwordHash: hashPassword(PASSWORD), role: "OWNER", totpSecret: E2E_TOTP_SECRET },
  });
  userId = user.id;
});

after(async () => {
  if (userId) {
    await prisma.adminSession.deleteMany({ where: { userId } });
    await prisma.adminUser.delete({ where: { id: userId } }).catch(() => {});
  }
  await prisma?.$disconnect();
});

/** Sign in and return the session cookie, from a distinct address each time. */
async function signIn(ip: string): Promise<string> {
  const res = await fetch(`${BASE}/api/admin/login`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": ip },
    body: JSON.stringify({ username: USERNAME, password: PASSWORD, code: await freshCode(prisma, USERNAME) }),
    redirect: "manual",
  });
  assert.equal(res.status, 200, `sign-in failed: ${await res.text()}`);
  const cookie = res.headers
    .getSetCookie()
    .find((c) => c.startsWith("geberit_admin="))
    ?.split(";")[0];
  assert.ok(cookie, "no session cookie was set");
  return cookie;
}

const randomIp = (prefix: string) => `${prefix}.${Math.floor(Math.random() * 250) + 1}`;


/** Ask the OS for a port nobody is using. */
function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      const port = typeof address === "object" && address ? address.port : 0;
      server.close(() => (port ? resolve(port) : reject(new Error("no port"))));
    });
  });
}

describe("the admin panel is closed by default", () => {
  test("pages redirect to the login form, APIs answer 401", async () => {
    for (const path of ["/admin", "/admin/users"]) {
      const res = await fetch(`${BASE}${path}`, { redirect: "manual" });
      assert.ok(
        res.status === 307 || res.status === 302,
        `${path} should redirect when signed out, got ${res.status}`
      );
      assert.match(res.headers.get("location") ?? "", /\/admin\/login/);
    }
    for (const path of ["/api/admin/users"]) {
      const res = await fetch(`${BASE}${path}`, { redirect: "manual" });
      assert.equal(res.status, 401, `${path} should be 401 when signed out`);
    }
  });

  test("a new route with no guard of its own is protected anyway", async () => {
    // src/app/api/admin/guard-probe/route.ts checks nothing at all. If the
    // guard ever moves back into the individual routes, this starts answering.
    const anonymous = await fetch(`${BASE}/api/admin/guard-probe`, { redirect: "manual" });
    assert.equal(anonymous.status, 401, "an unguarded admin route answered a stranger");

    const cookie = await signIn(randomIp("10.20.1"));
    const authorised = await fetch(`${BASE}/api/admin/guard-probe`, { headers: { cookie } });
    assert.equal(authorised.status, 200, "the probe route should exist and be reachable when signed in");
    assert.deepEqual(await authorised.json(), { reached: true });
  });

  test("the login form itself stays reachable, or nobody could ever sign in", async () => {
    const res = await fetch(`${BASE}/admin/login`, { redirect: "manual" });
    assert.equal(res.status, 200);
  });

  test("a near-miss on the allow-list is not admitted", async () => {
    // The allow-list is exact matches, so this must not slip through on a
    // prefix comparison.
    const res = await fetch(`${BASE}/admin/login-not-really`, { redirect: "manual" });
    assert.ok(res.status !== 200, `unexpected 200 for a near-miss path`);
  });

  test("a client cannot announce its own session with a header", async () => {
    const res = await fetch(`${BASE}/api/admin/guard-probe`, {
      headers: { "x-admin-session": JSON.stringify({ uid: 1, role: "OWNER" }) },
      redirect: "manual",
    });
    assert.equal(res.status, 401, "a forged session header was accepted");
  });
});

describe("a revoked session stops working immediately", () => {
  test("200 before, 401 after, with no restart in between", async () => {
    const cookie = await signIn(randomIp("10.20.2"));

    const before = await fetch(`${BASE}/api/admin/guard-probe`, { headers: { cookie } });
    assert.equal(before.status, 200);

    await revokeAllSessions(prisma, userId);

    const after = await fetch(`${BASE}/api/admin/guard-probe`, { headers: { cookie } });
    assert.equal(after.status, 401, "a revoked session was still accepted");

    const page = await fetch(`${BASE}/admin`, { headers: { cookie }, redirect: "manual" });
    assert.ok(page.status === 307 || page.status === 302, "a revoked session still opened a page");
  });

  test("signing out revokes the session rather than only dropping the cookie", async () => {
    const cookie = await signIn(randomIp("10.20.3"));
    const out = await fetch(`${BASE}/api/admin/logout`, { method: "POST", headers: { cookie } });
    assert.equal(out.status, 200);

    // The same token, replayed by someone who had copied it, must be dead.
    const replay = await fetch(`${BASE}/api/admin/guard-probe`, { headers: { cookie } });
    assert.equal(replay.status, 401, "the token still worked after signing out");
  });
});

describe("sign-in cannot be brute-forced for free", () => {
  test("ten failures from one address, and the eleventh is refused", async () => {
    const ip = randomIp("10.21.9");
    const attempt = (password: string) =>
      fetch(`${BASE}/api/admin/login`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-forwarded-for": ip },
        body: JSON.stringify({ username: USERNAME, password }),
        redirect: "manual",
      });

    for (let i = 1; i <= 10; i++) {
      const res = await attempt("definitely-not-the-password");
      assert.equal(res.status, 401, `attempt ${i} should be a plain rejection`);
    }

    const eleventh = await attempt("definitely-not-the-password");
    assert.equal(eleventh.status, 429, "the eleventh attempt was not refused");
    assert.ok(eleventh.headers.get("retry-after"), "a 429 should say when to come back");

    // Even the right password is refused while the block stands — otherwise the
    // limit is no obstacle to someone who is guessing.
    const correct = await attempt(PASSWORD);
    assert.equal(correct.status, 429, "the block was bypassed by guessing correctly");
  });

  test("one address being blocked does not lock anybody else out", async () => {
    const blocked = randomIp("10.22.9");
    for (let i = 0; i < 11; i++) {
      await fetch(`${BASE}/api/admin/login`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-forwarded-for": blocked },
        body: JSON.stringify({ username: USERNAME, password: "wrong" }),
      });
    }
    // A colleague elsewhere signs in perfectly normally.
    const cookie = await signIn(randomIp("10.23.9"));
    assert.ok(cookie);
  });

  test("the answer does not say whether the account exists", async () => {
    const ask = (username: string) =>
      fetch(`${BASE}/api/admin/login`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-forwarded-for": randomIp("10.24.9") },
        body: JSON.stringify({ username, password: "wrong" }),
      });

    const known = await ask(USERNAME);
    const unknown = await ask("definitely-no-such-person");
    assert.equal(known.status, unknown.status);
    assert.deepEqual(await known.json(), await unknown.json());
  });
});

describe("the server will not start without a session secret", () => {
  test("it exits non-zero and says which variable is missing", async () => {
    // `next start` reads .env from disk regardless of the process environment,
    // so the variable has to be absent from the file for this to mean anything.
    // An earlier version of this check passed while the secret was still being
    // loaded from .env behind its back.
    //
    // CI has no .env at all — its configuration is the job's environment — so
    // a missing file means there is nothing on disk to remove, not a failure.
    const envPath = ".env";
    const original = await readFile(envPath, "utf8").catch((error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") return null;
      throw error;
    });

    try {
      if (original !== null) {
        const without = original
          .split("\n")
          .filter((line) => !line.startsWith("ADMIN_SESSION_SECRET"))
          .join("\n");
        await writeFile(envPath, without, "utf8");
      }

      // The variable must also be absent from the environment this process
      // hands the child. `execFile` inherits `process.env` by default, and the
      // test runner has already loaded .env into it — so without this the child
      // received the secret anyway and the check silently passed on nothing.
      const childEnv = { ...process.env };
      delete childEnv.ADMIN_SESSION_SECRET;

      // A free port chosen at run time. A fixed one is a trap here: `next start`
      // leaves a detached child holding the port when its parent is killed, so
      // a previous run of this very test can make the next one fail to bind and
      // look like a pass.
      const port = await freePort();

      const result = await new Promise<{ code: number | null; output: string }>((resolve) => {
        const child = execFile(
          "npx",
          ["next", "start", "-p", String(port)],
          { timeout: 60_000, env: childEnv },
          (error, stdout, stderr) => {
            resolve({
              code: (error as NodeJS.ErrnoException & { code?: number })?.code ?? 0,
              output: `${stdout}\n${stderr}`,
            });
          }
        );
        child.on("error", () => resolve({ code: -1, output: "spawn failed" }));
      });

      assert.ok(
        !/EADDRINUSE/.test(result.output),
        "port 3199 was busy, so this checked nothing — rerun with it free"
      );
      assert.notEqual(result.code, 0, "the server started without a session secret");
      assert.match(
        result.output,
        /ADMIN_SESSION_SECRET is not set/,
        "the failure did not name the missing variable"
      );
      // Not merely a stack trace: the message has to tell an operator what to do.
      assert.match(result.output, /randomBytes/, "the message should say how to generate one");
    } finally {
      if (original !== null) await writeFile(envPath, original, "utf8");
    }
  });
});

describe("headers that keep the site from being framed or sniffed (QA M7)", () => {
  for (const path of ["/uk", "/uk/request", "/admin/login"]) {
    test(path, async () => {
      const res = await fetch(BASE + path);
      assert.match(res.headers.get("content-security-policy") ?? "", /frame-ancestors 'none'/);
      assert.equal(res.headers.get("x-frame-options"), "DENY");
      assert.equal(res.headers.get("x-content-type-options"), "nosniff");
      assert.equal(res.headers.get("referrer-policy"), "strict-origin-when-cross-origin");
      assert.equal(res.headers.get("x-powered-by"), null, "the framework is announced");
    });
  }
});

describe("cross-site writes to the admin API are refused (QA M8)", () => {
  const create = async (cookie: string, headers: Record<string, string>, body: string) =>
    fetch(`${BASE}/api/admin/users`, { method: "POST", headers: { cookie, ...headers }, body });
  const payload = () => JSON.stringify({ username: `e2e-csrf-${Date.now()}`, password: "csrf-csrf-csrf-1", role: "EDITOR" });

  test("the owner's cookie with a foreign Origin creates nobody", async () => {
    const cookie = await signIn(randomIp("10.40.0"));
    const res = await create(cookie, { origin: "https://evil.example", "content-type": "application/json" }, payload());
    assert.equal(res.status, 403);
  });

  test("a text/plain body — what a cross-site form sends without a preflight — is refused", async () => {
    const cookie = await signIn(randomIp("10.41.0"));
    const res = await create(cookie, { "content-type": "text/plain" }, payload());
    assert.equal(res.status, 415);
  });

  test("a browser's own cross-site marker is enough", async () => {
    const cookie = await signIn(randomIp("10.42.0"));
    const res = await create(cookie, { "sec-fetch-site": "cross-site", "content-type": "application/json" }, payload());
    assert.equal(res.status, 403);
  });

  test("the panel's own requests still work", async () => {
    const cookie = await signIn(randomIp("10.43.0"));
    const res = await create(cookie, { origin: BASE, "sec-fetch-site": "same-origin", "content-type": "application/json" }, payload());
    const text = await res.text();
    assert.equal(res.status, 200, text);
    const { user } = JSON.parse(text) as { user: { id: number } };
    await prisma.adminUser.delete({ where: { id: user.id } });
  });

  test("signing in from a foreign page is refused too", async () => {
    const res = await fetch(`${BASE}/api/admin/login`, {
      method: "POST",
      headers: { origin: "https://evil.example", "content-type": "application/json", "x-forwarded-for": randomIp("10.44.0") },
      body: JSON.stringify({ username: USERNAME, password: PASSWORD }),
    });
    assert.equal(res.status, 403);
  });
});

describe("the sign-in page (QA)", () => {
  test("is in Ukrainian, has a heading, and suggests no username", async () => {
    const html = await (await fetch(`${BASE}/admin/login`)).text();
    assert.match(html, /<h1[^>]*>Вхід в адміністрування<\/h1>/);
    assert.doesNotMatch(html, /promo codes|Sign in to manage/i, "stale English copy about features that do not exist");
    assert.doesNotMatch(html, /autoComplete="username"[^>]*value="admin"|value="admin"[^>]*autoComplete="username"/i);
  });
});

describe("admin passwords are at least 12 characters (QA)", () => {
  test("eleven is refused, in Ukrainian; twelve is accepted", async () => {
    const cookie = await signIn(randomIp("10.45.0"));
    const post = (password: string) =>
      fetch(`${BASE}/api/admin/users`, {
        method: "POST",
        headers: { cookie, "content-type": "application/json" },
        body: JSON.stringify({ username: `e2e-pw-${Date.now()}-${password.length}`, password, role: "EDITOR" }),
      });
    const short = await post("a".repeat(11));
    assert.equal(short.status, 400);
    assert.match(((await short.json()) as { error: string }).error, /щонайменше 12 символів/);
    const ok = await post("b".repeat(12));
    const text = await ok.text();
    assert.equal(ok.status, 200, text);
    await prisma.adminUser.delete({ where: { id: (JSON.parse(text) as { user: { id: number } }).user.id } });
  });
});

describe("an old password hash is replaced at the next sign-in", () => {
  test("a 2^14 hash becomes a 2^16 one, and the password still works", async () => {
    const { scryptSync, randomBytes } = await import("node:crypto");
    const salt = randomBytes(16).toString("hex");
    const name = `e2e-rehash-${Date.now()}`;
    const user = await prisma.adminUser.create({
      data: { username: name, passwordHash: `${salt}:${scryptSync("rehash-password-12", salt, 64).toString("hex")}`, role: "EDITOR", totpSecret: E2E_TOTP_SECRET },
    });
    try {
      const signIn = async () =>
        fetch(`${BASE}/api/admin/login`, {
          method: "POST",
          headers: { "content-type": "application/json", "x-forwarded-for": randomIp("10.47.0") },
          body: JSON.stringify({ username: name, password: "rehash-password-12", code: await freshCode(prisma, name) }),
        });
      assert.equal((await signIn()).status, 200);
      const after = await prisma.adminUser.findUniqueOrThrow({ where: { id: user.id } });
      assert.match(after.passwordHash, /^scrypt:65536:/);
      assert.equal((await signIn()).status, 200, "the replaced hash does not accept the same password");
    } finally {
      await prisma.adminSession.deleteMany({ where: { userId: user.id } });
      await prisma.adminUser.delete({ where: { id: user.id } });
    }
  });
});

describe("two-factor sign-in, required of every account (owner's decision after the threat assessment)", () => {
  const login = (username: string, password: string, code?: string) =>
    fetch(`${BASE}/api/admin/login`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": randomIp("10.60.0") },
      body: JSON.stringify(code === undefined ? { username, password } : { username, password, code }),
      redirect: "manual",
    });
  const sessionCookie = (res: Response) => res.headers.getSetCookie().find((c) => c.startsWith("geberit_admin="));

  test("the right password alone opens nothing; a wrong code neither", async () => {
    const alone = await login(USERNAME, PASSWORD);
    assert.equal(alone.status, 401);
    assert.equal(sessionCookie(alone), undefined, "a session was opened on the password alone");
    assert.deepEqual(await alone.json(), { next: "code", error: "code_required" });

    await prisma.adminUser.update({ where: { username: USERNAME }, data: { totpLastStep: null } });
    const { codeForStep, stepAt } = await import("../../src/lib/totp");
    const right = codeForStep(E2E_TOTP_SECRET, stepAt());
    const wrong = right === "000000" ? "111111" : "000000";
    const bad = await login(USERNAME, PASSWORD, wrong);
    assert.equal(bad.status, 401);
    assert.equal(sessionCookie(bad), undefined);
    assert.equal(((await bad.json()) as { error: string }).error, "invalid_code");
  });

  test("a code is good once", async () => {
    const code = await freshCode(prisma, USERNAME);
    const first = await login(USERNAME, PASSWORD, code);
    assert.equal(first.status, 200);
    assert.ok(sessionCookie(first));
    const replay = await login(USERNAME, PASSWORD, code);
    assert.equal(replay.status, 401, "the same code opened a second session");
    assert.equal(sessionCookie(replay), undefined);
  });

  test("a first sign-in sets the app up, and only a code from it lets the account in", async () => {
    const { hashPassword } = await import("../../src/lib/admin-auth");
    const { codeForStep, stepAt } = await import("../../src/lib/totp");
    const name = `e2e-enrol-${Date.now()}`;
    const user = await prisma.adminUser.create({ data: { username: name, passwordHash: hashPassword("enrol-password-12"), role: "EDITOR" } });
    try {
      // A wrong password learns nothing about the setup.
      const stranger = await login(name, "not-the-password");
      assert.deepEqual(await stranger.json(), { error: "invalid_credentials" });

      const first = await login(name, "enrol-password-12");
      assert.equal(first.status, 401);
      assert.equal(sessionCookie(first), undefined);
      const offer = (await first.json()) as { next: string; secret: string; qr: string; uri: string };
      assert.equal(offer.next, "enroll");
      assert.match(offer.qr, /^data:image\/gif;base64,/);
      assert.match(offer.uri, /^otpauth:\/\/totp\//);
      const secret = offer.secret.replace(/ /g, "");
      assert.equal(new URL(offer.uri).searchParams.get("secret"), secret);

      // A reload offers the same secret, so a scanned QR code still works.
      const again = (await (await login(name, "enrol-password-12")).json()) as { secret: string };
      assert.equal(again.secret.replace(/ /g, ""), secret);

      const wrong = await login(name, "enrol-password-12", "000000" === codeForStep(secret, stepAt()) ? "111111" : "000000");
      assert.equal(wrong.status, 401);
      assert.equal(((await wrong.json()) as { next: string }).next, "enroll", "a wrong code finished the setup");

      const done = await login(name, "enrol-password-12", codeForStep(secret, stepAt()));
      assert.equal(done.status, 200);
      assert.ok(sessionCookie(done));
      const after = await prisma.adminUser.findUniqueOrThrow({ where: { id: user.id } });
      assert.equal(after.totpSecret, secret);
      assert.equal(after.totpPendingSecret, null);

      // From now on the account is asked for a code, not shown a QR code.
      const next = await login(name, "enrol-password-12");
      assert.deepEqual(await next.json(), { next: "code", error: "code_required" });
    } finally {
      await prisma.adminSession.deleteMany({ where: { userId: user.id } });
      await prisma.adminUser.delete({ where: { id: user.id } });
    }
  });

  test("the owner can reset a lost phone — which also signs the account out — and an editor cannot", async () => {
    const { hashPassword } = await import("../../src/lib/admin-auth");
    const name = `e2e-reset-${Date.now()}`;
    const user = await prisma.adminUser.create({
      data: { username: name, passwordHash: hashPassword("reset-password-12"), role: "EDITOR", totpSecret: E2E_TOTP_SECRET },
    });
    try {
      const editorLogin = await login(name, "reset-password-12", await freshCode(prisma, name));
      const editorCookie = sessionCookie(editorLogin)!.split(";")[0];
      const ownerCookie = await signIn(randomIp("10.61.0"));
      const patch = (cookie: string, id: number) =>
        fetch(`${BASE}/api/admin/users/${id}`, {
          method: "PATCH",
          headers: { cookie, "content-type": "application/json" },
          body: JSON.stringify({ resetTwoFactor: true }),
        });

      assert.equal((await patch(editorCookie, userId)).status, 403, "an editor reset someone's two-factor");

      const list = await (await fetch(`${BASE}/api/admin/users`, { headers: { cookie: ownerCookie } })).text();
      assert.ok(!list.includes(E2E_TOTP_SECRET), "the users list exposes a two-factor secret");
      const listed = (JSON.parse(list) as { users: { id: number; twoFactor: boolean }[] }).users.find((u) => u.id === user.id);
      assert.equal(listed?.twoFactor, true);

      const reset = await patch(ownerCookie, user.id);
      assert.equal(reset.status, 200);
      assert.equal(((await reset.json()) as { user: { twoFactor: boolean } }).user.twoFactor, false);
      const stale = await fetch(`${BASE}/api/admin/users`, { headers: { cookie: editorCookie } });
      assert.equal(stale.status, 401, "the account's session outlived the reset");

      const offer = (await (await login(name, "reset-password-12")).json()) as { next: string };
      assert.equal(offer.next, "enroll", "after a reset the account sets the app up again");
    } finally {
      await prisma.adminSession.deleteMany({ where: { userId: user.id } });
      await prisma.adminUser.delete({ where: { id: user.id } });
    }
  });
});
