import { useEffect, useRef, useState } from "react";
import { compareBibleOrder } from "@/lib/year-in-review/books";
import {
  HOLD_BANDS,
  HOLD_NOW,
  HOLD_THEN,
} from "@/lib/year-in-review/memory-history";
import { monthStarts, MONTHS_LONG } from "@/lib/year-in-review/year-range";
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

type Brick = {
  id: string;
  label: string;
  words: number;
  mastered: boolean;
  passage: boolean;
  memorizedAt: number;
  text: string | null;
  book: string;
  chapter: number;
  verse: number;
};

function firstWords(text: string | null, n = 9) {
  if (!text) return "";
  const w = text.replace(/\s+/g, " ").trim().split(" ");
  return w
    .slice(0, n)
    .join(" ")
    .replace(/[,;:.]$/, "");
}

/**
 * Act 3: the wall of memorized verses. Big bricks with the opening words
 * up to 12, the mock's wall up to 40, a compact wall past that.
 */
export function HeartCard({ model }: CardProps) {
  const mem = model.memory;
  const { tip, hideTip, reducedMotion } = useStage();
  const [byDate, setByDate] = useState(false);
  const bricks: Brick[] = [
    ...mem.memorized.map((m) => ({ ...m, passage: false })),
    ...mem.passages.map((p) => ({
      id: p.id,
      label: p.name,
      words: p.words,
      mastered: p.mastered,
      passage: true,
      memorizedAt: p.memorizedAt,
      text: p.text,
      book: p.book,
      chapter: p.chapter,
      verse: p.verse,
    })),
  ].sort(
    byDate
      ? (a, b) => a.memorizedAt - b.memorizedAt
      : (a, b) => compareBibleOrder(a, b) || a.memorizedAt - b.memorizedAt,
  );
  const n = bricks.length;
  const mode = n <= 12 ? "big" : n <= 40 ? "wall" : "compact";
  const verses = mem.memorized.length;
  const passages = mem.passages.length;
  const words =
    mem.memorizedWords + mem.passages.reduce((s, p) => s + p.words, 0);
  const order = byDate ? "In the order you learned them." : "In Bible order.";
  return (
    <Two
      txt={
        <>
          <h2>
            You memorized <CountUp value={verses} />{" "}
            {verses === 1 ? "verse" : "verses"}
            {passages ? ` and ${plural(passages, "passage")}` : ""}
          </h2>
          <p className="sub">
            That’s {fmt(words)} words you can say without looking.{" "}
            {mem.masteredCount
              ? mem.masteredCount === verses
                ? `Every one of them is Mastered.`
                : `${fmt(mem.masteredCount)} ${mem.masteredCount === 1 ? "is" : "are"} already Mastered.`
              : "None are Mastered yet. Keep reviewing and they’ll get there."}
          </p>
          <div className="legend">
            <span>
              <i style={{ background: "var(--memo)" }} />
              Memorized
            </span>
            <span>
              <i style={{ background: "var(--mast)" }} />
              Mastered
            </span>
            {passages ? (
              <span>
                <i
                  style={{
                    background:
                      "repeating-linear-gradient(135deg,#fff8 0 3px,transparent 3px 6px), var(--memo)",
                  }}
                />
                Passage
              </span>
            ) : null}
            <span>Longer verses get wider bricks.</span>
          </div>
          <div className="acts">
            <button
              type="button"
              className="btn"
              aria-pressed={byDate}
              onClick={(e) => {
                stop(e);
                setByDate((b) => !b);
              }}
            >
              {byDate ? "Bible order" : "Order learned"}
            </button>
          </div>
          <Foot>{order} Hover a brick to see the verse.</Foot>
        </>
      }
      vis={
        <div
          className={`wall${mode === "big" ? " bricks" : ""}${reducedMotion ? "" : " anim"}`}
          style={mode === "compact" ? { gap: 3 } : undefined}
          onMouseLeave={hideTip}
        >
          {bricks.map((b, i) => {
            const basis =
              mode === "big"
                ? Math.max(150, b.words * 6)
                : mode === "wall"
                  ? b.words * 2.6
                  : b.words * 1.3;
            return (
              <i
                key={`${b.id}-${byDate}`}
                className={
                  [b.mastered ? "ms" : "", b.passage ? "ps" : ""]
                    .join(" ")
                    .trim() || undefined
                }
                style={{
                  flex: `${b.words} 0 ${basis}px`,
                  animationDelay: `${i * (mode === "compact" ? 8 : 18)}ms`,
                }}
                onMouseMove={(e) =>
                  tip(
                    e,
                    <>
                      <b>{b.label}</b>
                      <br />
                      {b.words} words · {b.mastered ? "Mastered" : "Memorized"}
                      {b.passage ? " · passage" : ""} · learned{" "}
                      {dateLabel(model, b.memorizedAt)}
                    </>,
                  )
                }
              >
                {mode === "big" ? (
                  <>
                    <b>{b.label}</b>
                    {b.text ? <q>{firstWords(b.text)}</q> : null}
                  </>
                ) : null}
              </i>
            );
          })}
        </div>
      }
    />
  );
}

