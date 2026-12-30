import { existsSync } from "node:fs";

/**
 * Locates a Chrome or Chromium binary for the `*.layout.test.tsx` suites,
 * which render real Tailwind CSS in headless Chrome via playwright-core.
 * `CHROME_PATH` wins; otherwise the Linux install paths CI uses are tried.
 * Returns undefined when none exist, and the layout tests skip. In CI it throws
 * instead, so those suites can't silently stop running there.
 *
 * macOS Chrome is deliberately not auto-detected. The suites don't load the
 * app's web fonts (Cormorant Garamond comes from Google Fonts in index.html),
 * so text is measured in the OS fallback serif, and the thresholds are tuned
 * to the Linux CI fallback. On macOS one width check fails for that reason
 * alone. Set CHROME_PATH to run them locally anyway.
 */
export function findChromeExecutable(): string | undefined {
  const candidates = [
    process.env.CHROME_PATH,
    "/usr/bin/google-chrome-stable",
    "/usr/bin/google-chrome",
    "/usr/local/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
  ].filter((candidate): candidate is string => Boolean(candidate));

  const found = candidates.find((candidate) => existsSync(candidate));
  if (!found && process.env.CI) {
    throw new Error(
      `Chrome is missing, so the layout tests can't run in CI. Install it or set CHROME_PATH. Looked in: ${candidates.join(", ")}`,
    );
  }
  return found;
}
