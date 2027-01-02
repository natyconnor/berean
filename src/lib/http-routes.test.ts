import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { BIBLE_BOOKS } from "@/lib/bible-books";
import {
  APP_ROUTE_PATTERNS,
  PUBLIC_SITEMAP_PATHS,
  canonicalRedirectHref,
  stripTrailingSlashes,
  publicPageUrl,
  resolveAppPath,
} from "../../shared/http-routes";

describe("resolveAppPath", () => {
  it("treats the issue examples as unknown, static, or canonical redirects", () => {
    expect(resolveAppPath("/this-page-does-not-exist-123")).toEqual({
      type: "not-found",
    });
    expect(resolveAppPath("/api/health")).toEqual({ type: "not-found" });
    expect(resolveAppPath("/robots.txt")).toEqual({ type: "static-file" });
    expect(resolveAppPath("/sitemap.xml")).toEqual({ type: "static-file" });
    expect(resolveAppPath("/favicon.ico")).toEqual({ type: "static-file" });
    expect(resolveAppPath("/privacy/")).toEqual({
      type: "redirect",
      pathname: "/privacy",
    });
    expect(resolveAppPath("/PRIVACY")).toEqual({
      type: "redirect",
      pathname: "/privacy",
    });
    expect(resolveAppPath("/privacy")).toEqual({ type: "serve" });
    expect(resolveAppPath("/license")).toEqual({ type: "serve" });
    expect(resolveAppPath("/LICENSE")).toEqual({
      type: "redirect",
      pathname: "/license",
    });
  });

  it("serves known routes and redirects case or trailing-slash variants", () => {
    expect(resolveAppPath("/")).toEqual({ type: "serve" });
    expect(resolveAppPath("/terms")).toEqual({ type: "serve" });
    expect(resolveAppPath("/Terms/")).toEqual({
      type: "redirect",
      pathname: "/terms",
    });
    expect(resolveAppPath("/search")).toEqual({ type: "serve" });
    expect(resolveAppPath("/SETTINGS/TAGS")).toEqual({
      type: "redirect",
      pathname: "/settings/tags",
    });
    expect(resolveAppPath("/settings/tags/")).toEqual({
      type: "redirect",
      pathname: "/settings/tags",
    });
  });

  it("prefers static segments over dynamic ids and preserves id casing", () => {
    expect(resolveAppPath("/memory/learn")).toEqual({ type: "serve" });
    expect(resolveAppPath("/MEMORY/LEARN")).toEqual({
      type: "redirect",
      pathname: "/memory/learn",
    });
    expect(resolveAppPath("/memory/AbC123")).toEqual({ type: "serve" });
    expect(resolveAppPath("/memory/verses")).toEqual({ type: "serve" });
    expect(resolveAppPath("/memory/progress")).toEqual({ type: "serve" });
    expect(resolveAppPath("/memory/library")).toEqual({ type: "serve" });
    expect(resolveAppPath("/memory/verse/AbC123")).toEqual({ type: "serve" });
    expect(resolveAppPath("/MEMORY/VERSE/AbC123")).toEqual({
      type: "redirect",
      pathname: "/memory/verse/AbC123",
    });
    expect(resolveAppPath("/Memory/AbC123/")).toEqual({
      type: "redirect",
      pathname: "/memory/AbC123",
    });
    expect(resolveAppPath("/memory/presets/PresetId")).toEqual({
      type: "serve",
    });
    expect(resolveAppPath("/MEMORY/PRESETS/PresetId")).toEqual({
      type: "redirect",
      pathname: "/memory/presets/PresetId",
    });
    expect(resolveAppPath("/memory/pack_1/learn/extra")).toEqual({
      type: "not-found",
    });
    expect(resolveAppPath("/passage")).toEqual({ type: "not-found" });
    expect(resolveAppPath("/passage/John-3")).toEqual({ type: "serve" });
    expect(resolveAppPath("/memory/pack/unknown")).toEqual({
      type: "not-found",
    });
  });

  it("does not treat internal double slashes as a route", () => {
    expect(resolveAppPath("/privacy//extra")).toEqual({ type: "not-found" });
    expect(resolveAppPath("/memory//learn")).toEqual({ type: "not-found" });
  });

  it("strips repeated trailing slashes and file trailing slashes", () => {
    expect(resolveAppPath("/privacy///")).toEqual({
      type: "redirect",
      pathname: "/privacy",
    });
    expect(resolveAppPath("/favicon.ico/")).toEqual({
      type: "redirect",
      pathname: "/favicon.ico",
    });
  });
});

