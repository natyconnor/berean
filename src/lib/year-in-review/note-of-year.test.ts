import { describe, expect, it } from "vitest";
import {
  bestExcerpt,
  pickNotesOfYear,
  type NoteOfYearInput,
} from "./note-of-year";

const base = (
  id: string,
  text: string,
  over: Partial<NoteOfYearInput> = {},
): NoteOfYearInput => ({
  id,
  text,
  createdAt: 1,
  updatedAt: 1,
  chapters: [`Book${id}|1`],
  onVerse: false,
  onHome: false,
  revisited: false,
  ...over,
});

const REFLECTION =
  "I had read this chapter a dozen times and never noticed how patient God is with Peter. " +
  "It reminds me that my failures are not the end of the story. " +
  "I want to trust him the way Peter learned to, slowly and honestly.";

const OUTLINE =
  "- Peter denies Jesus three times\n- The rooster crows\n- Jesus looks at Peter\n" +
  "- Peter weeps bitterly\n- Compare with Judas in chapter 27\n- Theme: restoration";

describe("pickNotesOfYear", () => {
  it("leaves out notes under 20 words of their own, quoted verses excluded", () => {
    const quoted = `> ${"word ".repeat(40)}\nShort thought here.`;
    expect(pickNotesOfYear([base("a", quoted)], null)).toEqual([]);
  });

  it("prefers a reflective note over an outline of the same length", () => {
    const picks = pickNotesOfYear(
      [base("outline", OUTLINE), base("reflect", REFLECTION)],
      null,
    );
    expect(picks.map((p) => p.noteId)).toEqual(["reflect", "outline"]);
    expect(picks[1]?.reasons).toContain("mostly a list");
  });

  it("rewards notes they came back to and notes on the verse of the year", () => {
    // Same length and tone; only the place name differs.
    const plain = (place: string) =>
      `This passage is about the faithfulness of the covenant and the way the promise holds across many generations in the land of ${place}.`;
    const picks = pickNotesOfYear(
      [
        base("a", plain("Moab")),
        base("b", plain("Edom"), { revisited: true }),
        base("c", plain("Judah"), { onVerse: true }),
      ],
      null,
    );
    expect(picks.map((p) => p.noteId)).toEqual(["c", "b", "a"]);
    expect(picks[0]?.reasons).toContain("on your verse of the year");
  });

  it("takes one note per chapter while other chapters are left", () => {
    const other =
      "Jesus asks Peter three times if he loves him, and I realized it mirrors the three denials. Grace meets him exactly where he fell.";
    const picks = pickNotesOfYear(
      [
        base("a", REFLECTION, { chapters: ["Luke|22"], revisited: true }),
        base("b", `${REFLECTION} I keep praying it.`, {
          chapters: ["Luke|22"],
          revisited: true,
        }),
        base("c", other, { chapters: ["John|21"] }),
      ],
      null,
      2,
    );
    expect(picks.map((p) => p.noteId)).toEqual(["b", "c"]);
  });

  it("never offers two excerpts that share a sentence", () => {
    const picks = pickNotesOfYear(
      [
        base("a", REFLECTION, { chapters: ["Luke|22"] }),
        base("b", REFLECTION, { chapters: ["John|21"] }),
      ],
      null,
    );
    expect(picks).toHaveLength(1);
  });
});

describe("bestExcerpt", () => {
  it("picks the reflective stretch and skips questions", () => {
    const text =
      "Who is the audience of this letter and when was it written to them? " +
      "Context: written from prison. " +
      "I realized today that Paul’s joy never depended on his circumstances, and I want that kind of joy in Christ.";
    const ex = bestExcerpt(text, null);
    expect(ex?.excerpt).toMatch(/^I realized today/);
    expect(ex?.cutBefore).toBe(true);
  });

  it("trims one very long sentence and marks the cut", () => {
    const long = `I ${"keep thinking about this ".repeat(20)}today.`;
    const ex = bestExcerpt(long, null);
    expect(ex?.excerpt.split(/\s+/).length).toBe(45);
    expect(ex?.cutAfter).toBe(true);
  });
});
