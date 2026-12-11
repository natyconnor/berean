import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { displayBookName } from "@/lib/bible-books";
import {
  HIGHLIGHT_ORDER,
  highlightHex,
  type Phrase,
} from "@/lib/year-in-review/highlights";
import { waffleLayout } from "@/lib/year-in-review/notes";
import { MONTHS_LONG } from "@/lib/year-in-review/year-range";
import {
  MONTHS,
  dateLabel,
  fmt,
  plural,
  stop,
  useEntered,
  useSize,
  useStage,
  type CardProps,
} from "./stage-api";
import { CountUp, Foot, Two } from "./stage";

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

const phraseRef = (p: { book: string; chapter: number; verse: number }) =>
  `${displayBookName(p.book)} ${p.chapter}:${p.verse}`;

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
            {below ? `That’s longer than the book of ${below.name}. ` : ""}
            {next
              ? `${next.name} is next, just ${fmt(next.words - total)} words away.`
              : "Longer than any book of the Bible."}
          </p>
          <p className="sub">
            Each square is 100 words. Romans is there for scale.
          </p>
          <Foot />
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

/**
 * Act 2: every highlight read as one page, scrolling in an endless loop.
 * The list is rendered twice and scrollTop wraps at the seam, so it never
 * stops or jumps back. Hover pauses it; the wheel still scrolls by hand.
 */
