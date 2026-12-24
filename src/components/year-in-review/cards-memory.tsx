import { useState } from "react";
import { compareBibleOrder } from "@/lib/year-in-review/books";
import { timeToLearnPhrase } from "@/lib/year-in-review/memory-stats";
import {
  monthOfDay,
  monthStarts,
  MONTHS_LONG,
} from "@/lib/year-in-review/year-range";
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
import { LearnCalendar } from "./learn-calendar";
import { CountUp, Foot, Two } from "./stage";

type Brick = {
  id: string;
  label: string;
  words: number;
  mastered: boolean;
  passage: boolean;
  memorizedAt: number;
  memorizedDay: number;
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
      memorizedDay: p.memorizedDay,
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
          <Foot />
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
                      {dateLabel(model, b.memorizedDay)}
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

function LearnStat({
  days,
  label,
  tone,
}: {
  days: number;
  label: string;
  tone: "memo" | "mast";
}) {
  const phrase = timeToLearnPhrase(days);
  return (
    <div className="learn-stat" role="group" aria-label={`${phrase} ${label}`}>
      <div
        className={`big${days === 0 ? " same-day" : ""}`}
        style={{ color: `var(--${tone})` }}
        aria-hidden="true"
      >
        {days === 0 ? (
          "the same day"
        ) : (
          <>
            <CountUp value={days} /> {days === 1 ? "day" : "days"}
          </>
        )}
      </div>
      <p className="learn-lab" aria-hidden="true">
        <i className="learn-dot" style={{ background: `var(--${tone})` }} />
        {label}
      </p>
    </div>
  );
}

/**
 * Act 3: average local calendar days from first practice to Memorized
 * (and to Mastered when at least one verse reached it this year).
 */
export function StrengthCard({ model }: CardProps) {
  const { reducedMotion, anim } = useStage();
  const still = reducedMotion || !anim;
  const { memorizedDays, masteredDays } = model.timeToLearn;
  if (memorizedDays === null) return null;
  const stillCls = still ? " still" : "";
  return (
    <Two
      txt={
        <>
          <h2 className={`learn-title${stillCls}`}>
            Average time to learn a verse
          </h2>
          <div className={`learn${stillCls}`}>
            <LearnStat days={memorizedDays} label="to Memorized" tone="memo" />
            {masteredDays !== null ? (
              <LearnStat days={masteredDays} label="to Mastered" tone="mast" />
            ) : null}
          </div>
        </>
      }
      vis={
        <LearnCalendar
          memorizedDays={memorizedDays}
          masteredDays={masteredDays}
        />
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
    (a, b2) =>
      a.memorizedDay - b2.memorizedDay || a.memorizedAt - b2.memorizedAt,
  );
  const perMonth = new Array<number>(12).fill(0);
  for (const m of sorted) {
    const mo = monthOfDay(model.clock.year, m.memorizedDay);
    perMonth[mo] = (perMonth[mo] ?? 0) + 1;
  }
  const bestCount = Math.max(...perMonth);
  const bestMonth = perMonth.indexOf(bestCount);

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
      const d = p.memorizedDay;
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
          px: X(m.memorizedDay),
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
    const learned = sorted.filter((m) => Math.abs(m.memorizedDay - d) <= 1);
    tip(
      e,
      <>
        <b>{dateLabel(model, d)}</b>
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
            {MONTHS_LONG[bestMonth]} was your biggest month, with{" "}
            {plural(bestCount, "new verse")}.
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
          <Foot />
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
