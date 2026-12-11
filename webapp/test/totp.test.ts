/**
 * Two-factor sign-in codes (owner's decision after the threat assessment).
 * Checked against the test vectors published in RFC 6238, Appendix B.
 */
import { test, describe } from "node:test";
import assert from "node:assert/strict";

import {
  base32Decode,
  base32Encode,
  codeForStep,
  generateSecret,
  groupedSecret,
  otpauthUri,
  stepAt,
  verifyCode,
} from "../src/lib/totp";

// RFC 6238's SHA-1 key is the ASCII string "12345678901234567890".
const RFC_SECRET = base32Encode(Buffer.from("12345678901234567890"));

describe("TOTP against RFC 6238", () => {
  const vectors: [number, string][] = [
    [59, "94287082"],
    [1111111109, "07081804"],
    [1111111111, "14050471"],
    [1234567890, "89005924"],
    [2000000000, "69279037"],
    [20000000000, "65353130"],
  ];
  for (const [seconds, expected] of vectors) {
    test(`T=${seconds} gives ${expected}`, () => {
      assert.equal(codeForStep(RFC_SECRET, stepAt(seconds * 1000), 8), expected);
    });
  }
});

describe("base32", () => {
  test("round-trips any bytes and ignores spaces and case", () => {
    for (let i = 0; i < 50; i++) {
      const bytes = Buffer.from(Array.from({ length: 1 + (i % 25) }, () => Math.floor(Math.random() * 256)));
      assert.deepEqual(base32Decode(base32Encode(bytes)), bytes);
    }
    assert.deepEqual(base32Decode("jbsw y3dp"), base32Decode("JBSWY3DP"));
    assert.throws(() => base32Decode("JBSW1"), /base32/);
  });

  test("a new secret is 160 random bits", () => {
    const a = generateSecret();
    assert.equal(base32Decode(a).length, 20);
    assert.notEqual(a, generateSecret());
  });
});

describe("verifying a code", () => {
  const secret = generateSecret();
  const now = 1_800_000_000_000;
  const step = stepAt(now);

  test("the current code, and one step either side, are accepted", () => {
    for (const s of [step - 1, step, step + 1]) {
      assert.equal(verifyCode(secret, codeForStep(secret, s), { now }), s);
    }
    assert.equal(verifyCode(secret, codeForStep(secret, step).replace(/(\d{3})/, "$1 "), { now }), step);
  });

  test("older and newer codes, wrong codes and junk are not", () => {
    assert.equal(verifyCode(secret, codeForStep(secret, step - 2), { now }), null);
    assert.equal(verifyCode(secret, codeForStep(secret, step + 2), { now }), null);
    assert.equal(verifyCode(generateSecret(), codeForStep(secret, step), { now }), null);
    for (const junk of ["", "12345", "1234567", "abcdef", "12345a"]) assert.equal(verifyCode(secret, junk, { now }), null);
  });

  test("a code is good once: nothing at or before the last used step", () => {
    const code = codeForStep(secret, step);
    assert.equal(verifyCode(secret, code, { now, lastStep: step }), null);
    assert.equal(verifyCode(secret, codeForStep(secret, step - 1), { now, lastStep: step }), null);
    assert.equal(verifyCode(secret, codeForStep(secret, step + 1), { now, lastStep: step }), step + 1);
  });
});

describe("what the app is shown", () => {
  test("the otpauth address carries the secret, issuer and account", () => {
    const uri = new URL(otpauthUri("JBSWY3DPEHPK3PXP", "admin"));
    assert.equal(uri.protocol, "otpauth:");
    assert.equal(uri.host, "totp");
    assert.equal(decodeURIComponent(uri.pathname), "/Geberit Admin:admin");
    assert.equal(uri.searchParams.get("secret"), "JBSWY3DPEHPK3PXP");
    assert.equal(uri.searchParams.get("issuer"), "Geberit Admin");
  });

  test("the secret is grouped by four for typing", () => {
    assert.equal(groupedSecret("ABCDEFGHIJ"), "ABCD EFGH IJ");
  });
});
