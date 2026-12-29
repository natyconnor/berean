import path from "node:path";
import tailwindcss from "@tailwindcss/vite";
import { chromium, type Browser, type Page } from "playwright-core";
import { createServer, type ViteDevServer } from "vite";
import { afterAll, beforeAll } from "vitest";
import { findChromeExecutable } from "./find-chrome";

interface LayoutPage {
  viewport: { width: number; height: number };
  /** Paths from the project root, such as `src/index.css`. */
  stylesheets: string[];
  body: string;
  bodyStyle?: string;
}

/**
 * Real CSS in headless Chrome for a `*.layout.test.tsx` file. Call it once at
 * the top of the file: Chrome and the Vite server that compiles the CSS start
 * before the tests and stop after them. When `chromeFound` is false, skip.
 */
export function setUpLayoutBrowser() {
  const executablePath = findChromeExecutable();
  let server: ViteDevServer | undefined;
  let browser: Browser | undefined;
  let origin = "";

  if (!executablePath) {
    console.info("Chrome not found. Set CHROME_PATH to run this layout test.");
  }

  beforeAll(async () => {
    if (!executablePath) return;
    server = await createServer({
      configFile: false,
      root: process.cwd(),
      logLevel: "error",
      server: { host: "127.0.0.1", port: 0, strictPort: false },
      plugins: [tailwindcss()],
      // Only CSS is served, so there are no packages to find and bundle.
      optimizeDeps: { noDiscovery: true },
      resolve: { alias: { "@": path.resolve(process.cwd(), "src") } },
    });
    await server.listen();
    const address = server.httpServer?.address();
    if (!address || typeof address === "string") {
      throw new Error("Vite did not bind a TCP port for the layout test");
    }
    origin = `http://127.0.0.1:${address.port}`;
    browser = await chromium.launch({
      executablePath,
      headless: true,
      args: ["--no-sandbox", "--disable-dev-shm-usage"],
    });
  }, 60_000);

  afterAll(async () => {
    await browser?.close();
    await server?.close();
  }, 20_000);

  return {
    chromeFound: executablePath !== undefined,
    /** Opens a page showing `body`, once its stylesheets have loaded. */
    async openPage({
      viewport,
      stylesheets,
      body,
      bodyStyle = "margin:0",
    }: LayoutPage): Promise<Page> {
      if (!browser) throw new Error("Chrome is not running");
      const page = await browser.newPage({ viewport });
      const links = stylesheets
        .map((file) => `<link rel="stylesheet" href="${origin}/${file}">`)
        .join("");
      await page.setContent(
        `<!doctype html><html><head>${links}</head><body style="${bodyStyle}">${body}</body></html>`,
        { waitUntil: "load" },
      );
      return page;
    },
  };
}
