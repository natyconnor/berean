import { useState } from "react";
import { displayBookName } from "@/lib/bible-books";
import { BOOK_STATS, NT_START } from "@/lib/year-in-review/books";
import { spineHeightShare } from "@/lib/year-in-review/notes";
import { monthStarts } from "@/lib/year-in-review/year-range";
import {
  MONTHS,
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
    stats.push([t.links, t.links === 1 ? "connection" : "connections"]);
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
        Click or press → to begin.
      </p>
    </Solo>
  );
}

const LABEL_BAND = 58;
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
  const rows: [number, number, string][] = [
    [0, NT_START, "Old Testament"],
    [NT_START, 66, "New Testament"],
  ];
  const rh = H / 2;
  const spines: React.ReactNode[] = [];
  const decor: React.ReactNode[] = [];
  const labels: React.ReactNode[] = [];
  let k = 0;
  if (W > 0 && H > 0) {
    rows.forEach(([b0, b1, name], ri) => {
      const rowTop = ri * rh;
      const base = rowTop + rh - 26;
      const sh = rh - 26 - LABEL_BAND;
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
          <text x={W} y={base + 20} textAnchor="end" fill="var(--m)">
            {b1 - b0} books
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
            {shelf.booksUsed} of 66 books.
          </h2>
          <p className="sub">
            Each spine is a book, as wide as the book is long. The taller and
            deeper the gold, the more {unit} you{" "}
            {isNotes ? "wrote there" : "learned from it"}. Hover a spine to see
            it.
          </p>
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

/** Act 1: the chapter they kept coming back to, as lanes across the year. */
export function HomeCard({ model }: CardProps) {
  const home = model.home;
  const { tip, hideTip, reducedMotion } = useStage();
  const [ref, { w: W, h: H }] = useSize<HTMLDivElement>();
  if (!home) return null;
  const title = `${displayBookName(home.book)} ${home.chapter}`;
  const months = home.months.length;
  const days = model.clock.days;
  const starts = monthStarts(model.clock.year);
  const lw = 104;
  const L = home.lanes;
  const rh = Math.min(110, (H - 30) / Math.max(1, L.length));
  const X = (d: number) => lw + (Math.max(0, d) / days) * (W - lw - 10);
  return (
    <Two
      txt={
        <>
          <div
            className="big"
            style={{ whiteSpace: "nowrap", fontSize: "clamp(48px,6cqw,80px)" }}
          >
            {title}
          </div>
          <h2 style={{ fontSize: "clamp(24px,2.6cqw,32px)" }}>
            {plural(home.noteCount, "note")}, written across{" "}
            {plural(months, "month")}. More than any other chapter.
          </h2>
          <p className="sub">
            Every mark is something you did in this chapter. Hover one to see
            it.
          </p>
          <Foot />
        </>
      }
      vis={
        <div className="fig" ref={ref}>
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
      }
    />
  );
}
