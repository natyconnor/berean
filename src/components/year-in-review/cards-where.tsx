import { useState } from "react";
import { displayBookName } from "@/lib/bible-books";
import { BOOK_STATS, NT_START } from "@/lib/year-in-review/books";
import {
  homeIsSpread,
  spineHeightShare,
  type TestamentTotal,
} from "@/lib/year-in-review/notes";
import { monthStarts } from "@/lib/year-in-review/year-range";
import {
  MONTHS,
  dateLabel,
  fmt,
  plural,
  useEntered,
  useSize,
  useStage,
  type CardProps,
} from "./stage-api";
import { CountUp, Foot, Solo, Two } from "./stage";

/** Act 0: the year, and counts for only what was used. */
export function OpeningCard({ model }: CardProps) {
  const t = model.totals;
  const stats: [number, string][] = [];
  if (t.notes)
    stats.push([t.notes, t.notes === 1 ? "note written" : "notes written"]);
  if (t.memorized)
    stats.push([
      t.memorized,
      t.memorized === 1 ? "verse memorized" : "verses memorized",
    ]);
  if (t.highlights)
    stats.push([t.highlights, t.highlights === 1 ? "highlight" : "highlights"]);
  if (t.links)
    stats.push([t.links, t.links === 1 ? "verse link" : "verse links"]);
  return (
    <Solo>
      <div className="yr" style={{ textAlign: "center" }}>
        {model.clock.year}
      </div>
      <h2 style={{ fontSize: "clamp(34px,4.4cqw,56px)", textAlign: "center" }}>
        Your year in the Word
      </h2>
      <div
        className="stats"
        style={{ justifyContent: "center", textAlign: "center" }}
      >
        {stats.map(([n, label]) => (
          <div key={label}>
            <b>
              <CountUp value={n} />
            </b>
            <span>{label}</span>
          </div>
        ))}
      </div>
      <p className="sub" style={{ marginTop: 18, textAlign: "center" }}>
        Click or press → to start.
      </p>
    </Solo>
  );
}

const LABEL_BAND = 58;
/** Space under each shelf's baseline for its testament label. */
const SHELF_FOOT = 26;
const CHAR_W = 7.1;

type Label = { x: number; top: number; text: string; count: string; w: number };

/** Lay out the top-book labels in up to three lanes so none overlap or clip. */
function placeLabels(labels: Label[], W: number) {
  const lanes: [number, number][][] = [[], [], []];
  return labels
    .sort((a, b) => a.x - b.x)
    .map((l) => {
      const w = l.w;
      let x0 = l.x - w / 2;
      x0 = Math.max(0, Math.min(W - w, x0));
      const x1 = x0 + w;
      let lane = lanes.findIndex((spans) =>
        spans.every(([a, b]) => x1 + 10 < a || x0 > b + 10),
      );
      if (lane < 0) lane = 2;
      lanes[lane]?.push([x0, x1]);
      return { ...l, x0, lane };
    });
}

