import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import {
  parseEsvHtmlResponse,
  parsePassageHtmlIntoVerses,
} from "../../shared/esv-html";

const fixturesDir = join(
  dirname(fileURLToPath(import.meta.url)),
  "../../shared/fixtures/esv-html",
);

function loadFixture(slug: string): unknown {
  const raw = readFileSync(join(fixturesDir, `${slug}.json`), "utf8");
  return JSON.parse(raw) as unknown;
}

describe("parseEsvHtmlResponse / Song of Solomon 1", () => {
  const data = parseEsvHtmlResponse(loadFixture("song-of-solomon-1"));

  it("parses canonical and copyright from the HTML envelope", () => {
    expect(data.canonical).toBe("Song of Solomon 1");
    expect(data.copyright.toLowerCase()).toContain("esv");
    expect(data.copyright).toContain("Crossway");
  });

  it("attaches editorial headings to the following verse", () => {
    expect(data.verses.find((v) => v.number === 2)).toMatchObject({
      heading: "The Bride Confesses Her Love",
      subheading: "She",
    });
    expect(data.verses.find((v) => v.number === 8)).toMatchObject({
      heading: "Solomon and His Bride Delight in Each Other",
      subheading: "He",
    });
    expect(data.verses.find((v) => v.number === 1)?.heading).toBeUndefined();
  });

  it("keeps She / He / Others as subheading or mid sub from HTML marks", () => {
    expect(data.verses.find((v) => v.number === 2)?.subheading).toBe("She");
    expect(data.verses.find((v) => v.number === 5)?.subheading).toBe("She");
    expect(data.verses.find((v) => v.number === 8)?.subheading).toBe("He");

    const v4 = data.verses.find((v) => v.number === 4);
    expect(v4).toBeDefined();
    if (!v4) return;
    expect(v4.text).toContain("Draw me after you");
    expect(v4.text).toContain("We will exult and rejoice");
    expect(v4.text).not.toContain("Others");
    expect(v4.text).not.toContain("She");
    expect(v4.midHeadings).toHaveLength(1);
    const mid = v4.midHeadings?.[0];
    expect(mid).toMatchObject({ text: "Others", variant: "sub" });
    expect(mid?.offset).toBeGreaterThan(0);
    expect(v4.subheading).toBeUndefined();
  });

  it("decodes HTML entities and scales poetry to application indent steps", () => {
    for (const verse of data.verses) {
      expect(verse.text).not.toMatch(/&nbsp;|&amp;|&lt;|&gt;|&#\d+;/);
    }
    const v2 = data.verses.find((v) => v.number === 2);
    expect(v2?.text).toMatch(/^Let him kiss me/);
    // Crossway's HTML `&nbsp;` steps (2/4) become application steps (4/8).
    expect(v2?.text).toMatch(/\n {4}For your love is better than wine/);

    const v3 = data.verses.find((v) => v.number === 3);
    expect(v3?.text).toMatch(/^your anointing oils are fragrant/);
    expect(v3?.text).toMatch(/\n {4}your name is oil poured out/);
    expect(v3?.text).toMatch(/\n {8}therefore virgins love you/);
  });
});

describe("parseEsvHtmlResponse / Psalm 119 acrostics", () => {
  const data = parseEsvHtmlResponse(loadFixture("psalm-119-1-16"));

  it("promotes acrostic letters to subheading", () => {
    expect(data.canonical).toBe("Psalm 119:1–16");
    expect(data.verses.find((v) => v.number === 1)).toMatchObject({
      heading: "Your Word Is a Lamp to My Feet",
      subheading: "Aleph",
    });
    expect(data.verses.find((v) => v.number === 1)?.text).not.toContain(
      "Aleph",
    );
    expect(data.verses.find((v) => v.number === 9)).toMatchObject({
      number: 9,
      subheading: "Beth",
    });
    expect(data.verses.find((v) => v.number === 8)?.text).not.toContain("Beth");
  });
});

describe("parseEsvHtmlResponse / 2 Samuel 12:15 mid-verse heading", () => {
  const data = parseEsvHtmlResponse(loadFixture("2-samuel-12-15-16"));

  it("records a mid section heading with a paragraph break retained in text", () => {
    const v15 = data.verses.find((v) => v.number === 15);
    expect(v15).toBeDefined();
    if (!v15) return;
    expect(v15.heading).toBeUndefined();
    expect(v15.midHeadings).toHaveLength(1);
    const mid = v15.midHeadings?.[0];
    expect(mid).toMatchObject({
      text: "David’s Child Dies",
      variant: "section",
    });

    const offset = mid?.offset ?? -1;
    expect(offset).toBeGreaterThan(0);
    const before = v15.text.slice(0, offset);
    const after = v15.text.slice(offset);
    expect(before).toContain("Then Nathan went to his house.");
    expect(before.endsWith("\n\n")).toBe(true);
    expect(after).toContain(
      "And the LORD afflicted the child that Uriah’s wife bore to David, and he became sick.",
    );
    expect(v15.text).not.toContain("David’s Child Dies");

    expect(data.verses.find((v) => v.number === 16)?.text).toContain(
      "David therefore sought God on behalf of the child.",
    );
  });
});

describe("parseEsvHtmlResponse / Jude (single-chapter book)", () => {
  const data = parseEsvHtmlResponse(loadFixture("jude"));

  it("parses the whole book from a bare book-name query", () => {
    expect(data.canonical).toBe("Jude");
    expect(data.verses).toHaveLength(25);
    expect(data.verses[0]?.number).toBe(1);
    expect(data.verses.at(-1)?.number).toBe(25);
  });

  it("reads the chapter-num label `1:1` as verse 1", () => {
    const v1 = data.verses.find((v) => v.number === 1);
    expect(v1?.heading).toBe("Greeting");
    expect(v1?.text).toMatch(/^Jude, a servant of Jesus Christ/);
    expect(v1?.text).toContain("To those who are called");
  });

  it("attaches the remaining editorial headings", () => {
    expect(data.verses.find((v) => v.number === 3)?.heading).toBe(
      "Judgment on False Teachers",
    );
    expect(data.verses.find((v) => v.number === 17)?.heading).toBe(
      "A Call to Persevere",
    );
    expect(data.verses.find((v) => v.number === 24)?.heading).toBe("Doxology");
  });
});

describe("parsePassageHtmlIntoVerses", () => {
  it("returns an empty list for empty HTML", () => {
    expect(parsePassageHtmlIntoVerses("")).toEqual([]);
  });

  it.each([
    [
      "punctuation touching a tag",
      "saying, “<i>Eli, Eli</i>,” that is",
      "saying, “Eli, Eli,” that is",
    ],
    [
      "a tag inside a word",
      "the L<span>ORD</span>’s house",
      "the LORD’s house",
    ],
    ["spaces outside a tag", "he <i>is</i> good", "he is good"],
    ["spaces inside a tag", "he<i> is </i>good", "he is good"],
    ["only a space between tags", "<i>is</i> <i>good</i>", "is good"],
  ])("keeps the spacing of the HTML with %s", (_case, html, text) => {
    const verses = parsePassageHtmlIntoVerses(
      `<p><b class="verse-num">46&nbsp;</b>${html}</p>`,
    );
    expect(verses.map((verse) => verse.text)).toEqual([text]);
  });
});
