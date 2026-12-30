import { useLayoutEffect, useRef, useState } from "react";
import { formatBookChapter } from "@/lib/bible-books";
import { getChapterVerseCount } from "@/lib/bible-verse-counts";
import { HIGHLIGHT_ORDER, highlightHex } from "@/lib/year-in-review/highlights";
import { verseLabel } from "@/lib/year-in-review/links";
import { waffleLayout } from "@/lib/year-in-review/notes";
import { MONTHS_LONG, MONTHS_SHORT } from "@/lib/year-in-review/year-range";
import { VerseLoadBody } from "./card-load";
import {
  dateLabel,
  fmt,
  plural,
  stop,
  useEntered,
  useSize,
  useStage,
  type CardProps,
} from "./stage-api";
import { CountUp, Two } from "./stage";

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Act 2: words written, as a waffle beside books of similar length. */
export function WordsCard({ model }: CardProps) {
  const { total, columns, below, next } = model.words;
  const { tip, hideTip, reducedMotion } = useStage();
  const [ref, { w: W, h: H }] = useSize<HTMLDivElement>();
  const n = columns.length;
  const gapX = Math.max(18, W * 0.04);
  const cw = (W - gapX * (n - 1)) / n;
  const maxCells = Math.max(...columns.map((c) => Math.ceil(c.words / 100)));
  const g = 2;
  const { perRow, cell } = waffleLayout(maxCells, cw, H - 52, g);
  return (
    <Two
      txt={
        <>
          <h2>
            <CountUp value={total} /> words in{" "}
            {plural(model.totals.notes, "note")}
          </h2>
          <p className="sub">
            {next
              ? `${below ? `That’s more than all of ${below.name}. ` : ""}Another ${fmt(next.words - total)} and you’d pass ${next.name}.`
              : "That’s more words than any single book of the Bible."}
          </p>
        </>
      }
      vis={
        <div className="fig" ref={ref}>
          {W > 0 && H > 0 ? (
            <svg
              role="img"
              aria-label="Your words compared with books of similar length"
              onMouseLeave={hideTip}
            >
              {columns.map((col, ci) => {
                const cx = ci * (cw + gapX);
                const x0 = cx + (cw - (cell * perRow + g * (perRow - 1))) / 2;
                const cells = Math.ceil(col.words / 100);
                const base = H - 46;
                const squares = [];
                for (let k = 0; k < cells; k++) {
                  const r = Math.floor(k / perRow);
                  const cc = k % perRow;
                  squares.push(
                    <rect
                      key={k}
                      x={(x0 + cc * (cell + g)).toFixed(1)}
                      y={(base - (r + 1) * (cell + g)).toFixed(1)}
                      width={cell.toFixed(1)}
                      height={cell.toFixed(1)}
                      rx={1}
                      fill={col.you ? "var(--a)" : "var(--a2)"}
                      opacity={reducedMotion ? 1 : 0}
                    >
                      {reducedMotion ? null : (
                        <animate
                          attributeName="opacity"
                          to="1"
                          begin={`${(r * 0.025 + ci * 0.08).toFixed(2)}s`}
                          dur=".2s"
                          fill="freeze"
                        />
                      )}
                    </rect>,
                  );
                }
                return (
                  <g key={col.name}>
                    {squares}
                    <rect
                      x={cx}
                      y={0}
                      width={cw}
                      height={H}
                      fill="transparent"
                      onMouseMove={(e) =>
                        tip(
                          e,
                          <>
                            <b>{col.name}</b>
                            <br />
                            {col.you
                              ? `${fmt(col.words)} words in your notes`
                              : `About ${fmt(col.words)} words`}
                          </>,
                        )
                      }
                    />
                    <text
                      x={cx + cw / 2}
                      y={H - 24}
                      textAnchor="middle"
                      fill="var(--i)"
                      fontWeight={col.you ? 600 : 500}
                    >
                      {col.name}
                    </text>
                    <text
                      x={cx + cw / 2}
                      y={H - 6}
                      textAnchor="middle"
                      fill="var(--m)"
                    >
                      {col.you
                        ? fmt(col.words)
                        : `≈ ${fmt(Math.round(col.words / 100) * 100)}`}
                    </text>
                  </g>
                );
              })}
            </svg>
          ) : null}
        </div>
      }
    />
  );
}

