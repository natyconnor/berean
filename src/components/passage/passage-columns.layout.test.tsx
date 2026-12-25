/**
 * @vitest-environment node
 */
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import type { ReactNode } from "react";
import tailwindcss from "@tailwindcss/vite";
import { chromium, type Browser } from "playwright-core";
import { createServer, type ViteDevServer } from "vite";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  NoteContent,
  NoteTagList,
} from "@/components/notes/view/note-card-primitives";
import { TooltipProvider } from "@/components/ui/tooltip";
import { StagedOnboardingContext } from "@/components/tutorial/staged-onboarding-context";
import { findChromeExecutable } from "@/test/find-chrome";
import { PassageViewHeader } from "./passage-view-header";
import { PASSAGE_COLUMNS_CLASS } from "./passage-columns";

vi.mock("convex/react", () => import("@/test/convex-mock"));

vi.mock("@/lib/use-tabs", () => ({
  useTabs: () => ({
    navigateActiveTab: () => undefined,
  }),
}));

vi.mock("@/lib/tag-color-styles", () => ({
  useStarterTagBadgeStyle: () => () => undefined,
}));

/**
 * jsdom does not resolve grid tracks or container queries. This loads the
 * real Tailwind CSS in headless Chrome and measures the passage / notes split.
 */

const CHROME_SKIP_NOTE =
  "Chrome not found. Set CHROME_PATH to run the passage column layout test.";

const chromeExecutablePath = findChromeExecutable();

const VIEWPORTS = [1600, 1440, 1280, 1100, 1024, 960, 900, 861, 768] as const;

const LONG_VERSE =
  "In the beginning was the Word, and the Word was with God, and the Word was God. He was in the beginning with God. All things were made through him, and without him was not any thing made that was made.";

const LONG_URL =
  "https://example.com/a/very/long/url/without/any/breaks/in/it/at/all";

const LONG_TAG = "a".repeat(48);

const URL_VIEWPORTS = [900, 861, 768] as const;

function revealedOnboarding(children: ReactNode) {
  return (
    <StagedOnboardingContext.Provider
      value={{
        milestones: {
          notesCount: 12,
          taggedNotesCount: 0,
          distinctTagCount: 0,
          heartsCount: 0,
          hasInlineVerseLink: false,
          hasExplicitVerseLink: false,
          starterTagCount: 0,
          customTagCount: 0,
        },
        isHintCompleted: () => true,
        isHintDismissed: () => false,
        isHintShown: () => true,
        isHintPending: () => false,
        isHintDisplayActive: () => false,
        requestHintDisplay: () => undefined,
        releaseHintDisplay: () => undefined,
        markShown: () => undefined,
        complete: () => undefined,
        dismiss: () => undefined,
        isLoading: false,
      }}
    >
      {children}
    </StagedOnboardingContext.Provider>
  );
}

const GUTTER_CLASS = "max-w-[1320px] mx-auto pl-16 pr-5";

/** Header states: plain, Expand on, Focus on. */
type HeaderMode = "default" | "expanded" | "focus";
const HEADER_MODES = ["default", "expanded", "focus"] as const;

/** Note card states: a collapsed preview or an expanded note. */
type CardMode = "collapsed" | "expanded";
const CARD_MODES = ["collapsed", "expanded"] as const;