/** Act 1: the books of the Bible as a shelf; height is notes written there. */
export function ShelfCard({ model }: CardProps) {
  const { shelf } = model;
  const { tip, hideTip, reducedMotion } = useStage();
  const entered = useEntered();
  const [ref, { w: W, h: H }] = useSize<HTMLDivElement>();
  const [hover, setHover] = useState(-1);
  const unit = shelf.unit;
  const isNotes = unit === "notes";
  const rows: [number, number, string, TestamentTotal][] = [
    [0, NT_START, "Old Testament", shelf.testaments.ot],
    [NT_START, 66, "New Testament", shelf.testaments.nt],
  ];
  const topBook = shelf.top[0];
  const topCount = topBook ? (shelf.counts.get(topBook) ?? 0) : 0;
  const rh = H / 2;
  // Short stages stack the totals under the heading instead.
  const pinTotals = H >= 520;
  const spines: React.ReactNode[] = [];
  const decor: React.ReactNode[] = [];
  const labels: React.ReactNode[] = [];
  let k = 0;
  if (W > 0 && H > 0) {
    rows.forEach(([b0, b1, name], ri) => {
      const rowTop = ri * rh;
      const base = rowTop + rh - SHELF_FOOT;
      const sh = rh - SHELF_FOOT - LABEL_BAND;
      const ws = BOOK_STATS.slice(b0, b1).map((b) => Math.sqrt(b.verses));
      const gap = 2;
      const sc = (W - gap * (ws.length - 1)) / ws.reduce((a, b) => a + b, 0);
      let x = 0;
      const rowLabels: Label[] = [];
      for (let i = b0; i < b1; i++) {
        const book = BOOK_STATS[i];
        if (!book) continue;
        const w = (ws[i - b0] ?? 1) * sc;
        const n = shelf.counts.get(book.name) ?? 0;
        const share = spineHeightShare(n, shelf.max);
        const ht = sh * share;
        const depth = n ? Math.sqrt(n / shelf.max) : 0;
        const fill = n
          ? `color-mix(in srgb, var(--a) ${Math.round(35 + 65 * depth)}%, #e9cf9c)`
          : "color-mix(in srgb, var(--i) 9%, transparent)";
        const delay = reducedMotion ? 0 : k * 10;
        spines.push(
          <g key={book.name}>
            <rect
              x={x}
              y={rowTop}
              width={w + gap}
              height={base - rowTop}
              fill="transparent"
              onMouseMove={(e) => {
                setHover(i);
                tip(
                  e,
                  <>
                    <b>{book.name}</b>
                    <br />
                    {n
                      ? plural(
                          n,
                          unit === "notes" ? "note" : "verse memorized",
                          unit === "notes" ? "notes" : "verses memorized",
                        )
                      : `No ${unit}`}
                  </>,
                );
              }}
            />
            <rect
              x={x.toFixed(1)}
              y={(base - ht).toFixed(1)}
              width={Math.max(1, w).toFixed(1)}
              height={ht.toFixed(1)}
              rx={1.5}
              fill={fill}
              stroke={hover === i ? "var(--i)" : "none"}
              strokeWidth={1.5}
              pointerEvents="none"
              style={{
                transformBox: "fill-box",
                transformOrigin: "bottom",
                transform: entered ? "scaleY(1)" : "scaleY(0.02)",
                transition: reducedMotion
                  ? undefined
                  : `transform .8s ${delay}ms cubic-bezier(.2,.8,.2,1)`,
              }}
            />
          </g>,
        );
        if (shelf.top.includes(book.name)) {
          const text = book.name;
          const count = `${fmt(n)} ${n === 1 ? unit.replace(/s$/, "") : unit}`;
          rowLabels.push({
            x: x + w / 2,
            top: base - ht,
            text,
            count,
            w: (text.length + count.length + 1) * CHAR_W,
          });
        }
        x += w + gap;
        k++;
      }
      decor.push(
        <g key={name} pointerEvents="none">
          <rect x={0} y={base} width={W} height={4} fill="var(--a2)" />
          <text x={0} y={base + 20} fill="var(--m)">
            {name}
          </text>
        </g>,
      );
      for (const l of placeLabels(rowLabels, W)) {
        const ty = rowTop + 14 + l.lane * 18;
        labels.push(
          <g
            key={l.text}
            pointerEvents="none"
            opacity={entered ? 1 : 0}
            style={{ transition: "opacity .6s .7s" }}
          >
            <line
              x1={l.x}
              x2={l.x}
              y1={ty + 5}
              y2={l.top - 3}
              stroke="var(--i)"
              strokeWidth={1}
            />
            <text x={l.x0} y={ty} fill="var(--i)" fontWeight={600}>
              {l.text}{" "}
              <tspan fontWeight={400} fill="var(--m)">
                {l.count}
              </tspan>
            </text>
          </g>,
        );
      }
    });
  }
  return (
    <Two
      txt={
        <>
          <h2>
            {isNotes ? "You wrote notes in" : "You memorized verses from"}{" "}
            {shelf.booksUsed} of the 66 books
          </h2>
          {topBook ? (
            <p className="sub">
              {topBook} had the most, with{" "}
              {plural(topCount, isNotes ? "note" : "verse")}.
            </p>
          ) : null}
          {/* Totals sit level with their shelf when there's room. Text and
              graphic columns share a top edge, so shelf y works here too. */}
          <div className={`tstat${pinTotals ? " pin" : ""}`}>
            {rows.map(([b0, b1, name, total], ri) => (
              <div
                key={name}
                style={
                  pinTotals ? { top: (ri + 1) * rh - SHELF_FOOT } : undefined
                }
              >
                <b>{fmt(total.count)}</b>
                <span>
                  {total.count === 1 ? unit.replace(/s$/, "") : unit} in the{" "}
                  {name}
                </span>
                <small>
                  {total.books} of {b1 - b0} books
                </small>
              </div>
            ))}
          </div>
          <Foot />
        </>
      }
      vis={
        <div className="fig" ref={ref}>
          <svg
            role="img"
            aria-label={`Bookshelf of the 66 books, ${shelf.booksUsed} with ${unit}`}
            onMouseLeave={() => {
              setHover(-1);
              hideTip();
            }}
          >
            {decor}
            {spines}
            {labels}
          </svg>
        </div>
      }
    />
  );
}

type RankRow = { key: string; label: string; count: number };

/**
 * Ranked bars. Chapter bars are split into one segment per note while
 * they're still wide enough to read; book bars are solid.
 */