/**
 * Act 3: how long verses can go between reviews, as a beeswarm by month.
 * Play steps through the year; the scrubber picks a month.
 */
export function StrengthCard({ model }: CardProps) {
  const { tip, hideTip, reducedMotion } = useStage();
  const hold = model.hold;
  const lastMonth = Math.max(
    0,
    monthStarts(model.clock.year)
      .slice(0, 12)
      .filter((s) => s <= model.clock.today).length - 1,
  );
  const firstMonth = Math.max(
    0,
    hold.findIndex((s) => s.dots.length > 0),
  );
  const [month, setMonth] = useState(reducedMotion ? lastMonth : firstMonth);
  const [playing, setPlaying] = useState(false);
  const [ref, { w: W, h: H }] = useSize<HTMLDivElement>();
  const auto = useRef(!reducedMotion);

  useEffect(() => {
    if (!auto.current) return;
    auto.current = false;
    const t = window.setTimeout(() => setPlaying(true), 500);
    return () => window.clearTimeout(t);
  }, []);
  useEffect(() => {
    if (!playing) return;
    const t = window.setInterval(() => {
      setMonth((m) => {
        if (m >= lastMonth) {
          setPlaying(false);
          return m;
        }
        return m + 1;
      });
    }, 650);
    return () => window.clearInterval(t);
  }, [playing, lastMonth]);

  const bands = HOLD_BANDS.length;
  const cw = W / bands;
  const base = H - 34;
  // Biggest dot (up to 28px) that fits every month's fullest band.
  const maxInBand = Math.max(1, ...hold.flatMap((s) => s.bandCounts));
  const gp = 4;
  let ds = 8;
  for (let d = 28; d >= 8; d--) {
    const per = Math.max(1, Math.floor((cw - 12 + gp) / (d + gp)));
    if (Math.ceil(maxInBand / per) * (d + gp) <= base - 8) {
      ds = d;
      break;
    }
  }
  const per = Math.max(1, Math.floor((cw - 12 + gp) / (ds + gp)));
  const rowW = Math.min(per, maxInBand) * (ds + gp) - gp;

  const ids: string[] = [];
  const labels = new Map<string, string>();
  for (const s of hold)
    for (const d of s.dots)
      if (!labels.has(d.id)) {
        labels.set(d.id, d.label);
        ids.push(d.id);
      }
  const snap = hold[month];
  const slots = new Array<number>(bands).fill(0);
  const pos = new Map<
    string,
    { left: number; top: number; status: string; gap: number }
  >();
  for (const d of snap?.dots ?? []) {
    const sl = slots[d.band] ?? 0;
    slots[d.band] = sl + 1;
    const row = Math.floor(sl / per);
    const ci = sl % per;
    pos.set(d.id, {
      left: d.band * cw + (cw - rowW) / 2 + ci * (ds + gp),
      top: base - (row + 1) * (ds + gp),
      status: d.status,
      gap: d.gap,
    });
  }
  const end = hold[lastMonth];
  const start = hold[firstMonth];
  const total = snap?.dots.length ?? 0;
  const topBand =
    snap && snap.topBand >= 0 ? HOLD_BANDS[snap.topBand]?.label : null;

  return (
    <Two
      txt={
        <>
          <h2>
            {end && end.topBand > 0
              ? `Most of your verses can now go ${HOLD_NOW[end.topBand]} between reviews`
              : "Most of your verses are still being learned"}
          </h2>
          <p className="sub">
            {start && start.topBand >= 0 && firstMonth < lastMonth
              ? `Back in ${MONTHS_LONG[firstMonth]}, most needed a review ${HOLD_THEN[start.topBand]}. `
              : ""}
            Each dot is a verse, placed by how long it can go before its next
            review. Press Play to watch them move right through the year.
          </p>
          <div className="legend">
            <span>
              <i style={{ background: "var(--learn)" }} />
              Learning
            </span>
            <span>
              <i style={{ background: "var(--memo)" }} />
              Memorized
            </span>
            <span>
              <i style={{ background: "var(--mast)" }} />
              Mastered
            </span>
          </div>
          <p className="sub" style={{ color: "var(--i)" }}>
            End of {MONTHS_LONG[month]}: {plural(total, "verse")}
            {topBand
              ? snap?.topBand === 0
                ? ", most still in Learning"
                : `, most at ${topBand}`
              : ""}
            .
          </p>
          <Foot />
        </>
      }
      vis={
        <>
          <div className="swarm" ref={ref} onMouseLeave={hideTip}>
            {W > 0
              ? ids.map((id) => {
                  const p = pos.get(id);
                  return (
                    <div
                      key={id}
                      className="dot"
                      style={{
                        width: ds,
                        height: ds,
                        opacity: p ? 1 : 0,
                        left: p ? p.left : (cw - ds) / 2,
                        top: p ? p.top : base - ds,
                        background: `var(--${p?.status ?? "learn"})`,
                        transition: reducedMotion ? "none" : undefined,
                      }}
                      onMouseMove={(e) =>
                        p &&
                        tip(
                          e,
                          <>
                            <b>{labels.get(id)}</b>
                            <br />
                            {p.gap === 0
                              ? "Learning"
                              : `Can go ${plural(p.gap, "day")} between reviews`}
                          </>,
                        )
                      }
                    />
                  );
                })
              : null}
            {HOLD_BANDS.map((b, i) => (
              <div
                key={b.label}
                className="col"
                style={{ left: i * cw, width: cw }}
              >
                {b.label}
              </div>
            ))}
            <div className="base" style={{ top: base + 3 }} />
          </div>
          <div className="scrub">
            <button
              type="button"
              className="btn"
              onClick={(e) => {
                stop(e);
                if (playing) setPlaying(false);
                else {
                  if (month >= lastMonth) setMonth(firstMonth);
                  setPlaying(true);
                }
              }}
            >
              {playing ? "Pause" : "Play"}
            </button>
            <input
              type="range"
              min={0}
              max={lastMonth}
              value={month}
              aria-label="Month"
              onClick={stop}
              onChange={(e) => {
                setPlaying(false);
                setMonth(Number(e.target.value));
              }}
            />
            <b>{MONTHS[month]}</b>
          </div>
        </>
      }
    />
  );
}