export function PoemCard({ model }: CardProps) {
  const { tip, hideTip, reducedMotion } = useStage();
  const [grouped, setGrouped] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  const copyRef = useRef<HTMLSpanElement>(null);
  const hover = useRef(false);
  const list: Phrase[] = grouped
    ? HIGHLIGHT_ORDER.flatMap((c) =>
        model.phrases.filter((p) => p.color === c),
      ).concat(model.phrases.filter((p) => !HIGHLIGHT_ORDER.includes(p.color)))
    : model.phrases;

  useEffect(() => {
    const box = boxRef.current;
    const copy = copyRef.current;
    if (!box || !copy) return;
    box.scrollTop = 0;
    // Height of one copy, including the separator after it.
    const period = () => copy.offsetHeight;
    const wrap = () => {
      const p = period();
      if (p <= 0) return;
      if (box.scrollTop >= p) box.scrollTop -= p;
      else if (box.scrollTop <= 0) box.scrollTop += p;
    };
    const onScroll = () => {
      if (period() > box.clientHeight) wrap();
    };
    box.addEventListener("scroll", onScroll, { passive: true });
    if (reducedMotion) return () => box.removeEventListener("scroll", onScroll);
    let raf = 0;
    let prev = performance.now();
    let pause = 1.5;
    let carry = 0;
    const frame = (now: number) => {
      const dt = Math.min(0.1, (now - prev) / 1000);
      prev = now;
      if (!hover.current && period() > box.clientHeight) {
        if (pause > 0) pause -= dt;
        else {
          // scrollTop rounds to whole pixels; carry the remainder.
          carry += dt * 22;
          const step = Math.floor(carry);
          if (step > 0) {
            carry -= step;
            box.scrollTop += step;
            wrap();
          }
        }
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      box.removeEventListener("scroll", onScroll);
    };
  }, [grouped, reducedMotion]);

  const copy = (key: string, ref?: React.Ref<HTMLSpanElement>) => (
    <span ref={ref} key={key} aria-hidden={key === "b" ? true : undefined}>
      {list.map((p) => (
        <span key={p.id}>
          <mark
            style={{ background: highlightHex(p.color) }}
            onMouseMove={(e) =>
              tip(
                e,
                <>
                  <b>{phraseRef(p)}</b>
                  <br />
                  Highlighted {dateLabel(model, p.createdAt)}
                </>,
              )
            }
          >
            {p.text}
          </mark>{" "}
        </span>
      ))}
      <span className="sep" />
    </span>
  );

  return (
    <Two
      txt={
        <>
          <h2>Everything you highlighted, in Bible order</h2>
          <p className="sub">
            {plural(model.totals.highlights, "highlight")}, read as one page.
            Hover a phrase to see where it’s from.
          </p>
          <div className="acts">
            <button
              type="button"
              className="btn"
              aria-pressed={grouped}
              onClick={(e) => {
                stop(e);
                setGrouped((g) => !g);
              }}
            >
              {grouped ? "Bible order" : "Group by color"}
            </button>
          </div>
          <Foot>Scrolling pauses while you hover.</Foot>
        </>
      }
      vis={
        <div
          className="poembox"
          ref={boxRef}
          onMouseEnter={() => {
            hover.current = true;
          }}
          onMouseLeave={() => {
            hover.current = false;
            hideTip();
          }}
        >
          <p className="poem">
            {copy("a", copyRef)}
            {copy("b")}
          </p>
        </div>
      }
    />
  );
}

/** Act 2: the real chapter with the highlights in place. */
export function PageCard({ model }: CardProps) {
  const page = model.page;
  const { tip, hideTip } = useStage();
  const entered = useEntered();
  const { reducedMotion } = useStage();
  const sheetRef = useRef<HTMLDivElement>(null);
  const lines = page?.lines ?? [];
  const marked = lines
    .filter((l) => l.segments.some((s) => s.highlightId))
    .map((l) => l.verse);
  const lo = Math.max(1, (marked[0] ?? 1) - 2);
  const hi = (marked[marked.length - 1] ?? 1) + 2;
  // Shrink the type until the whole chapter fits. Below 12px, show only the
  // marked stretch (two verses either side). Done on the DOM, not in state,
  // so it settles in one pass on every resize.
  useLayoutEffect(() => {
    const el = sheetRef.current;
    if (!el) return;
    const fits = () => el.scrollHeight <= el.clientHeight + 1;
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
  if (!page?.lines) return null;
  const title = `${displayBookName(page.book)} ${page.chapter}`;
  let ink = 0;
  return (
    <Two
      txt={
        <>
          <h2>The page you marked most</h2>
          <p className="sub">
            <b style={{ color: "var(--i)" }}>{title}</b>:{" "}
            {plural(page.count, "highlight")} across{" "}
            {plural(page.verses, "verse")}.
          </p>
          <p className="sub">
            The words you didn’t mark are lighter, so yours stand out. Hover a
            mark to see when you made it.
          </p>
          <Foot />
        </>
      }
      vis={
        <div className="page">
          <div
            ref={sheetRef}
            className={`sheet${entered && !reducedMotion ? " anim" : ""}`}
            style={{ lineHeight: 1.65 }}
            onMouseLeave={hideTip}
          >
            <h3>{title}</h3>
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
                              <b>
                                {title}:{l.verse}
                              </b>
                              <br />
                              {cap(s.color ?? "yellow")} ·{" "}
                              {s.createdAt
                                ? `Highlighted ${dateLabel(model, s.createdAt)}`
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
  const byId = new Map(model.phrases.map((p) => [p.id, p]));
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
  let perRow = 1;
  let cell = 0;
  for (let k2 = 1; k2 <= 8; k2++) {
    const rows = Math.ceil(maxTiles / k2);
    const z = Math.min((colW - (k2 - 1) * 3) / k2, (H - 26) / rows - 3);
    if (z > cell) {
      cell = z;
      perRow = k2;
    }
  }
  const size = Math.max(4, Math.min(cell, 40));
  let k = 0;
  return (
    <Two
      txt={
        <>
          <h2>Your year in color</h2>
          <p className="sub">
            {plural(model.totals.highlights, "highlight")}, month by month, in
            the order you made them.
            {top
              ? ` ${cap(top[0])} was your color: ${top[1]} of ${model.totals.highlights}.`
              : ""}{" "}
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
          <Foot>
            Click a color to see only it. Hover a tile for the phrase.
          </Foot>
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
                  const p = byId.get(t.id);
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
                            <b>{phraseRef(t)}</b> ·{" "}
                            {dateLabel(model, t.createdAt)}
                            {p ? (
                              <>
                                <br />“
                                {p.text.length > 120
                                  ? `${p.text.slice(0, 118)}…`
                                  : p.text}
                                ”
                              </>
                            ) : null}
                          </>,
                        )
                      }
                    />
                  );
                })}
              </div>
              <span>{MONTHS[mi]}</span>
            </div>
          ))}
        </div>
      }
    />
  );
}
