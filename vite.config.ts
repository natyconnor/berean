import fs from "fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import os from "node:os";
import path from "path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { TanStackRouterVite } from "@tanstack/router-plugin/vite";
import type { PluginOption, ViteDevServer } from "vite";
import { defineConfig } from "vitest/config";
import { chooseBuildId } from "./shared/build-id";
import {
  HOME_PAGE_TITLE,
  homePageCanonicalTagHtml,
  homePageStaticHtml,
  linkPreviewTagsHtml,
} from "./shared/home-page-copy";
import { resolveAppPath } from "./shared/http-routes";

type AppVersionInfo = {
  appVersion: string;
  buildId: string;
};

function readPackageVersion(): string {
  const packageJsonPath = path.resolve(__dirname, "package.json");
  const packageJson = JSON.parse(fs.readFileSync(packageJsonPath, "utf8")) as {
    version?: string;
  };

  return packageJson.version ?? "0.0.0";
}

function createAppVersionInfo(): AppVersionInfo {
  const appVersion = readPackageVersion();
  return {
    appVersion,
    buildId: chooseBuildId(process.env, appVersion),
  };
}

function appVersionMetadataPlugin(versionInfo: AppVersionInfo): PluginOption {
  const source = JSON.stringify(versionInfo, null, 2);

  return {
    name: "app-version-metadata",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (req.url?.split("?")[0] !== "/version.json") {
          next();
          return;
        }

        res.setHeader("Content-Type", "application/json; charset=utf-8");
        res.setHeader("Cache-Control", "no-store");
        res.end(source);
      });
    },
    generateBundle() {
      this.emitFile({
        type: "asset",
        fileName: "version.json",
        source,
      });
    },
  };
}

const appVersionInfo = createAppVersionInfo();

const testExclude = ["**/.pnpm-store/**", "**/dist/**", "**/coverage/**"];

const HOME_PAGE_TITLE_TAG = `<title>${HOME_PAGE_TITLE}</title>`;

/** What only `/` has: its title, its canonical address and its words. */
function fillHomePageHtml(html: string): string {
  return html
    .replace("<title>Berean</title>", () => HOME_PAGE_TITLE_TAG)
    .replace("<!-- home-page-canonical -->", homePageCanonicalTagHtml)
    .replace("<!-- home-page-static -->", homePageStaticHtml);
}

/**
 * Writes the description and link preview tags into every page, and the home
 * page's title and static words into `/` alone. A build makes two shells:
 * `index.html` for `/` and `app.html` for every other route (`middleware.ts`
 * picks), so a private page never carries the home page's text.
 */
function homePageHtmlPlugin(): PluginOption {
  return {
    name: "berean-home-page-html",
    transformIndexHtml(html) {
      return html.replace("<!-- link-preview-tags -->", linkPreviewTagsHtml);
    },
    closeBundle() {
      const distIndexPath = path.resolve(__dirname, "dist/index.html");
      if (!fs.existsSync(distIndexPath)) return;
      const html = fs.readFileSync(distIndexPath, "utf8");
      fs.writeFileSync(path.resolve(__dirname, "dist/app.html"), html);
      fs.writeFileSync(distIndexPath, fillHomePageHtml(html));
    },
  };
}

/**
 * Vitest starts a worker for nearly every core. With agents testing several
 * worktrees at once that overloads the machine, and tests fail on their time
 * limits. So a local run takes at most half the cores, and fewer (down to 3)
 * when the machine is already busy. CI has the machine to itself and keeps
 * Vitest's default. `--maxWorkers` overrides this.
 */
function localTestWorkers(): number | undefined {
  if (process.env.CI) return undefined;
  const cores = os.availableParallelism();
  const idleCores = cores - os.loadavg()[0];
  return Math.max(1, Math.floor(Math.min(cores / 2, Math.max(3, idleCores))));
}

/** `.ts` tests that use the DOM, storage, or Testing Library. */
const jsdomTsTests = [
  "src/components/memory/practice/reveal-step-header.test.ts",
  "src/components/memory/practice/today-session-carry.test.ts",
  "src/components/memory/practice/use-verse-refresher.test.ts",
  "src/components/passage/hooks/use-chapter-notes-data.test.ts",
  "src/components/passage/hooks/use-chapter-notes-panel.test.ts",
  "src/components/sample/sample-backend.test.ts",
  "src/hooks/use-app-version-monitor.test.ts",
  "src/hooks/use-live-now.test.ts",
  "src/hooks/use-media-query.test.ts",
  "src/hooks/use-memorize-start.test.ts",
  "src/hooks/use-note-draft-autosave.test.ts",
  "src/hooks/use-submit-lock.test.ts",
  "src/hooks/use-verse-link-navigation.test.ts",
  "src/lib/browser-storage.test.ts",
  "src/lib/desktop-auth-page.test.ts",
  "src/lib/desktop-platform.test.ts",
  "src/lib/desktop-sign-in-attempt.test.ts",
  "src/lib/esv-passage-cache.test.ts",
  "src/lib/highlight-utils.test.ts",
  "src/lib/learn-dismissed-packs.test.ts",
  "src/lib/mode-last-location.test.ts",
  "src/lib/note-draft-saver.test.ts",
  "src/lib/note-draft.test.ts",
  "src/lib/passage-step-resume.test.ts",
  "src/lib/pwa-manifest.test.ts",
  "src/lib/server-clock.test.ts",
  "src/lib/tab-context-internal.test.ts",
  "src/lib/update-dot.test.ts",
];

/** Tests that measure real CSS in headless Chrome through a Vite server. */
const layoutTests = ["src/**/*.layout.test.tsx"];

