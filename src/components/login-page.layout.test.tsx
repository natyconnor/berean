/**
 * @vitest-environment node
 */
import { renderToStaticMarkup } from "react-dom/server";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { setUpLayoutBrowser } from "@/test/layout-browser";
import { LoginPage } from "./login-page";

vi.mock("@convex-dev/auth/react", () => ({
  useAuthActions: () => ({ signIn: () => undefined }),
}));

vi.mock("@tanstack/react-router", () => ({
  Link: ({
    to,
    children,
    className,
  }: {
    to: string;
    children: ReactNode;
    className?: string;
  }) => (
    <a href={to} className={className}>
      {children}
    </a>
  ),
}));

vi.mock("@/components/login-page-atmosphere", () => ({
  LoginPageAtmosphere: () => null,
}));

vi.mock("@/components/home/home-page-about", () => ({
  HomePageAbout: () => (
    <div data-testid="home-page-about" style={{ minHeight: "100vh" }} />
  ),
}));

/**
 * jsdom does not hit-test stacking. Chrome loads the real CSS and checks
 * the arrow, not the hero column, is what sits under a click at its center.
 */

const layout = setUpLayoutBrowser();

const VIEWPORTS = [
  { width: 1280, height: 800 },
  { width: 1194, height: 834 },
] as const;

const HOME_FONTS =
  "https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,300;0,400;0,600;1,300;1,400;1,600&family=Cormorant+SC:wght@300;400;600&display=swap";

interface ArrowHitReport {
  width: number;
  height: number;
  x: number;
  y: number;
  hitTag: string | null;
  hitClass: string;
  hitLabel: string | null;
  arrowHit: boolean;
  scrolled: boolean;
  aboutTop: number;
}

async function clickArrowAtViewport(viewport: {
  width: number;
  height: number;
}): Promise<ArrowHitReport> {
  const page = await layout.openPage({
    viewport,
    stylesheets: ["src/index.css"],
    body: renderToStaticMarkup(<LoginPage />),
  });
  try {
    await page.addStyleTag({ url: HOME_FONTS });
    await page.evaluate(async () => {
      await Promise.all([
        document.fonts.load("300 96px 'Cormorant SC'"),
        document.fonts.load("300 20px 'Cormorant Garamond'"),
        document.fonts.load("400 16px 'Cormorant Garamond'"),
      ]);
      await document.fonts.ready;
    });
    return await page.evaluate(() => {
      const arrow = document.querySelector('[aria-label="Read about Berean"]');
      const about = document.querySelector('[data-testid="home-page-about"]');
      if (!(arrow instanceof HTMLElement) || !(about instanceof HTMLElement)) {
        throw new Error("missing arrow or about section");
      }
      const box = arrow.getBoundingClientRect();
      const x = box.left + box.width / 2;
      const y = box.top + box.height / 2;
      const hit = document.elementFromPoint(x, y);
      const hitButton = hit instanceof Element ? hit.closest("button") : null;
      arrow.addEventListener("click", () => {
        about.scrollIntoView({ behavior: "auto" });
      });
      hit?.dispatchEvent(
        new MouseEvent("click", { bubbles: true, clientX: x, clientY: y }),
      );
      return {
        width: box.width,
        height: box.height,
        x,
        y,
        hitTag: hit?.tagName ?? null,
        hitClass: hit instanceof HTMLElement ? hit.className : "",
        hitLabel:
          hitButton?.getAttribute("aria-label") ??
          (hit instanceof HTMLElement ? hit.getAttribute("aria-label") : null),
        arrowHit: hit instanceof Node && arrow.contains(hit),
        scrolled: about.getBoundingClientRect().top < 1,
        aboutTop: about.getBoundingClientRect().top,
      };
    });
  } finally {
    await page.close();
  }
}

describe.skipIf(!layout.chromeFound)(
  "LoginPage Read about Berean arrow",
  () => {
    it("receives pointer clicks at 1280x800 and 1194x834 and scrolls to about", async () => {
      for (const viewport of VIEWPORTS) {
        const report = await clickArrowAtViewport(viewport);
        const json = JSON.stringify({ viewport, report });
        expect(report.arrowHit, json).toBe(true);
        expect(report.hitLabel, json).toBe("Read about Berean");
        expect(report.scrolled, json).toBe(true);
      }
    }, 30_000);
  },
);
