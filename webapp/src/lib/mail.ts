/**
 * Sending the two messages a customer request produces: one to the manager and
 * one back to the customer (C5).
 *
 * Two transports, chosen by environment rather than by a flag in code:
 *
 *   - **Resend**, when `RESEND_API_KEY` is set. Resend has an HTTP API, so this
 *     is a `fetch` call and the project gains no dependency — an SMTP client
 *     would have meant adding one, and CLAUDE.md asks for a reason before that.
 *   - **A dev inbox**, otherwise: each message is written as an `.eml` file
 *     under `var/dev-inbox/`. That is what makes "the mail arrives" a checkable
 *     claim in a container with no outbound mail, and it is what the C5 test
 *     asserts against.
 *
 * Delivery must not decide whether a request is saved. The database write
 * happens first and a failed send is logged and reported, never thrown back at
 * the customer — a manager can read an unsent request in the admin panel, but
 * cannot read one that was refused because an API was down.
 */

import { mkdir, readdir, stat, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { randomBytes } from "node:crypto";

export interface Message {
  to: string;
  subject: string;
  text: string;
}

export interface SendResult {
  ok: boolean;
  transport: "resend" | "dev-inbox";
  /** Where it went: a Resend id, or the path of the written file. */
  detail: string;
}

export interface Mailer {
  send(message: Message): Promise<SendResult>;
}

export const DEV_INBOX_DIR = process.env.DEV_INBOX_DIR ?? "var/dev-inbox";

/**
 * Writes each message as an RFC 5322 `.eml` file, which mail clients open
 * directly — a plain text log would need a reader to imagine the envelope.
 */
export class DevInboxMailer implements Mailer {
  constructor(private readonly dir: string = DEV_INBOX_DIR) {}

  async send(message: Message): Promise<SendResult> {
    // turbopackIgnore: without it the build's file tracer reads this as "the
    // contents of var/dev-inbox" and copies every message in it into the
    // server bundle — and from there into the Docker image.
    await mkdir(/*turbopackIgnore: true*/ this.dir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    const safeTo = message.to.replace(/[^a-zA-Z0-9@._-]/g, "_");
    // A random tail: two requests in the same millisecond to the same address
    // wrote the same file name, and one message silently replaced the other
    // (load test: 100 requests in a burst, 196 of 200 messages on disk).
    const tail = randomBytes(4).toString("hex");
    const path = join(/*turbopackIgnore: true*/ this.dir, `${stamp}-${tail}-${safeTo}.eml`);

    const eml = [
      `From: ${fromAddress()}`,
      `To: ${message.to}`,
      `Subject: ${encodeHeader(message.subject)}`,
      `Date: ${new Date().toUTCString()}`,
      "MIME-Version: 1.0",
      'Content-Type: text/plain; charset="utf-8"',
      "Content-Transfer-Encoding: 8bit",
      "",
      message.text,
    ].join("\r\n");

    await writeFile(path, eml, "utf8");
    return { ok: true, transport: "dev-inbox", detail: path };
  }
}

export class ResendMailer implements Mailer {
  constructor(private readonly apiKey: string) {}

  async send(message: Message): Promise<SendResult> {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: fromAddress(),
        to: [message.to],
        subject: message.subject,
        text: message.text,
      }),
    });

    if (!res.ok) {
      const body = await res.text().catch(() => "");
      return { ok: false, transport: "resend", detail: `${res.status} ${body.slice(0, 300)}` };
    }
    const json = (await res.json().catch(() => ({}))) as { id?: string };
    return { ok: true, transport: "resend", detail: json.id ?? "sent" };
  }
}

/**
 * A subject line is ASCII-only by the standard, so anything else has to be
 * encoded. These subjects carry a request number and Ukrainian words, so this
 * is the normal case rather than an edge one.
 */
function encodeHeader(value: string): string {
  if (/^[\x20-\x7E]*$/.test(value)) return value;
  return `=?UTF-8?B?${Buffer.from(value, "utf8").toString("base64")}?=`;
}

export function fromAddress(): string {
  return process.env.MAIL_FROM ?? "Geberit Store <noreply@localhost>";
}

/** Where the manager's copy goes. */
export function managerAddress(): string {
  return process.env.MANAGER_EMAIL ?? "manager@localhost";
}

export function mailer(): Mailer {
  const key = process.env.RESEND_API_KEY;
  return key ? new ResendMailer(key) : new DevInboxMailer();
}

/**
 * What is wrong with the mail settings of a running shop, in a sentence for the
 * operator — or null. Checked at startup in production (instrumentation.ts).
 *
 * Without a Resend key nothing fails: the request is saved and the admin panel
 * shows it. That is exactly why it has to be said out loud — the shop looks
 * fine while the manager waits for mail that is being written to a file.
 */
export function mailConfigProblem(env: Record<string, string | undefined> = process.env): string | null {
  if (!env.RESEND_API_KEY) {
    return (
      "RESEND_API_KEY is not set: customer requests are saved and shown in the admin panel, " +
      `but no email is sent — each one is written to ${env.DEV_INBOX_DIR ?? DEV_INBOX_DIR} instead.`
    );
  }
  const missing = ["MANAGER_EMAIL", "MAIL_FROM"].filter((name) => !env[name]);
  if (missing.length) {
    return `${missing.join(" and ")} not set: requests would be sent to or from a @localhost address. Set ${missing.length > 1 ? "them" : "it"} in .env.`;
  }
  return null;
}

/**
 * Delete dev-inbox messages older than `cutoff`.
 *
 * Without a Resend key every request is written here — name, phone, address —
 * and the files outlived the retention period the database honours (threat
 * assessment). The daily erasure (npm run purge:personal-data) calls this.
 * Returns how many files went; a missing folder is zero, not an error.
 */
export async function pruneDevInbox(cutoff: Date, dir: string = DEV_INBOX_DIR): Promise<number> {
  let names: string[];
  try {
    names = await readdir(/*turbopackIgnore: true*/ dir);
  } catch {
    return 0;
  }
  let removed = 0;
  for (const name of names) {
    if (!name.endsWith(".eml")) continue;
    const path = join(/*turbopackIgnore: true*/ dir, name);
    if ((await stat(path)).mtime < cutoff) {
      await unlink(path);
      removed++;
    }
  }
  return removed;
}