/** Act 2: the real chapter with the highlights in place. */
export function PageCard({ model }: CardProps) {
  const page = model.page;
  const { tip, hideTip, reducedMotion } = useStage();
  const entered = useEntered();
  const sheetRef = useRef<HTMLDivElement>(null);
  const lines = page?.lines ?? [];
  const marked = lines
    .filter((l) => l.segments.some((s) => s.highlightId))
    .map((l) => l.verse);
  const chapterVerses = page
    ? (getChapterVerseCount(page.book, page.chapter) ?? page.lastVerse)
    : 1;
  const first = marked[0] ?? page?.firstVerse ?? 1;
  const last = marked[marked.length - 1] ?? page?.lastVerse ?? 1;
  const lo = Math.max(1, first - 2);
  const hi = Math.min(chapterVerses, last + 2);
  const placeholderLines = hi - lo + 1;
  // Shrink the type until the whole chapter fits. Below 12px, show only the
  // marked stretch (two verses either side). Done on the DOM, not in state,
  // so it settles in one pass on every resize.
  useLayoutEffect(() => {
    const el = sheetRef.current;
    if (!el) return;
    const fits = () => {
      if (!el.querySelector("[data-v]")) {
        const visEl = el.closest(".vis");
        // Live (no sample switcher) vis is leftover column space. Leave
        // one line so the sizer uses the same 19→ shrink as loaded text.
        if (
          !el.closest(".has-switcher") &&
          visEl instanceof HTMLElement &&
          visEl.clientHeight > 0
        ) {
          const lh = parseFloat(getComputedStyle(el).lineHeight) || 0;
          return el.scrollHeight <= visEl.clientHeight - lh + 1;
        }
      }
      return el.scrollHeight <= el.clientHeight + 1;
    };
    const windowed = (on: boolean) => {
      el.querySelectorAll<HTMLElement>("[data-v]").forEach((s) => {
        const v = Number(s.dataset.v);
        s.hidden = on && (v < lo || v > hi);
      });
      el.querySelectorAll<HTMLElement>("[data-ell]").forEach((s) => {
        s.hidden =
          !on || (s.dataset.ell === "lo" ? lo <= 1 : hi >= lines.length);
      });
    };
    const fit = () => {
      windowed(false);
      for (let f = 19; f >= 12; f--) {
        el.style.fontSize = `${f}px`;
        if (fits()) return;
      }
      // Placeholder sizer, not chapter text: keep 19px / 1.65. The
      // windowed 11px pass is for verses.
      if (!el.querySelector("[data-v]")) {
        el.style.fontSize = "19px";
        return;
      }
      windowed(true);
      for (let f = 19; f >= 11; f--) {
        el.style.fontSize = `${f}px`;
        if (fits()) return;
      }
    };
    fit();
    const parent = el.parentElement;
    if (!parent) return;
    const ro = new ResizeObserver(fit);
    ro.observe(parent);
    return () => ro.disconnect();
  }, [lo, hi, lines.length]);
  if (!page) return null;
  const title = formatBookChapter(page.book, page.chapter);
  let ink = 0;
  return (
    <Two
      txt={
        <>
          <h2>You highlighted {title} more than any other chapter</h2>
          <p className="sub">
            {plural(page.count, "highlight")} across{" "}
            {plural(page.verses, "verse")}.
          </p>
        </>
      }
      vis={
        <div className="page">
          <div
            ref={sheetRef}
            className={`sheet${entered && !reducedMotion && page.lines ? " anim" : ""}`}
            style={{
              lineHeight: 1.65,
              ["--page-lines" as string]: String(placeholderLines),
            }}
            onMouseLeave={hideTip}
          >
            <h3>{title}</h3>
            <VerseLoadBody
              book={page.book}
              chapter={page.chapter}
              ready={page.lines !== null}
              failedLabel="Couldn't load this chapter."
              placeholderLines={placeholderLines}
            >
              <p>
                <span data-ell="lo" hidden>
                  …{" "}
                </span>
                {lines.map((l) => (
                  <span key={l.verse} data-v={l.verse}>
                    <sup>{l.verse}</sup>
                    {l.segments.map((s, i) =>
                      s.highlightId ? (
                        <mark
                          key={i}
                          style={{
                            background: `linear-gradient(${highlightHex(s.color ?? "yellow")},${highlightHex(s.color ?? "yellow")}) no-repeat`,
                            backgroundSize: "100% 100%",
                            animationDelay: `${0.25 + ink++ * 0.12}s`,
                          }}
                          onMouseMove={(e) =>
                            tip(
                              e,
                              <>
                                <b>{verseLabel({ ...page, verse: l.verse })}</b>
                                <br />
                                {cap(s.color ?? "yellow")} ·{" "}
                                {s.day !== undefined
                                  ? `Highlighted ${dateLabel(model, s.day)}`
                                  : "Highlighted"}
                              </>,
                            )
                          }
                        >
                          {s.text}
                        </mark>
                      ) : (
                        <span key={i}>{s.text}</span>
                      ),
                    )}{" "}
                  </span>
                ))}
                <span data-ell="hi" hidden>
                  …
                </span>
              </p>
            </VerseLoadBody>
          </div>
        </div>
      }
    />
  );
}

