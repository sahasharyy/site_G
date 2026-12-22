import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";

/**
 * Playwright insists on the exact browser build its version pins, and refuses
 * to start when the machine ships a different one. Environments that provide
 * their own Chromium (CI images, this container) then fail on a version number
 * rather than on anything real, so look for the browser that is actually here
 * before taking Playwright's word for it. PLAYWRIGHT_CHROMIUM_PATH wins if set;
 * otherwise a build under PLAYWRIGHT_BROWSERS_PATH is used; otherwise
 * Playwright resolves its own, which is the normal case on a developer machine.
 */
export function providedChromium(): string | undefined {
  const explicit = process.env.PLAYWRIGHT_CHROMIUM_PATH;
  if (explicit) return explicit;

  const root = process.env.PLAYWRIGHT_BROWSERS_PATH;
  if (!root || !existsSync(root)) return undefined;

  // Newest build first, so a machine with several picks the least stale.
  const builds = readdirSync(root)
    .filter((d) => d.startsWith("chromium"))
    .sort()
    .reverse();

  for (const build of builds) {
    for (const rel of [
      "chrome-linux/chrome",
      "chrome-headless-shell-linux64/chrome-headless-shell",
    ]) {
      const candidate = join(root, build, rel);
      if (existsSync(candidate)) return candidate;
    }
  }
  return undefined;
}
