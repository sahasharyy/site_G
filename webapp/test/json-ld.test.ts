import { test } from "node:test";
import assert from "node:assert/strict";
import { jsonLdScript } from "../src/lib/seo/json-ld";

test("a description cannot close the script element (security review)", () => {
  const value = { description: '</script><script>alert(1)</script> & <b>' };
  const out = jsonLdScript(value);
  assert.doesNotMatch(out, /<\/script/i);
  assert.doesNotMatch(out, /[<>&]/);
  assert.deepEqual(JSON.parse(out), value, "the data is unchanged for a JSON parser");
});

test("line and paragraph separators are escaped", () => {
  assert.doesNotMatch(jsonLdScript({ x: `a${String.fromCharCode(0x2028)}b${String.fromCharCode(0x2029)}c` }), new RegExp(`[${String.fromCharCode(0x2028)}${String.fromCharCode(0x2029)}]`));
});