describe("passage references", () => {
  it("serves canonical chapters and in-range verse queries", () => {
    expect(resolveAppPath("/passage/John-1")).toEqual({ type: "serve" });
    expect(resolveAppPath("/passage/John-21")).toEqual({ type: "serve" });
    expect(resolveAppPath("/passage/1Corinthians-13")).toEqual({
      type: "serve",
    });
    expect(resolveAppPath("/passage/SongOfSolomon-8")).toEqual({
      type: "serve",
    });
    expect(resolveAppPath("/passage/Psalms-119")).toEqual({ type: "serve" });
    expect(resolveAppPath("/passage/3John-1")).toEqual({ type: "serve" });
    expect(
      resolveAppPath("/passage/John-3", "?startVerse=16&endVerse=16"),
    ).toEqual({ type: "serve" });
    expect(resolveAppPath("/passage/John-3", "?startVerse=36")).toEqual({
      type: "serve",
    });
    expect(resolveAppPath("/passage/John-3", "?mode=read")).toEqual({
      type: "serve",
    });
    expect(
      resolveAppPath("/passage/John-3", "?startVerse=16&endVerse=10"),
    ).toEqual({ type: "serve" });
  });

  it("404s unparseable, unknown, and out-of-range passage references", () => {
    expect(resolveAppPath("/passage/John")).toEqual({ type: "not-found" });
    expect(resolveAppPath("/passage/John-")).toEqual({ type: "not-found" });
    expect(resolveAppPath("/passage/John-0")).toEqual({ type: "not-found" });
    expect(resolveAppPath("/passage/-1")).toEqual({ type: "not-found" });
    expect(resolveAppPath("/passage/NotABook-1")).toEqual({
      type: "not-found",
    });
    expect(resolveAppPath("/passage/John-22")).toEqual({ type: "not-found" });
    expect(resolveAppPath("/passage/John-99")).toEqual({ type: "not-found" });
    expect(resolveAppPath("/passage/Obadiah-2")).toEqual({ type: "not-found" });
    expect(resolveAppPath("/passage/SongOfSolomon-9")).toEqual({
      type: "not-found",
    });
    expect(resolveAppPath("/passage/John-3:16")).toEqual({ type: "not-found" });
    expect(resolveAppPath("/passage/John-3", "?startVerse=37")).toEqual({
      type: "not-found",
    });
    expect(
      resolveAppPath("/passage/John-3", "?startVerse=16&endVerse=37"),
    ).toEqual({ type: "not-found" });
    expect(resolveAppPath("/passage/John-3", "?startVerse=foo")).toEqual({
      type: "not-found",
    });
    expect(resolveAppPath("/passage/John-3", "?startVerse=0")).toEqual({
      type: "not-found",
    });
    expect(resolveAppPath("/passage/john-3", "?startVerse=999")).toEqual({
      type: "not-found",
    });
  });

  it("serves chapter 1 of every book and rejects the next chapter", () => {
    for (const book of BIBLE_BOOKS) {
      const id = book.name.replace(/ of /g, " Of ").replace(/\s/g, "");
      expect(resolveAppPath(`/passage/${id}-1`), book.name).toEqual({
        type: "serve",
      });
      expect(
        resolveAppPath(`/passage/${id}-${book.chapters + 1}`),
        book.name,
      ).toEqual({ type: "not-found" });
    }
  });

  it("redirects case and trailing-slash variants of a real passage", () => {
    expect(resolveAppPath("/passage/john-3")).toEqual({
      type: "redirect",
      pathname: "/passage/John-3",
    });
    expect(resolveAppPath("/PASSAGE/John-3/")).toEqual({
      type: "redirect",
      pathname: "/passage/John-3",
    });
    expect(resolveAppPath("/passage/1corinthians-13")).toEqual({
      type: "redirect",
      pathname: "/passage/1Corinthians-13",
    });
    expect(resolveAppPath("/passage/songofsolomon-1")).toEqual({
      type: "redirect",
      pathname: "/passage/SongOfSolomon-1",
    });
    // Escapes as `URL.pathname` leaves them.
    expect(resolveAppPath("/passage/Song%20of%20Solomon-8")).toEqual({
      type: "redirect",
      pathname: "/passage/SongOfSolomon-8",
    });
    expect(resolveAppPath("/passage/John%zz-3")).toEqual({ type: "not-found" });
    expect(
      canonicalRedirectHref("/passage/john-3", "?startVerse=16", "top"),
    ).toBe("/passage/John-3?startVerse=16#top");
  });
});

