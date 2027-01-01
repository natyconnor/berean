import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  HOME_PAGE_CLOSING,
  HOME_PAGE_DEVICE_NOTE,
  HOME_PAGE_FEATURES,
  HOME_PAGE_INTRO,
  HOME_PAGE_PREVIEW_IMAGE,
  homePageStaticHtml,
  linkPreviewTagsHtml,
} from "../../shared/home-page-copy";

const ROOT = process.cwd();

describe("home page HTML for crawlers", () => {
  it("carries every section's title and words", () => {
    const html = homePageStaticHtml();
    for (const section of [
      HOME_PAGE_INTRO,
      ...HOME_PAGE_FEATURES,
      HOME_PAGE_CLOSING,
    ]) {
      expect(html).toContain(`<h2>${section.title}</h2>`);
      expect(html).toContain(section.body);
    }
    expect(html).toContain(HOME_PAGE_DEVICE_NOTE);
  });

  it("has each placeholder the build fills in exactly once", () => {
    const indexHtml = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
    for (const placeholder of [
      "<!-- link-preview-tags -->",
      "<!-- home-page-canonical -->",
      "<!-- home-page-static -->",
      "<title>Berean</title>",
    ]) {
      expect(indexHtml.split(placeholder), placeholder).toHaveLength(2);
    }
  });

  it("points link previews at an image that exists and crawlers may fetch", () => {
    const { path: imagePath } = HOME_PAGE_PREVIEW_IMAGE;
    expect(linkPreviewTagsHtml()).toContain(
      `content="https://berean.nathanconnor.dev${imagePath}"`,
    );
    expect(fs.existsSync(path.join(ROOT, "public", imagePath))).toBe(true);
    expect(
      fs.readFileSync(path.join(ROOT, "public/robots.txt"), "utf8"),
    ).toContain(`Allow: ${imagePath}$`);
  });
});
