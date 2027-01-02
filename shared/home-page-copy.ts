import { CANONICAL_ORIGIN, SAMPLE_CHAPTER_PATH } from "./http-routes";

/**
 * Words on the home page below the opening screen, and in search results and
 * shared links. The page (`src/components/home/home-page-about.tsx`) and the
 * static HTML that `vite.config.ts` writes for crawlers both read them here.
 */

export const HOME_PAGE_TITLE =
  "Berean: Verse-by-Verse Bible Notes and Scripture Memory";

export const HOME_PAGE_DESCRIPTION =
  "Study God’s word verse by verse. Write notes beside the text, connect them across Scripture, and memorize what you study. Free, with the ESV.";

export const HOME_PAGE_PREVIEW_IMAGE = {
  path: "/berean-preview.jpg",
  width: 1200,
  height: 630,
  alt: "Berean, over a painting of a man studying a scroll by lamplight",
} as const;

export type HomePageFeatureId = "notes" | "links" | "memory";

export interface HomePageSection {
  title: string;
  body: string;
}

export const HOME_PAGE_INTRO: HomePageSection = {
  title: "Slow down with God’s word",
  body: "Berean is a quiet place to study the Bible one verse at a time. Jot down what sticks out to you as you read, and over time you’ll build your own library of what God has shown you in His word.",
};

/** Under the intro, in smaller type. */
export const HOME_PAGE_DEVICE_NOTE =
  "Studying God’s word is best done intentionally and distraction-free, with plenty of room to read and write, so Berean is made for computers and tablets, not phones.";

export const HOME_PAGE_FEATURES: readonly (HomePageSection & {
  id: HomePageFeatureId;
})[] = [
  {
    id: "notes",
    title: "Stay close to the text",
    body: "Write notes on a verse, a passage or a whole chapter, right beside the text. It’s like writing in the margins of your Bible, but with unlimited room, and you’ll see your past thoughts whenever you reread a passage.",
  },
  {
    id: "links",
    title: "Let Scripture interpret Scripture",
    body: "Link your notes to any other verse, passage or chapter, and see how the Bible fits together. Tag them by theme, and search everything you’ve written.",
  },
  {
    id: "memory",
    title: "Store it up in your heart",
    body: "Go beyond notes and memorize Scripture too. Berean uses spaced repetition, a proven method where you review a verse less often as you master it. Longer passages have their own dedicated learning path, so you can memorize whole sections and entire chapters.",
  },
];

/** `body` runs straight into the link, which ends the sentence. */
export const HOME_PAGE_CLOSING = {
  title: "Examine the Scriptures daily",
  body: "Berean is free, with no ads. Use it in your browser or as a Mac app, with a full iPad app on the way. It’s also open source, and feedback and ideas are welcome",
  linkText: "on GitHub",
  linkHref: "https://github.com/natyconnor/berean/issues",
  sampleLinkText: "Explore a sample chapter",
} as const;

function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function metaTag(attribute: "name" | "property", key: string, content: string) {
  return `<meta ${attribute}="${key}" content="${escapeHtml(content)}" />`;
}

/** Description and link preview tags. Every page has them. */
export function linkPreviewTagsHtml(): string {
  const image = HOME_PAGE_PREVIEW_IMAGE;
  return [
    metaTag("name", "description", HOME_PAGE_DESCRIPTION),
    metaTag("property", "og:type", "website"),
    metaTag("property", "og:site_name", "Berean"),
    metaTag("property", "og:title", HOME_PAGE_TITLE),
    metaTag("property", "og:description", HOME_PAGE_DESCRIPTION),
    metaTag("property", "og:image", `${CANONICAL_ORIGIN}${image.path}`),
    metaTag("property", "og:image:width", String(image.width)),
    metaTag("property", "og:image:height", String(image.height)),
    metaTag("property", "og:image:alt", image.alt),
    metaTag("name", "twitter:card", "summary_large_image"),
  ].join("\n    ");
}

/** Only `/` gets this: it says which address search results should show. */
export function homePageCanonicalTagHtml(): string {
  return `<link rel="canonical" href="${CANONICAL_ORIGIN}/" />`;
}

/**
 * The home page's words as plain HTML inside `#root`, for crawlers and
 * browsers that don't run JavaScript. React replaces it when it mounts, and
 * the splash covers it until then.
 */
export function homePageStaticHtml(): string {
  const section = ({ title, body }: HomePageSection) =>
    `<h2>${escapeHtml(title)}</h2>\n<p>${escapeHtml(body)}</p>`;
  const closing = HOME_PAGE_CLOSING;
  return [
    '<main style="max-width: 40rem; margin: 0 auto; padding: 3rem 1.5rem; color: #fff; font-family: serif">',
    "<h1>Berean</h1>",
    section(HOME_PAGE_INTRO),
    `<p>${escapeHtml(HOME_PAGE_DEVICE_NOTE)}</p>`,
    ...HOME_PAGE_FEATURES.map(section),
    `<h2>${escapeHtml(closing.title)}</h2>`,
    `<p>${escapeHtml(closing.body)} <a href="${closing.linkHref}" style="color: inherit">${closing.linkText}</a>.</p>`,
    `<p><a href="${SAMPLE_CHAPTER_PATH}" style="color: inherit">${closing.sampleLinkText}</a></p>`,
    "</main>",
  ].join("\n");
}