/** Act 2: highlights as tiles, month by month, in the order they were made. */
export function ColorCard({ model }: CardProps) {
  const { tip, hideTip, reducedMotion } = useStage();
  const entered = useEntered();
  const [only, setOnly] = useState<string | null>(null);
  const [ref, { w: W, h: H }] = useSize<HTMLDivElement>();
  const months = model.colors;
  const counts = new Map<string, number>();
  for (const m of months)
    for (const t of m) counts.set(t.color, (counts.get(t.color) ?? 0) + 1);
  const used = [
    ...HIGHLIGHT_ORDER.filter((c) => counts.has(c)),
    ...[...counts.keys()].filter((c) => !HIGHLIGHT_ORDER.includes(c)),
  ];
  const top = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
  const busiest = months.reduce(
    (bi, m, i) => (m.length > (months[bi]?.length ?? 0) ? i : bi),
    0,
  );
  const gap = W < 700 ? 4 : 8;
  const colW = (W - gap * 11) / 12;
  const maxTiles = Math.max(1, ...months.map((m) => m.length));
  // Tiles per row (1–8) that give the biggest tile with the fullest month
  // still fitting the height, capped so a light year doesn't get slabs.
  const { perRow, cell } = waffleLayout(maxTiles, colW, H - 26, 3, 1, 8);
  const size = Math.max(4, Math.min(cell, 40));
  let k = 0;
  return (
    <Two
      txt={
        <>
          <h2>Your highlights, month by month</h2>
          <p className="sub">
            {top ? `You reached for ${top[0]} most (${top[1]} times). ` : ""}
            {MONTHS_LONG[busiest]} was your busiest month.
          </p>
          <div className="legend">
            {used.map((c) => (
              <button
                key={c}
                type="button"
                aria-pressed={only === c}
                onClick={(e) => {
                  stop(e);
                  setOnly((o) => (o === c ? null : c));
                }}
              >
                <i style={{ background: highlightHex(c) }} />
                {cap(c)} · {counts.get(c)}
              </button>
            ))}
          </div>
        </>
      }
      vis={
        <div
          ref={ref}
          className={`months${entered && !reducedMotion ? " anim" : ""}`}
          onMouseLeave={hideTip}
        >
          {months.map((tiles, mi) => (
            <div className="month" key={mi}>
              <div
                className="stack"
                style={{ width: perRow * (size + 3) - 2, alignSelf: "center" }}
              >
                {tiles.map((t) => {
                  const delay = k++ * 18;
                  return (
                    <i
                      key={t.id}
                      className={only && t.color !== only ? "dim" : undefined}
                      style={{
                        width: size,
                        height: size,
                        background: highlightHex(t.color),
                        animationDelay: `${delay}ms`,
                      }}
                      onMouseMove={(e) =>
                        tip(
                          e,
                          <>
                            <b>{verseLabel(t)}</b> · {dateLabel(model, t.day)}
                          </>,
                        )
                      }
                    />
                  );
                })}
              </div>
              <span>{MONTHS_SHORT[mi]}</span>
            </div>
          ))}
        </div>
      }
    />
  );
}