function isViteInternalPath(pathname: string): boolean {
  return (
    pathname.startsWith("/@") ||
    pathname.startsWith("/src/") ||
    pathname.startsWith("/node_modules/") ||
    pathname.startsWith("/__") ||
    pathname.startsWith("/.vite")
  );
}

function sendHtml(
  req: IncomingMessage,
  res: ServerResponse,
  status: number,
  html: string,
) {
  res.statusCode = status;
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  if (status === 404) res.setHeader("X-Robots-Tag", "noindex");
  res.end(req.method === "HEAD" ? undefined : html);
}

function buildNotFoundHtml(indexHtml: string): string {
  let html = indexHtml;
  if (!html.includes('name="robots"')) {
    html = html.replace(
      "<head>",
      '<head>\n    <meta name="robots" content="noindex" />',
    );
  }
  return html.replace(
    /<title>[^<]*<\/title>/,
    "<title>Page not found · Berean</title>",
  );
}

function bereanHttpRoutingPlugin(): PluginOption {
  const indexPath = path.resolve(__dirname, "index.html");
  const distIndexPath = path.resolve(__dirname, "dist/index.html");
  const distNotFoundPath = path.resolve(__dirname, "dist/404.html");

  const routeRequest = (
    req: IncomingMessage,
    res: ServerResponse,
    next: (error?: unknown) => void,
    loadNotFoundHtml: () => Promise<string> | string,
  ) => {
    const method = req.method ?? "GET";
    if (method !== "GET" && method !== "HEAD") {
      next();
      return;
    }

    const rawUrl = req.url ?? "/";
    const queryIndex = rawUrl.indexOf("?");
    const rawPath = queryIndex === -1 ? rawUrl : rawUrl.slice(0, queryIndex);
    const search = queryIndex === -1 ? "" : rawUrl.slice(queryIndex);

    let pathname: string;
    try {
      pathname = decodeURI(rawPath);
    } catch {
      res.statusCode = 400;
      res.end();
      return;
    }

    if (isViteInternalPath(pathname)) {
      next();
      return;
    }

    const decision = resolveAppPath(pathname, search);
    if (decision.type === "redirect") {
      res.statusCode = 308;
      res.setHeader("Location", `${decision.pathname}${search}`);
      res.end();
      return;
    }

    if (decision.type !== "not-found") {
      next();
      return;
    }

    try {
      const loaded = loadNotFoundHtml();
      if (typeof loaded === "string") {
        sendHtml(req, res, 404, loaded);
        return;
      }
      loaded
        .then((html) => {
          sendHtml(req, res, 404, html);
        })
        .catch((error: unknown) => {
          next(error);
        });
    } catch (error: unknown) {
      next(error);
    }
  };

  return {
    name: "berean-http-routing",
    configureServer(server: ViteDevServer) {
      server.middlewares.use((req, res, next) => {
        routeRequest(req, res, next, async () => {
          const html = fs.readFileSync(indexPath, "utf8");
          return server.transformIndexHtml("/index.html", html);
        });
      });
    },
    configurePreviewServer(server) {
      server.middlewares.use((req, res, next) => {
        routeRequest(req, res, next, () => {
          const file = fs.existsSync(distNotFoundPath)
            ? distNotFoundPath
            : distIndexPath;
          return fs.readFileSync(file, "utf8");
        });
      });
    },
    closeBundle() {
      if (!fs.existsSync(distIndexPath)) return;
      const html = fs.readFileSync(distIndexPath, "utf8");
      fs.writeFileSync(distNotFoundPath, buildNotFoundHtml(html));
    },
  };
}

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(appVersionInfo.appVersion),
    __APP_BUILD_ID__: JSON.stringify(appVersionInfo.buildId),
    __IS_PREVIEW__: JSON.stringify(process.env.VERCEL_ENV === "preview"),
  },
  plugins: [
    bereanHttpRoutingPlugin(),
    homePageHtmlPlugin(),
    TanStackRouterVite({ target: "react", autoCodeSplitting: true }),
    appVersionMetadataPlugin(appVersionInfo),
    react(),
    tailwindcss(),
  ],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  test: {
    globals: true,
    maxWorkers: localTestWorkers(),
    exclude: testExclude,
    // Node 25 and later ship a built-in `localStorage` global that shadows
    // jsdom's and breaks storage-backed tests, so turn it off on Node 26.
    execArgv:
      Number(process.versions.node.split(".")[0]) >= 25
        ? ["--no-webstorage"]
        : [],
    // For the jsdom project's VM workers: one is replaced once its memory passes
    // this. A higher limit saves a little more CPU but uses gigabytes more
    // memory. Vitest ignores this option when it is set on a project.
    vmMemoryLimit: "300MB",
    globalSetup: ["./src/test/global-setup-timezone.ts"],
    projects: [
      {
        extends: true,
        test: {
          name: "node",
          environment: "node",
          setupFiles: ["./src/test/setup-timezone.ts"],
          include: ["{src,shared}/**/*.{test,spec}.ts"],
          exclude: jsdomTsTests,
        },
      },
      {
        extends: true,
        test: {
          name: "jsdom",
          environment: "jsdom",
          // Each file still gets its own jsdom and modules, but in a VM context
          // inside a shared worker instead of a new process, for about a third
          // less CPU. `vmMemoryLimit` above keeps the memory in check.
          pool: "vmThreads",
          setupFiles: ["./src/test/setup.ts"],
          include: ["{src,shared}/**/*.{test,spec}.tsx", ...jsdomTsTests],
          exclude: layoutTests,
        },
      },
      {
        extends: true,
        test: {
          // Tailwind's Vite plugin can't load inside a VM context.
          name: "layout",
          environment: "jsdom",
          setupFiles: ["./src/test/setup.ts"],
          include: layoutTests,
        },
      },
    ],
  },
});