type ClimbLabelInput = {
  id: string;
  text: string;
  px: number;
  py: number;
  passage: boolean;
};

type Box = [number, number, number, number];

const hits = (a: Box, b: Box) =>
  a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];

/**
 * Put each label beside its point without touching another label or dot.
 * Passages go first and get a short leader line; verse labels try the four
 * corners, alternating which they prefer, and are dropped if none fit.
 */
function placeClimbLabels(points: ClimbLabelInput[], W: number, H: number) {
  const placed: Box[] = [];
  const dots: Box[] = points.map((p) => [
    p.px - 7,
    p.py - 7,
    p.px + 7,
    p.py + 7,
  ]);
  return points.map((p, k) => {
    const w = p.text.length * (p.passage ? 7.6 : 6.7);
    const reach = p.passage ? 18 : 8;
    // [dx, dy] of the text's anchor corner, and which side it grows to.
    const corners: [number, number, "start" | "end"][] = [
      [-reach, -reach, "end"],
      [reach, -reach, "start"],
      [reach, reach + 12, "start"],
      [-reach, reach + 12, "end"],
    ];
    const order = p.passage
      ? [0, 1, 3, 2]
      : k % 2 === 0
        ? [1, 2, 0, 3]
        : [2, 1, 3, 0];
    for (const i of order) {
      const c = corners[i];
      if (!c) continue;
      const [dx, dy, anchor] = c;
      const tx = p.px + dx;
      const ty = p.py + dy;
      const x0 = anchor === "start" ? tx : tx - w;
      const box: Box = [x0 - 2, ty - 12, x0 + w + 2, ty + 4];
      if (box[0] < 0 || box[2] > W || box[1] < 0 || box[3] > H - 24) continue;
      if (placed.some((b) => hits(b, box))) continue;
      if (dots.some((d, j) => j !== k && hits(d, box))) continue;
      placed.push(box);
      return {
        ...p,
        placed: true,
        tx,
        ty,
        anchor,
        lx: p.px + dx * 0.75,
        ly: p.py + (dy < 0 ? dy * 0.75 : dy - 14),
      };
    }
    return {
      ...p,
      placed: false,
      tx: 0,
      ty: 0,
      anchor: "start" as const,
      lx: p.px,
      ly: p.py,
    };
  });
}

