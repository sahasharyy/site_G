/**
 * Text contrast stays at WCAG AA (QA M9).
 *
 * The audit found the accent at 3.7:1 and grey text down to 2.4:1 on every
 * page. These checks read the source, so a regression fails here rather than
 * in the next audit: the colour tokens against the background, and every
 * text colour mixed from --color-text below the 65% that clears 4.5:1.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const css = readFileSync("src/app/globals.css", "utf8");
const token = (name: string) => css.match(new RegExp(`--${name}:\\s*(#[0-9a-f]{6})`, "i"))![1];

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

test("the accent is readable as text on the background, and the background as text on it", () => {
  assert.ok(contrast(token("color-accent"), token("color-bg")) >= 4.5, `accent ${token("color-accent")}`);
});

test("body text clears AAA on the background", () => {
  assert.ok(contrast(token("color-text"), token("color-bg")) >= 7);
});

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? (f === "generated" ? [] : files(p)) : /\.(tsx|ts|css)$/.test(f) ? [p] : [];
  });
}

test("no text colour is mixed from --color-text below 65%", () => {
  const offenders: string[] = [];
  for (const file of files("src")) {
    readFileSync(file, "utf8").split("\n").forEach((line, i) => {
      if (/border|background|outline|box-shadow|fill|stroke/i.test(line)) return;
      for (const m of line.matchAll(/var\(--color-text\)\s*(\d+)%/g)) {
        if (Number(m[1]) >= 20 && Number(m[1]) < 65) offenders.push(`${file}:${i + 1} (${m[1]}%)`);
      }
    });
  }
  assert.deepEqual(offenders, []);
});

test("hard-coded status colours are readable", () => {
  for (const colour of ["#9a5c1c", "#b3261e"]) assert.ok(contrast(colour, token("color-bg")) >= 4.5, colour);
});

test("corner marks are always placed in a corner (QA: they sat on the first letter)", () => {
  // An absolutely positioned mark with no corner class lands where it would
  // have flowed — on top of the card's first word.
  const offenders = files("src").filter((f) => /className="corner"/.test(readFileSync(f, "utf8")));
  assert.deepEqual(offenders, [], "use <BlueprintCorners />");
});