describe("canonicalRedirectHref", () => {
  it("keeps the query string and hash when normalizing", () => {
    expect(canonicalRedirectHref("/PRIVACY", "?from=email", "policy")).toBe(
      "/privacy?from=email#policy",
    );
    expect(canonicalRedirectHref("/privacy/", "", "#top")).toBe("/privacy#top");
  });

  it("returns null when the path is already canonical", () => {
    expect(canonicalRedirectHref("/privacy", "?x=1", "")).toBeNull();
    expect(canonicalRedirectHref("/this-page-does-not-exist-123")).toBeNull();
    expect(canonicalRedirectHref("/robots.txt")).toBeNull();
  });
});

describe("route table parity", () => {
  it("matches the generated TanStack route tree", () => {
    const source = fs.readFileSync(
      path.join(process.cwd(), "src/routeTree.gen.ts"),
      "utf8",
    );
    const treePaths = [...source.matchAll(/path: '([^']+)'/g)].map((match) =>
      stripTrailingSlashes(match[1] ?? ""),
    );

    const uniqueTree = [...new Set(treePaths)].sort();
    expect(uniqueTree).toEqual([...APP_ROUTE_PATTERNS, "/admin"].sort());
  });

  it("keeps /admin as HTTP 404 so a direct request matches any unknown path", () => {
    expect(resolveAppPath("/admin")).toEqual({ type: "not-found" });
    expect(resolveAppPath("/ADMIN")).toEqual({ type: "not-found" });
    expect(resolveAppPath("/admin/")).toEqual({ type: "not-found" });
  });

  it("does not catch all paths in vercel.json", () => {
    const config: unknown = JSON.parse(
      fs.readFileSync(path.join(process.cwd(), "vercel.json"), "utf8"),
    );
    expect(config).not.toHaveProperty("rewrites");
  });

  it("lists only canonical public pages in sitemap files", () => {
    const sitemap = fs.readFileSync(
      path.join(process.cwd(), "public/sitemap.xml"),
      "utf8",
    );
    const robots = fs.readFileSync(
      path.join(process.cwd(), "public/robots.txt"),
      "utf8",
    );

    for (const page of PUBLIC_SITEMAP_PATHS) {
      expect(resolveAppPath(page)).toEqual({ type: "serve" });
      expect(sitemap).toContain(`<loc>${publicPageUrl(page)}</loc>`);
    }

    expect(sitemap).not.toContain("/memory");
    expect(robots).toContain(
      "Sitemap: https://berean.nathanconnor.dev/sitemap.xml",
    );
    expect(robots).toContain("Allow: /privacy$");
    expect(robots).toContain("Allow: /terms$");
    expect(robots).toContain("Allow: /license$");
    expect(robots).toContain("Allow: /download$");
    expect(robots).toContain("Allow: /sample$");
    expect(robots).toContain("Allow: /sitemap.xml$");
    // Without the scripts and styles, a crawler sees an empty page.
    expect(robots).toContain("Allow: /assets/\n");
    expect(PUBLIC_SITEMAP_PATHS).toContain("/download");
    expect(robots.startsWith("User-agent:")).toBe(true);
  });

  it("keeps the in-app license page in sync with the repo LICENSE", () => {
    const repoLicense = fs.readFileSync(
      path.join(process.cwd(), "LICENSE"),
      "utf8",
    );
    const pageLicense = fs.readFileSync(
      path.join(process.cwd(), "src/content/legal/license.md"),
      "utf8",
    );
    expect(pageLicense.startsWith("# License\n")).toBe(true);
    expect(pageLicense).toContain(repoLicense.trim());
  });
});
