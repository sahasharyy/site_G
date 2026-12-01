/**
 * The startup warning about mail (deploy kit): docker-compose.yml once passed
 * none of the mail settings to the app, and the shop ran — writing every
 * customer request to a file inside the container. Nothing failed, so nothing
 * was noticed. The warning is what makes that visible.
 */
import { test, describe } from "node:test";
import assert from "node:assert/strict";

import { mkdtemp, readdir, rm, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { DevInboxMailer, mailConfigProblem, pruneDevInbox } from "../src/lib/mail";

const full = {
  RESEND_API_KEY: "re_x",
  MANAGER_EMAIL: "sales@example.com",
  MAIL_FROM: "Shop <noreply@example.com>",
};

describe("mail settings at startup", () => {
  test("complete settings are not a problem", () => {
    assert.equal(mailConfigProblem(full), null);
  });

  test("no Resend key says the mail goes to a file, and where", () => {
    const problem = mailConfigProblem({ ...full, RESEND_API_KEY: undefined, DEV_INBOX_DIR: "/app/var/in" });
    assert.match(problem ?? "", /RESEND_API_KEY is not set/);
    assert.match(problem ?? "", /\/app\/var\/in/);
  });

  test("an empty Resend key counts as none", () => {
    assert.match(mailConfigProblem({ ...full, RESEND_API_KEY: "" }) ?? "", /RESEND_API_KEY/);
  });

  test("a missing manager or sender address is named", () => {
    assert.match(mailConfigProblem({ ...full, MANAGER_EMAIL: undefined }) ?? "", /^MANAGER_EMAIL not set/);
    assert.match(mailConfigProblem({ ...full, MAIL_FROM: "" }) ?? "", /^MAIL_FROM not set/);
    assert.match(
      mailConfigProblem({ RESEND_API_KEY: "re_x" }) ?? "",
      /^MANAGER_EMAIL and MAIL_FROM not set.*Set them/,
    );
  });
});

describe("the dev inbox (load test)", () => {
  test("messages to one address in the same instant are all kept", async () => {
    const dir = await mkdtemp(join(tmpdir(), "inbox-"));
    try {
      const mailer = new DevInboxMailer(dir);
      await Promise.all(
        Array.from({ length: 20 }, (_, i) => mailer.send({ to: "manager@example.com", subject: `#${i}`, text: "x" })),
      );
      assert.equal((await readdir(dir)).length, 20);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

describe("the dev inbox keeps personal data no longer than the database (threat assessment)", () => {
  test("messages older than the cutoff go, newer ones and other files stay", async () => {
    const dir = await mkdtemp(join(tmpdir(), "inbox-"));
    try {
      const old = new Date("2025-01-01T00:00:00Z");
      for (const name of ["old.eml", "keep.txt"]) {
        await writeFile(join(dir, name), "x");
        await utimes(join(dir, name), old, old);
      }
      await writeFile(join(dir, "new.eml"), "x");
      assert.equal(await pruneDevInbox(new Date("2026-01-01T00:00:00Z"), dir), 1);
      assert.deepEqual((await readdir(dir)).sort(), ["keep.txt", "new.eml"]);
      assert.equal(await pruneDevInbox(new Date(), join(dir, "missing")), 0);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