/**
 * Act 3: the climb. Up to 15 verses it's a step chart with every verse
 * labeled; past that, stacked areas. Passages are labeled points.
 */
export function ClimbCard({ model }: CardProps) {
  const { tip, hideTip, reducedMotion } = useStage();
  const entered = useEntered();
  const [ref, { w: W, h: H }] = useSize<HTMLDivElement>();
  const [hx, setHx] = useState<number | null>(null);
  const series = model.climb;
  const mem = model.memory;
  const total = Math.max(1, mem.memorized.length);
  const steps = mem.memorized.length <= 15;
  const days = model.clock.days;
  const today = series.length - 1;
  const l = 8;
  const r = 44;
  const t = steps ? 30 : 40;
  const b = 26;
  const pw = W - l - r;
  const ph = H - t - b;
  const X = (d: number) => l + (d / days) * pw;
  const Y = (n: number) => t + ph - (n / total) * ph;
  const at = (d: number) =>
    series[Math.max(0, Math.min(today, d))] ?? {
      day: d,
      memorized: 0,
      mastered: 0,
    };
  const starts = monthStarts(model.clock.year);
  const sorted = [...mem.memorized].sort(
    (a, b2) => a.memorizedAt - b2.memorizedAt,
  );

  const stepPath = (key: "memorized" | "mastered") => {
    let d = `M${X(0).toFixed(1)} ${Y(series[0]?.[key] ?? 0).toFixed(1)}`;
    let prev = series[0]?.[key] ?? 0;
    for (const p of series) {
      if (p[key] !== prev) {
        d += `H${X(p.day).toFixed(1)}V${Y(p[key]).toFixed(1)}`;
        prev = p[key];
      }
    }
    return `${d}H${X(today).toFixed(1)}`;
  };
  const area = (key: "memorized" | "mastered") => {
    const pts = series.filter((_, i) => i % 2 === 0 || i === today);
    return `M${pts.map((q) => `${X(q.day).toFixed(1)} ${Y(q[key]).toFixed(1)}`).join("L")}L${X(today)} ${t + ph}L${X(0)} ${t + ph}Z`;
  };
  const stepArea = (key: "memorized" | "mastered") =>
    `${stepPath(key)}V${t + ph}H${X(0)}Z`;

  // Passages are always labeled; in step mode every verse is too.
  const points: ClimbLabelInput[] = [
    ...mem.passages.map((p) => {
      const d = model.clock.day(p.memorizedAt);
      return {
        id: p.id,
        text: p.name,
        px: X(d),
        py: Y(at(d).memorized),
        passage: true,
      };
    }),
    ...(steps
      ? sorted.map((m, k) => ({
          id: m.id,
          text: m.label,
          px: X(model.clock.day(m.memorizedAt)),
          py: Y(k + 1),
          passage: false,
        }))
      : []),
  ];
  const labels = W > 0 ? placeClimbLabels(points, W, H) : [];

  const onMove = (e: React.MouseEvent<SVGRectElement>) => {
    const bx = (
      e.currentTarget.ownerSVGElement ?? e.currentTarget
    ).getBoundingClientRect();
    const d = Math.max(
      0,
      Math.min(today, Math.round(((e.clientX - bx.left - l) / pw) * days)),
    );
    setHx(d);
    const p = at(d);
    const learned = sorted.filter(
      (m) => Math.abs(model.clock.day(m.memorizedAt) - d) <= 1,
    );
    tip(
      e,
      <>
        <b>{dateLabel(model, model.yearStart + d * 86_400_000 + 43_200_000)}</b>
        <br />
        {p.memorized} memorized · {p.mastered} mastered
        {learned.length ? (
          <>
            <br />
            Learned:{" "}
            {learned
              .slice(0, 3)
              .map((m) => m.label)
              .join(", ")}
            {learned.length > 3 ? "…" : ""}
          </>
        ) : null}
      </>,
    );
  };

  return (
    <Two
      txt={
        <>
          <h2>How your {plural(mem.memorized.length, "verse")} added up</h2>
          <p className="sub">
            Each step up is a verse reaching Memorized. The green underneath is
            how many were Mastered at that point.
          </p>
          <div className="legend">
            <span>
              <i style={{ background: "var(--memo)" }} />
              Memorized
            </span>
            <span>
              <i style={{ background: "var(--mast)" }} />
              Mastered
            </span>
          </div>
          {mem.passages.length ? (
            <p className="sub">
              {steps
                ? "Passages are labeled in bold."
                : "The labeled points are passages."}
            </p>
          ) : null}
          <Foot>Hover the chart to move through the year.</Foot>
        </>
      }
      vis={
        <div className="fig" ref={ref}>
          {W > 0 && H > 0 ? (
            <svg
              role="img"
              aria-label="Verses memorized and mastered over the year"
            >
              <g
                style={{
                  clipPath: entered ? "inset(0 0 0 0)" : "inset(0 100% 0 0)",
                  transition: reducedMotion
                    ? undefined
                    : "clip-path 1.6s ease-out",
                }}
              >
                {steps ? (
                  <>
                    <path
                      d={stepArea("memorized")}
                      fill="var(--memo)"
                      fillOpacity={0.22}
                    />
                    <path
                      d={stepArea("mastered")}
                      fill="var(--mast)"
                      fillOpacity={0.85}
                    />
                    <path
                      d={stepPath("memorized")}
                      fill="none"
                      stroke="var(--memo)"
                      strokeWidth={2.5}
                    />
                  </>
                ) : (
                  <>
                    <path
                      d={area("memorized")}
                      fill="var(--memo)"
                      fillOpacity={0.85}
                    />
                    <path d={area("mastered")} fill="var(--mast)" />
                  </>
                )}
              </g>
              {starts.slice(0, 12).map((m, i) =>
                i % 2 === 0 ? (
                  <text key={i} x={X(m)} y={H - 6} fill="var(--m)">
                    {MONTHS[i]}
                  </text>
                ) : null,
              )}
              <text
                x={X(today) + 8}
                y={Y(mem.memorized.length) + 5}
                fill="var(--i)"
                fontWeight={600}
              >
                {mem.memorized.length}
              </text>
              {labels.map((lb, k) => (
                <g
                  key={lb.id}
                  opacity={entered ? 1 : 0}
                  style={{
                    transition: `opacity .4s ${0.3 + (k / labels.length) * 1.3}s`,
                  }}
                >
                  {lb.passage && lb.placed ? (
                    <line
                      x1={lb.px}
                      y1={lb.py}
                      x2={lb.lx}
                      y2={lb.ly}
                      stroke="var(--i)"
                    />
                  ) : null}
                  <circle
                    cx={lb.px}
                    cy={lb.py}
                    r={lb.passage ? 6 : 5}
                    fill={lb.passage ? "var(--i)" : "var(--memo)"}
                    stroke="var(--g)"
                    strokeWidth={2}
                  />
                  {lb.placed ? (
                    <text
                      x={lb.tx}
                      y={lb.ty}
                      textAnchor={lb.anchor}
                      fill="var(--i)"
                      fontSize={lb.passage ? 13 : 12}
                      fontWeight={lb.passage ? 600 : 400}
                    >
                      {lb.text}
                    </text>
                  ) : null}
                </g>
              ))}
              {hx !== null ? (
                <line
                  x1={X(hx)}
                  x2={X(hx)}
                  y1={t}
                  y2={t + ph}
                  stroke="var(--i)"
                  strokeDasharray="3 4"
                  opacity={0.6}
                />
              ) : null}
              <rect
                x={l}
                y={t}
                width={Math.max(0, pw)}
                height={Math.max(0, ph)}
                fill="transparent"
                onMouseMove={onMove}
                onMouseLeave={() => {
                  setHx(null);
                  hideTip();
                }}
              />
            </svg>
          ) : null}
        </div>
      }
    />
  );
}
