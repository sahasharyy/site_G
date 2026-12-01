/**
 * The startup warning about mail (deploy kit): docker-compose.yml once passed
 * none of the mail settings to the app, and the shop ran — writing every
 * customer request to a file inside the container. Nothing failed, so nothing
 * was noticed. The warning is what makes that visible.
 */
import { test, describe } from "node:test";
import assert from "node:assert/strict";

import { mailConfigProblem } from "../src/lib/mail";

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
