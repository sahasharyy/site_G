/**
 * What the build packed into the server bundle (`npm run check:bundle`).
 *
 * Next's file tracer copies into `.next/standalone` — and so into the Docker
 * image — every file it believes the server may read. Given a path built at
 * run time, its guess can be a whole directory: it once bundled the
 * development mail inbox (customer requests, names and phones) and every CSV
 * in the repository, silently, with a clean build log. This reads the trace
 * files after a build and fails if anything from a forbidden place is in them.
 */

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";

const ROOT = process.cwd();
const FORBIDDEN: [RegExp, string][] = [
  [/^var\//, "runtime state (mail inbox, staged imports, local media)"],
  [/^test\//, "tests and their fixtures"],
  [/^\.env/, "environment files"],
  [/\.(eml|dump|csv)$/, "mail, database dumps, import files"],
];

function* traceFiles(dir: string): Generator<string> {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) yield* traceFiles(path);
    else if (entry.name.endsWith(".nft.json")) yield path;
  }
}

const problems = new Map<string, Set<string>>();
let traces = 0;
for (const trace of traceFiles(join(ROOT, ".next"))) {
  traces++;
  const { files } = JSON.parse(readFileSync(trace, "utf8")) as { files: string[] };
  for (const file of files) {
    const rel = relative(ROOT, resolve(join(trace, ".."), file));
    if (rel.startsWith("node_modules/") || rel.startsWith(".next/")) continue;
    for (const [pattern, what] of FORBIDDEN) {
      if (pattern.test(rel)) {
        if (!problems.has(rel)) problems.set(rel, new Set());
        problems.get(rel)!.add(`${what} — via ${relative(ROOT, trace)}`);
      }
    }
  }
}

// Next copies .env files into .next/standalone by itself, outside the traces.
// The Docker build never has one (.dockerignore), so the image is safe; a
// standalone bundle copied to a server by hand would carry the secrets along.
const standalone = join(ROOT, ".next", "standalone");
if (existsSync(standalone)) {
  const envFiles = readdirSync(standalone).filter((name) => name.startsWith(".env"));
  if (envFiles.length) {
    console.warn(
      `! .next/standalone contains ${envFiles.join(", ")} — Next copies it there. ` +
        "Harmless for the Docker image (built without one); do not ship this directory by hand."
    );
  }
}

if (traces === 0) {
  console.error("No trace files under .next — run `npm run build` first.");
  process.exit(1);
}
if (problems.size) {
  console.error(`✗ ${problems.size} file(s) that must not ship are in the server bundle:`);
  for (const [file, why] of [...problems].slice(0, 20)) console.error(`  ${file}\n    ${[...why][0]}`);
  process.exit(1);
}
console.log(`✓ ${traces} trace files checked — nothing from var/, test/, .env or data files is bundled.`);