function gridFrame(width: number, copy: "short" | "long"): ReactNode {
  const verse = copy === "short" ? "Jesus wept." : LONG_VERSE;
  return (
    <div
      data-frame
      data-kind="grid"
      data-width={width}
      data-copy={copy}
      style={{ width }}
    >
      <div className={GUTTER_CLASS}>
        <div className={`grid ${PASSAGE_COLUMNS_CLASS}`}>
          <div className="min-w-0" data-text>
            <p className="m-0">{verse}</p>
          </div>
          <div className="min-w-0" data-notes>
            <p className="m-0">
              A note that should wrap inside the notes column as it narrows.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

function longUrlFrame(width: number): ReactNode {
  return (
    <div data-frame data-kind="url" data-width={width} style={{ width }}>
      <div className={GUTTER_CLASS}>
        <div className={`grid ${PASSAGE_COLUMNS_CLASS}`}>
          <div className="min-w-0" data-text>
            <p className="m-0">{LONG_VERSE}</p>
          </div>
          <div className="min-w-0" data-notes>
            <div className="rounded-lg px-3 py-2.5 text-sm bg-card" data-card>
              <div className="flex items-start justify-between gap-2">
                <NoteContent
                  content={`${LONG_URL}\nordinary wrapping words`}
                  className="min-w-0 flex-1"
                />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function longTagFrame(mode: CardMode, width: number): ReactNode {
  const card =
    mode === "expanded" ? (
      <div className="rounded-lg px-3 py-2.5 text-sm bg-card" data-card>
        <div className="flex items-start justify-between gap-2">
          <NoteContent
            content="A short note body."
            className="min-w-0 flex-1"
          />
        </div>
        <NoteTagList tags={[LONG_TAG]} size="xs" className="mt-2" />
      </div>
    ) : (
      <div
        className="flex min-h-10 w-full flex-col justify-center gap-1 rounded-lg bg-card py-2 pl-3 pr-12 text-left text-[13px]"
        data-card
      >
        <NoteContent
          content="A short note body."
          truncateAt={100}
          className="text-muted-foreground line-clamp-2"
        />
        <NoteTagList tags={[LONG_TAG]} />
      </div>
    );
  return (
    <div
      data-frame
      data-kind="tag"
      data-mode={mode}
      data-width={width}
      style={{ width }}
    >
      <div className={GUTTER_CLASS}>
        <div className={`grid ${PASSAGE_COLUMNS_CLASS}`}>
          <div className="min-w-0" data-text>
            <p className="m-0">{LONG_VERSE}</p>
          </div>
          <div className="min-w-0" data-notes>
            {card}
          </div>
        </div>
      </div>
    </div>
  );
}

function headerFrame(mode: HeaderMode, width: number): ReactNode {
  return (
    <div
      data-frame
      data-kind="header"
      data-mode={mode}
      data-width={width}
      style={{ width }}
    >
      <PassageViewHeader
        book="1 Thessalonians"
        chapter={1}
        isScrolled={false}
        passageGridClass={PASSAGE_COLUMNS_CLASS}
        headerInnerClass={GUTTER_CLASS}
        areAllNotesExpanded={mode === "expanded"}
        isFocusMode={mode === "focus"}
        showSectionHeaders={false}
        hasAnyNotes
        chapterNotesCount={4}
        maxNotesPerVerse={2}
        onToggleExpandAllNotes={() => undefined}
        onToggleFocusMode={() => undefined}
        onToggleSectionHeaders={() => undefined}
        onChapterNotesClick={() => undefined}
      />
    </div>
  );
}

function layoutMarkup(): string {
  return renderToStaticMarkup(
    <TooltipProvider>
      {revealedOnboarding(
        <div>
          {VIEWPORTS.flatMap((width) =>
            (["short", "long"] as const).map((copy) => (
              <div key={`grid-${width}-${copy}`}>{gridFrame(width, copy)}</div>
            )),
          )}
          {VIEWPORTS.flatMap((width) =>
            HEADER_MODES.map((mode) => (
              <div key={`header-${mode}-${width}`}>
                {headerFrame(mode, width)}
              </div>
            )),
          )}
          {URL_VIEWPORTS.map((width) => (
            <div key={`url-${width}`}>{longUrlFrame(width)}</div>
          ))}
          {URL_VIEWPORTS.flatMap((width) =>
            CARD_MODES.map((mode) => (
              <div key={`tag-${mode}-${width}`}>
                {longTagFrame(mode, width)}
              </div>
            )),
          )}
        </div>,
      )}
    </TooltipProvider>,
  );
}

interface ColumnMeasure {
  text: number;
  notes: number;
  overflow: number;
}

interface ControlBox {
  name: string;
  column: "text" | "notes";
  left: number;
  right: number;
  top: number;
  bottom: number;
}

interface HeaderMeasure {
  text: number;
  notes: number;
  overflow: number;
  frameRight: number;
  controls: ControlBox[];
}

interface UrlMeasure {
  width: number;
  overflow: number;
  notes: number;
  card: number;
  body: number;
  bodyOverflow: number;
}

interface TagMeasure {
  width: number;
  mode: string;
  overflow: number;
  notes: number;
  card: number;
  chip: number;
  cardOverflow: number;
  chipOverflow: number;
}

let server: ViteDevServer | undefined;
let browser: Browser | undefined;
let origin = "";
let grids: Array<ColumnMeasure & { width: number; copy: string }> = [];
let headers: Array<HeaderMeasure & { mode: string; width: number }> = [];
let urls: UrlMeasure[] = [];
let tags: TagMeasure[] = [];

beforeAll(async () => {
  if (!chromeExecutablePath) return;

  server = await createServer({
    configFile: false,
    root: process.cwd(),
    logLevel: "error",
    server: { host: "127.0.0.1", port: 0, strictPort: false },
    plugins: [tailwindcss()],
    resolve: {
      alias: {
        "@": path.resolve(process.cwd(), "src"),
      },
    },
  });
  await server.listen();
  const address = server.httpServer?.address();
  if (!address || typeof address === "string") {
    throw new Error("Vite did not bind a TCP port for the layout test");
  }
  origin = `http://127.0.0.1:${address.port}`;

  browser = await chromium.launch({
    executablePath: chromeExecutablePath,
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });

  const page = await browser.newPage({
    viewport: { width: 1700, height: 800 },
  });
  await page.setContent(
    `<!doctype html><html><head><link rel="stylesheet" href="${origin}/src/index.css"></head><body style="margin:0">${layoutMarkup()}</body></html>`,
    { waitUntil: "load" },
  );
  await page.waitForFunction(() => {
    const grid = document.querySelector("[data-kind='grid'] .grid");
    return !!grid && getComputedStyle(grid).display === "grid";
  });
  const measured = await page.evaluate(() => {
    const gridRows = [...document.querySelectorAll("[data-kind='grid']")].map(
      (frame) => {
        const text = frame.querySelector("[data-text]");
        const notes = frame.querySelector("[data-notes]");
        if (!(frame instanceof HTMLElement) || !text || !notes) {
          throw new Error("missing grid");
        }
        return {
          width: Number(frame.dataset.width),
          copy: frame.dataset.copy ?? "",
          text: Math.round(text.getBoundingClientRect().width),
          notes: Math.round(notes.getBoundingClientRect().width),
          overflow: Math.round(frame.scrollWidth - frame.clientWidth),
        };
      },
    );
    const headerRows = [
      ...document.querySelectorAll("[data-kind='header']"),
    ].map((frame) => {
      if (!(frame instanceof HTMLElement)) throw new Error("missing header");
      const grid = frame.querySelector(".grid");
      const columns = grid ? [...grid.children] : [];
      const text = columns[0];
      const notes = columns[1];
      if (!text || !notes) throw new Error("missing header columns");
      const notesBox = notes.getBoundingClientRect();
      const controls = [...frame.querySelectorAll("button, [role='switch']")]
        .filter((element) => element.getClientRects().length > 0)
        .map((element) => {
          const box = element.getBoundingClientRect();
          const name =
            element.getAttribute("aria-label") ??
            element.textContent?.replace(/\s+/g, " ").trim() ??
            "";
          const center = box.left + box.width / 2;
          return {
            name,
            column: center >= notesBox.left - 1 ? "notes" : "text",
            left: box.left,
            right: box.right,
            top: box.top,
            bottom: box.bottom,
          };
        });
      return {
        mode: frame.dataset.mode ?? "",
        width: Number(frame.dataset.width),
        text: Math.round(text.getBoundingClientRect().width),
        notes: Math.round(notes.getBoundingClientRect().width),
        overflow: Math.round(frame.scrollWidth - frame.clientWidth),
        frameRight: frame.getBoundingClientRect().right,
        controls,
      };
    });
    const urlRows = [...document.querySelectorAll("[data-kind='url']")].map(
      (frame) => {
        if (!(frame instanceof HTMLElement)) throw new Error("missing url");
        const notes = frame.querySelector("[data-notes]");
        const card = frame.querySelector("[data-card]");
        const body = card?.querySelector(".wrap-break-word");
        if (!notes || !card || !body) throw new Error("missing url notes");
        return {
          width: Number(frame.dataset.width),
          overflow: Math.round(frame.scrollWidth - frame.clientWidth),
          notes: Math.round(notes.getBoundingClientRect().width),
          card: Math.round(card.getBoundingClientRect().width),
          body: Math.round(body.getBoundingClientRect().width),
          bodyOverflow: Math.round(body.scrollWidth - body.clientWidth),
        };
      },
    );
    const tagRows = [...document.querySelectorAll("[data-kind='tag']")].map(
      (frame) => {
        if (!(frame instanceof HTMLElement)) throw new Error("missing tag");
        const notes = frame.querySelector("[data-notes]");
        const card = frame.querySelector("[data-card]");
        const chip = card?.querySelector("[data-slot='badge']");
        if (!notes || !card || !chip) throw new Error("missing tag notes");
        return {
          width: Number(frame.dataset.width),
          mode: frame.dataset.mode ?? "",
          overflow: Math.round(frame.scrollWidth - frame.clientWidth),
          notes: Math.round(notes.getBoundingClientRect().width),
          card: Math.round(card.getBoundingClientRect().width),
          chip: Math.round(chip.getBoundingClientRect().width),
          cardOverflow: Math.round(card.scrollWidth - card.clientWidth),
          chipOverflow: Math.round(chip.scrollWidth - chip.clientWidth),
        };
      },
    );
    return { gridRows, headerRows, urlRows, tagRows };
  });
  grids = measured.gridRows;
  headers = measured.headerRows.map((row) => ({
    ...row,
    controls: row.controls.map((control) => ({
      ...control,
      column:
        control.column === "notes" ? ("notes" as const) : ("text" as const),
    })),
  }));
  urls = measured.urlRows;
  tags = measured.tagRows;
  await page.close();
}, 60_000);

afterAll(async () => {
  await browser?.close();
  await server?.close();
}, 20_000);

function overlaps(a: ControlBox, b: ControlBox): boolean {
  return (
    a.right > b.left + 1 &&
    a.left < b.right - 1 &&
    a.bottom > b.top + 1 &&
    a.top < b.bottom - 1
  );
}

describe("passage column layout", () => {
  it("keeps wide notes and shrinks them before the passage track gets tight", (ctx) => {
    if (!chromeExecutablePath) ctx.skip(CHROME_SKIP_NOTE);

    for (const width of VIEWPORTS) {
      const long = grids.find(
        (row) => row.width === width && row.copy === "long",
      );
      const short = grids.find(
        (row) => row.width === width && row.copy === "short",
      );
      if (!long || !short) throw new Error(`missing grid row ${width}`);
      expect(
        long.overflow,
        JSON.stringify({ width, long }),
      ).toBeLessThanOrEqual(1);
      expect(Math.abs(long.text - short.text), `${width}`).toBeLessThanOrEqual(
        1,
      );
      expect(long.text, JSON.stringify({ width, long })).toBeGreaterThanOrEqual(
        360,
      );
      expect(
        long.notes,
        JSON.stringify({ width, long }),
      ).toBeGreaterThanOrEqual(270);
      expect(long.notes, JSON.stringify({ width, long })).toBeLessThanOrEqual(
        450,
      );
    }

    // Wide screens keep the 360–440px notes band. Notes only give width back
    // once the passage track would fall below 24rem.
    const at = (width: number) => {
      const row = grids.find(
        (candidate) => candidate.width === width && candidate.copy === "long",
      );
      if (!row) throw new Error(`missing grid row ${width}`);
      return row;
    };

    for (const width of [1600, 1440, 1280, 1100] as const) {
      const row = at(width);
      expect(row.notes, JSON.stringify(row)).toBeGreaterThanOrEqual(400);
      expect(row.notes, JSON.stringify(row)).toBeLessThanOrEqual(450);
    }
    expect(at(1600).text, JSON.stringify(at(1600))).toBeGreaterThanOrEqual(750);
    expect(at(1280).text, JSON.stringify(at(1280))).toBeGreaterThanOrEqual(700);
    expect(at(1100).text, JSON.stringify(at(1100))).toBeGreaterThanOrEqual(520);

    expect(at(1024).notes, JSON.stringify(at(1024))).toBeGreaterThanOrEqual(
      400,
    );
    expect(at(1024).text, JSON.stringify(at(1024))).toBeGreaterThanOrEqual(460);

    for (const width of [900, 861] as const) {
      const row = at(width);
      expect(row.notes, JSON.stringify(row)).toBeLessThan(at(1280).notes);
      expect(row.text, JSON.stringify(row)).toBeGreaterThanOrEqual(370);
    }
    expect(at(768).text, JSON.stringify(at(768))).toBeGreaterThanOrEqual(370);
    expect(at(768).notes, JSON.stringify(at(768))).toBeLessThanOrEqual(300);
    expect(at(768).notes, JSON.stringify(at(768))).toBeLessThan(at(861).notes);
  });

  it("keeps header controls inside the frame and apart with Expand, Focus, or neither", (ctx) => {
    if (!chromeExecutablePath) ctx.skip(CHROME_SKIP_NOTE);

    for (const mode of HEADER_MODES) {
      for (const width of VIEWPORTS) {
        const header = headers.find(
          (row) => row.mode === mode && row.width === width,
        );
        if (!header) throw new Error(`missing header ${mode} ${width}`);
        expect(
          header.overflow,
          JSON.stringify({ mode, width, header }),
        ).toBeLessThanOrEqual(1);
        expect(
          header.text,
          JSON.stringify({ mode, width, header }),
        ).toBeGreaterThan(200);
        expect(
          header.notes,
          JSON.stringify({ mode, width, header }),
        ).toBeGreaterThan(200);

        for (const control of header.controls) {
          expect(
            control.right,
            JSON.stringify({
              mode,
              width,
              control,
              frameRight: header.frameRight,
            }),
          ).toBeLessThanOrEqual(header.frameRight + 1);
          expect(
            control.left,
            JSON.stringify({ mode, width, control }),
          ).toBeGreaterThanOrEqual(-1);
        }

        const passageControls = header.controls.filter(
          (control) => control.column === "text",
        );
        const notesControls = header.controls.filter(
          (control) => control.column === "notes",
        );
        for (const passage of passageControls) {
          for (const notes of notesControls) {
            expect(
              overlaps(passage, notes),
              JSON.stringify({ mode, width, passage, notes }),
            ).toBe(false);
          }
        }
        // Expand and Focus share the notes header.
        for (const [index, a] of notesControls.entries()) {
          for (const b of notesControls.slice(index + 1)) {
            expect(overlaps(a, b), JSON.stringify({ mode, width, a, b })).toBe(
              false,
            );
          }
        }
      }
    }
  });

  it("keeps the notes header controls in place as Expand or Focus turns on", (ctx) => {
    if (!chromeExecutablePath) ctx.skip(CHROME_SKIP_NOTE);

    const notesControlsAt = (mode: HeaderMode, width: number) => {
      const header = headers.find(
        (row) => row.mode === mode && row.width === width,
      );
      if (!header) throw new Error(`missing header ${mode} ${width}`);
      const frameTop = Math.min(...header.controls.map((c) => c.top));
      return header.controls
        .filter((control) => control.column === "notes")
        .map((control) => ({
          left: Math.round(control.left),
          right: Math.round(control.right),
          top: Math.round(control.top - frameTop),
        }));
    };

    for (const width of VIEWPORTS) {
      const base = notesControlsAt("default", width);
      expect(base.length, `notes controls at ${width}`).toBeGreaterThan(0);
      for (const mode of ["expanded", "focus"] as const) {
        expect(
          notesControlsAt(mode, width),
          JSON.stringify({ mode, width }),
        ).toEqual(base);
      }
    }
  });

  it("wraps a long unbroken URL inside an expanded note card", (ctx) => {
    if (!chromeExecutablePath) ctx.skip(CHROME_SKIP_NOTE);

    for (const width of URL_VIEWPORTS) {
      const row = urls.find((candidate) => candidate.width === width);
      if (!row) throw new Error(`missing url row ${width}`);
      expect(row.overflow, JSON.stringify(row)).toBeLessThanOrEqual(1);
      expect(row.bodyOverflow, JSON.stringify(row)).toBeLessThanOrEqual(1);
      expect(row.body, JSON.stringify(row)).toBeLessThanOrEqual(row.card + 1);
      expect(row.card, JSON.stringify(row)).toBeLessThanOrEqual(row.notes + 1);
    }
  });

  it("keeps a long unbroken tag inside collapsed and expanded note cards", (ctx) => {
    if (!chromeExecutablePath) ctx.skip(CHROME_SKIP_NOTE);

    for (const mode of CARD_MODES) {
      for (const width of URL_VIEWPORTS) {
        const row = tags.find(
          (candidate) => candidate.mode === mode && candidate.width === width,
        );
        if (!row) throw new Error(`missing tag row ${mode} ${width}`);
        expect(row.overflow, JSON.stringify(row)).toBeLessThanOrEqual(1);
        expect(row.cardOverflow, JSON.stringify(row)).toBeLessThanOrEqual(1);
        expect(row.chip, JSON.stringify(row)).toBeLessThanOrEqual(row.card + 1);
        expect(row.card, JSON.stringify(row)).toBeLessThanOrEqual(
          row.notes + 1,
        );
      }
    }
  });
});