function Ranking({
  title,
  rows,
  segmented,
}: {
  title: string;
  rows: RankRow[];
  segmented?: boolean;
}) {
  const { reducedMotion } = useStage();
  const max = Math.max(1, ...rows.map((r) => r.count));
  const split = segmented && max <= 60;
  return (
    <div className="rank">
      <h3>{title}</h3>
      <div className={`rows${reducedMotion ? "" : " anim"}`}>
        {rows.map((r, i) => (
          <div key={r.key} className={i === 0 ? "first" : undefined}>
            <span>{r.label}</span>
            <i
              className={split ? "seg" : undefined}
              style={
                {
                  width: `${((r.count / max) * 100).toFixed(1)}%`,
                  "--n": r.count,
                  animationDelay: `${0.2 + i * 0.1}s`,
                } as React.CSSProperties
              }
            />
            <b>{fmt(r.count)}</b>
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Act 1: the chapter with the most notes. When those notes are spread over
 * the year it's a timeline, with the top chapters and books underneath.
 * When they were written in a sitting or two, a timeline is one dot, so the
 * rankings fill the space instead.
 */
export function HomeCard({ model }: CardProps) {
  const home = model.home;
  const { tip, hideTip, reducedMotion } = useStage();
  const [ref, { w: W, h: H }] = useSize<HTMLDivElement>();
  if (!home) return null;
  const title = `${displayBookName(home.book)} ${home.chapter}`;
  const spread = homeIsSpread(home);
  const chapterRows = (n: number): RankRow[] =>
    home.topChapters.slice(0, n).map((c) => ({
      key: `${c.book}|${c.chapter}`,
      label: `${displayBookName(c.book)} ${c.chapter}`,
      count: c.count,
    }));
  const bookRows = (n: number): RankRow[] =>
    home.topBooks
      .slice(0, n)
      .map((b) => ({ key: b.book, label: b.book, count: b.count }));
  const firstDay = home.lanes[0]?.events[0]?.day ?? 0;
  const dayText = dateLabel(
    model,
    model.yearStart + firstDay * 86_400_000 + 43_200_000,
  );
  const txt = (
    <>
      <div
        className="big"
        style={{ whiteSpace: "nowrap", fontSize: "clamp(48px,6cqw,80px)" }}
      >
        {title}
      </div>
      <h2 style={{ fontSize: "clamp(24px,2.6cqw,32px)" }}>
        {spread
          ? "The chapter you kept coming back to"
          : "The chapter you wrote the most about"}
      </h2>
      <p className="sub">
        {plural(home.noteCount, "note")}
        {spread
          ? ` over ${plural(home.months.length, "month")}.`
          : home.days === 1
            ? `, all written on ${dayText}.`
            : `, written over ${plural(home.days, "day")}.`}
      </p>
      <Foot />
    </>
  );
  if (!spread)
    return (
      <Two
        txt={txt}
        vis={
          <div className="ranks">
            <Ranking title="Top chapters" rows={chapterRows(5)} segmented />
            <Ranking title="Top books" rows={bookRows(5)} />
          </div>
        }
      />
    );
  const days = model.clock.days;
  const starts = monthStarts(model.clock.year);
  const lw = 104;
  const L = home.lanes;
  const rh = Math.min(110, (H - 30) / Math.max(1, L.length));
  const X = (d: number) => lw + (Math.max(0, d) / days) * (W - lw - 10);
  return (
    <Two
      txt={txt}
      vis={
        <div className="homevis">
          <div
            className="fig"
            ref={ref}
            style={{ maxHeight: L.length * 110 + 40 }}
          >
            {W > 0 ? (
              <svg
                role="img"
                aria-label={`Timeline of activity in ${title}`}
                onMouseLeave={hideTip}
              >
                {starts.slice(0, 12).map((m, i) => (
                  <g key={i}>
                    <line
                      x1={X(m)}
                      x2={X(m)}
                      y1={0}
                      y2={rh * L.length}
                      stroke="color-mix(in srgb,var(--i) 8%,transparent)"
                    />
                    <text x={X(m) + 4} y={rh * L.length + 20} fill="var(--m)">
                      {MONTHS[i]}
                    </text>
                  </g>
                ))}
                {L.map((lane, li) => {
                  const y = li * rh + rh / 2;
                  return (
                    <g key={lane.name}>
                      <text x={0} y={y + 5} fill="var(--i)">
                        {lane.name}
                      </text>
                      <text x={0} y={y + 22} fill="var(--m)" fontSize={12}>
                        {lane.events.length}
                      </text>
                      <line
                        x1={lw}
                        x2={W - 10}
                        y1={y}
                        y2={y}
                        stroke="color-mix(in srgb,var(--i) 20%,transparent)"
                      />
                      {lane.events.map((ev, ei) => (
                        <circle
                          key={ei}
                          cx={X(ev.day).toFixed(1)}
                          cy={y}
                          r={li === 0 ? 8 : 6}
                          fill="var(--a)"
                          fillOpacity={li === 0 ? 1 : 0.7}
                          stroke="var(--g)"
                          strokeWidth={2}
                          opacity={reducedMotion ? 1 : 0}
                          onMouseMove={(e) => tip(e, ev.label)}
                          onMouseLeave={hideTip}
                        >
                          {reducedMotion ? null : (
                            <animate
                              attributeName="opacity"
                              to="1"
                              begin={`${((ev.day / days) * 1.4).toFixed(2)}s`}
                              dur=".3s"
                              fill="freeze"
                            />
                          )}
                        </circle>
                      ))}
                    </g>
                  );
                })}
              </svg>
            ) : null}
          </div>
          <div className="ranks row">
            <Ranking title="Top chapters" rows={chapterRows(3)} segmented />
            <Ranking title="Top books" rows={bookRows(3)} />
          </div>
        </div>
      }
    />
  );
}
