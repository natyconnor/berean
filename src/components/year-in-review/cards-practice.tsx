import { useEffect, useState } from "react";
import { BOOK_STATS } from "@/lib/year-in-review/books";
import { monthStarts, weekdayOfDay } from "@/lib/year-in-review/year-range";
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
import { CountUp, Foot, Two } from "./stage";

const NBSP = String.fromCharCode(160);

const hourLabel = (h: number) =>
  h === 0
    ? "Midnight"
    : h === 12
      ? "Noon"
      : h < 12
        ? `${h}${NBSP}a.m.`
        : `${h - 12}${NBSP}p.m.`;

const DAY_NAMES = [
  "Sundays",
  "Mondays",
  "Tuesdays",
  "Wednesdays",
  "Thursdays",
  "Fridays",
  "Saturdays",
];

/** Act 3: when they practiced, as a 24-hour clock plus weekday bars. */
export function ClockCard({ model }: CardProps) {
  const { hours, weekdays, tries } = model.memory;
  const { reducedMotion, anim } = useStage();
  const [ref, { w: W, h: H }] = useSize<HTMLDivElement>();
  const mx = Math.max(1, ...hours);
  const peak = hours.indexOf(Math.max(...hours));
  const [hover, setHover] = useState<number | null>(null);
  const [k, setK] = useState(reducedMotion || !anim ? 1 : 0);
  useEffect(() => {
    if (k >= 1) return;
    let raf = 0;
    const t0 = performance.now();
    const f = (t: number) => {
      const v = Math.min(1, (t - t0) / 1400);
      setK(v);
      if (v < 1) raf = requestAnimationFrame(f);
    };
    raf = requestAnimationFrame(f);
    return () => cancelAnimationFrame(raf);
    // Runs once on entry.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const dmx = Math.max(1, ...weekdays);
  const di = weekdays.indexOf(Math.max(...weekdays));
  const sum = Math.max(1, tries.length);
  const shown = hover ?? peak;
  const peakLabel = hourLabel(peak);
  const cx = W / 2;
  const cy = H / 2;
  const R = Math.min(W, H) / 2 - 30;
  const r0 = R * 0.42;
  const sw = Math.max(5, ((2 * Math.PI * r0) / 24) * 0.6);
  const onMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const bx = e.currentTarget.getBoundingClientRect();
    const dx = e.clientX - bx.left - cx;
    const dy = e.clientY - bx.top - cy;
    if (Math.hypot(dx, dy) < r0 * 0.5) return;
    let an = Math.atan2(dy, dx) + Math.PI / 2;
    if (an < 0) an += 2 * Math.PI;
    setHover(Math.floor((an / (2 * Math.PI)) * 24 + 0.5) % 24);
  };
  return (
    <Two
      txt={
        <>
          <h2>
            You practiced most{" "}
            {peak === 0
              ? "around midnight"
              : peak === 12
                ? "around noon"
                : `around ${peakLabel}`}
          </h2>
          <p className="sub">
            And more on {DAY_NAMES[di]} than any other day of the week.
          </p>
          <div className="dow">
            {weekdays.map((v, i) => (
              <div
                key={i}
                className={i === di ? "hi" : undefined}
                title={`${DAY_NAMES[i]}: ${plural(v, "try", "tries")}`}
              >
                <span style={{ height: `${((v / dmx) * 64).toFixed(0)}px` }} />
                {"SMTWTFS"[i]}
              </div>
            ))}
          </div>
          <Foot />
        </>
      }
      vis={
        <div className="fig" ref={ref}>
          {W > 0 && H > 0 ? (
            <svg
              role="img"
              aria-label={`Tries by hour of day, peaking at ${peakLabel}`}
              onMouseMove={onMove}
              onMouseLeave={() => setHover(null)}
            >
              <circle
                cx={cx}
                cy={cy}
                r={r0 - 10}
                fill="none"
                stroke="color-mix(in srgb,var(--i) 12%,transparent)"
              />
              <text x={cx} y={cy - R - 12} textAnchor="middle" fill="var(--m)">
                Midnight
              </text>
              <text x={cx} y={cy + R + 22} textAnchor="middle" fill="var(--m)">
                Noon
              </text>
              <text x={cx + R + 10} y={cy + 4} fill="var(--m)">
                6 a.m.
              </text>
              <text x={cx - R - 10} y={cy + 4} textAnchor="end" fill="var(--m)">
                6 p.m.
              </text>
              {hours.map((v, h) => {
                const an = (h / 24) * 2 * Math.PI - Math.PI / 2;
                const co = Math.cos(an);
                const si = Math.sin(an);
                const grow = h <= k * 24 ? Math.min(1, (k * 24 - h) * 1.5) : 0;
                if (!v)
                  return (
                    <circle
                      key={h}
                      cx={cx + co * r0}
                      cy={cy + si * r0}
                      r={2}
                      fill="color-mix(in srgb,var(--i) 30%,transparent)"
                    />
                  );
                if (!grow) return null;
                const len = Math.max(5, (v / mx) * (R - r0 - 34) * grow);
                const op =
                  hover !== null
                    ? h === hover
                      ? 1
                      : 0.3
                    : v === mx
                      ? 1
                      : 0.55;
                return (
                  <line
                    key={h}
                    x1={cx + co * r0}
                    y1={cy + si * r0}
                    x2={cx + co * (r0 + len)}
                    y2={cy + si * (r0 + len)}
                    stroke="var(--a)"
                    strokeOpacity={op}
                    strokeWidth={sw}
                    strokeLinecap="round"
                  />
                );
              })}
              <text
                x={cx}
                y={cy - 4}
                textAnchor="middle"
                fill="var(--i)"
                style={{ font: "500 30px var(--serif)" }}
              >
                {hourLabel(shown)}
              </text>
              <text x={cx} y={cy + 20} textAnchor="middle" fill="var(--m)">
                {Math.round(((hours[shown] ?? 0) / sum) * 100)}% of your tries
              </text>
            </svg>
          ) : null}
        </div>
      }
    />
  );
}

/** Act 3: the verse that took the most work, try by try. */
export function HardCard({ model }: CardProps) {
  const hard = model.hardest;
  const { tip, hideTip, reducedMotion } = useStage();
  const [ref, { w: W, h: H }] = useSize<HTMLDivElement>();
  if (!hard) return null;
  const T = hard.tries;
  // -1 when memorized before this year: no marker, and every try is a review.
  const mi = hard.memorizedIndex;
  const l = 44;
  const r = 12;
  const t = 12;
  const b = 28;
  const X = (i: number) => l + (i / Math.max(1, T.length - 1)) * (W - l - r);
  const Y = (a: number) => t + (1 - a / 100) * (H - t - b);
  const isSlip = (i: number) =>
    i > mi && (T[i]?.mode ?? "") === "review" && (T[i]?.accuracy ?? 100) < 60;
  const memDay = T[mi]?.day;
  return (
    <Two
      txt={
        <>
          <h2>
            {hard.label} took you {T.length} tries
          </h2>
          <p className="sub">
            {hard.slips
              ? `It slipped ${hard.slips === 1 ? "once" : hard.slips === 2 ? "twice" : `${hard.slips} times`} after you’d memorized it. `
              : ""}
            {hard.lastStrong >= 3
              ? `Your last ${hard.lastStrong} tries were all 95% or better, and it’s ${hard.mastered ? "Mastered" : "Memorized"} now.`
              : `It’s ${hard.mastered ? "Mastered" : "Memorized"} now.`}
          </p>
          <div className="legend">
            <span>
              <i style={{ background: "var(--learn)" }} />
              Learning
            </span>
            <span>
              <i style={{ background: "var(--memo)" }} />
              Review
            </span>
            <span>
              <i style={{ background: "var(--slip)" }} />
              Slip
            </span>
            <span>
              <i style={{ background: "var(--mast)" }} />
              Latest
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
              aria-label={`Accuracy across ${T.length} tries`}
              onMouseLeave={hideTip}
            >
              {[0, 50, 100].map((v) => (
                <g key={v}>
                  <line
                    x1={l}
                    x2={W - r}
                    y1={Y(v)}
                    y2={Y(v)}
                    stroke="color-mix(in srgb,var(--i) 12%,transparent)"
                  />
                  <text
                    x={l - 10}
                    y={Y(v) + 4.5}
                    textAnchor="end"
                    fill="var(--m)"
                  >
                    {v}%
                  </text>
                </g>
              ))}
              {memDay !== undefined ? (
                <>
                  <line
                    x1={X(mi)}
                    x2={X(mi)}
                    y1={t}
                    y2={H - b}
                    stroke="var(--m)"
                    strokeDasharray="3 4"
                  />
                  <text
                    x={X(mi) + 8}
                    y={Y(8)}
                    fill="var(--m)"
                    textAnchor={X(mi) > W * 0.7 ? "end" : "start"}
                    dx={X(mi) > W * 0.7 ? -16 : 0}
                  >
                    Memorized {dateLabel(model, memDay)}
                  </text>
                </>
              ) : null}
              <path
                d={`M${T.map((x, i) => `${X(i).toFixed(1)} ${Y(x.accuracy).toFixed(1)}`).join("L")}`}
                fill="none"
                stroke="var(--i)"
                strokeOpacity={0.25}
                strokeWidth={1.5}
              />
              {T.map((x, i) => {
                const last = i === T.length - 1;
                const col = last
                  ? "var(--mast)"
                  : isSlip(i)
                    ? "var(--slip)"
                    : i < mi
                      ? "var(--learn)"
                      : "var(--memo)";
                return (
                  <circle
                    key={i}
                    cx={X(i).toFixed(1)}
                    cy={Y(x.accuracy).toFixed(1)}
                    r={last ? 8 : T.length > 60 ? 4 : 5.5}
                    fill={col}
                    stroke="var(--g)"
                    strokeWidth={2}
                    opacity={reducedMotion ? 1 : 0}
                    onMouseMove={(e) =>
                      tip(
                        e,
                        <>
                          <b>Try {i + 1}</b> · {dateLabel(model, x.day)}
                          <br />
                          {Math.round(x.accuracy)}%
                          {isSlip(i) ? " · a slip" : ""}
                        </>,
                      )
                    }
                  >
                    {reducedMotion ? null : (
                      <animate
                        attributeName="opacity"
                        to="1"
                        begin={`${(i * Math.min(0.045, 2 / T.length)).toFixed(2)}s`}
                        dur=".2s"
                        fill="freeze"
                      />
                    )}
                  </circle>
                );
              })}
              <text x={l} y={H - 6} fill="var(--m)">
                Try 1
              </text>
              <text x={W - r} y={H - 6} textAnchor="end" fill="var(--m)">
                Try {T.length}
              </text>
            </svg>
          ) : null}
        </div>
      }
    />
  );
}

const level = (n: number) =>
  n <= 0 ? "" : n === 1 ? "l1" : n <= 3 ? "l2" : n <= 6 ? "l3" : "l4";

/** Act 3: a calendar of practice days, with the longest streak outlined. */
export function RhythmCard({ model }: CardProps) {
  const mem = model.memory;
  const { tip, hideTip } = useStage();
  const year = model.clock.year;
  const starts = monthStarts(year);
  const today = model.clock.today;
  const { len, start } = mem.streak;
  const day = (d: number) => dateLabel(model, d);
  return (
    <Two
      txt={
        <>
          <h2>You practiced on {plural(mem.practiceDays, "day")}</h2>
          {len > 1 ? (
            <p className="sub">
              Your longest streak was {len} days in a row, {day(start)} to{" "}
              {day(start + len - 1)}.
            </p>
          ) : null}
          <div className="legend">
            <span>
              <i style={{ background: "var(--a)" }} />
              Darker means more tries that day
            </span>
            {len > 1 ? (
              <span>
                <i style={{ boxShadow: "0 0 0 1.5px var(--i)" }} />
                Longest streak
              </span>
            ) : null}
          </div>
          <Foot />
        </>
      }
      vis={
        <div className="cal" onMouseLeave={hideTip}>
          {MONTHS.map((name, m) => {
            const s = starts[m] ?? 0;
            const n = (starts[m + 1] ?? model.clock.days) - s;
            const off = weekdayOfDay(year, s);
            const cells = [];
            for (let i = 0; i < off; i++)
              cells.push(<i key={`e${i}`} className="e" />);
            for (let d = 0; d < n; d++) {
              const i = s + d;
              const v = mem.dayCounts[i] ?? 0;
              // Practice stamped in a zone ahead of here can be past today.
              const future = i > today && v === 0;
              const st = len > 1 && i >= start && i < start + len;
              cells.push(
                <i
                  key={i}
                  className={
                    [future ? "f" : level(v), st ? "st" : ""]
                      .join(" ")
                      .trim() || undefined
                  }
                  onMouseMove={(e) =>
                    tip(
                      e,
                      <>
                        <b>{day(i)}</b>
                        <br />
                        {future
                          ? "Still ahead"
                          : v
                            ? plural(v, "try", "tries")
                            : "No practice"}
                      </>,
                    )
                  }
                />,
              );
            }
            return (
              <div className="mo" key={name}>
                <b>{name}</b>
                <div className="g">{cells}</div>
              </div>
            );
          })}
        </div>
      }
    />
  );
}

const FAMILIAR = [
  "Philippians",
  "Ephesians",
  "Galatians",
  "James",
  "Mark",
  "Romans",
  "John",
  "Matthew",
  "Luke",
  "Acts",
  "Genesis",
  "Psalms",
];

/** The book to measure recited words against: 1 to 3 times its length. */
function carriedBook(words: number) {
  const pick = (names: string[]) =>
    names
      .map((n) => BOOK_STATS.find((b) => b.name === n))
      .filter((b): b is (typeof BOOK_STATS)[number] => !!b)
      .filter((b) => b.words <= words && b.words * 3 >= words)
      .sort((a, b) => b.words - a.words)[0];
  return (
    pick(FAMILIAR) ??
    pick(BOOK_STATS.map((b) => b.name)) ??
    [...BOOK_STATS]
      .sort((a, b) => a.words - b.words)
      .find((b) => b.words >= words) ??
    BOOK_STATS[0]
  );
}

function bookPhrase(name: string) {
  if (["Matthew", "Mark", "Luke", "John"].includes(name))
    return `the Gospel of ${name}`;
  if (name === "Psalms") return "the Psalms";
  if (name === "Acts") return "the book of Acts";
  return `the book of ${name}`;
}

/** Act 3: words recited from memory, as volumes of a familiar book. */
export function CarriedCard({ model }: CardProps) {
  const mem = model.memory;
  const entered = useEntered();
  const w = mem.wordsRecited;
  const book = carriedBook(w);
  const times = book ? w / book.words : 0;
  // A volume that would read 0% is left out.
  const fills = [0, 1, 2]
    .map((i) => Math.max(0, Math.min(1, times - i)))
    .filter((f) => Math.round(f * 100) > 0);
  const whole = Math.round(times * 2) / 2;
  const bookName = bookPhrase(book?.name ?? "");
  const say =
    times < 0.95
      ? `That’s ${Math.round(times * 100)}% of the length of ${bookName}.`
      : times < 1.15
        ? `That’s about as long as ${bookName}.`
        : `That’s ${bookName} ${Math.abs(times - whole) < 0.08 ? "" : times < whole ? "nearly " : "more than "}${whole === Math.floor(whole) ? (["", "once", "twice", "three times"][whole] ?? `${whole} times`) : `${Math.floor(whole)}½ times`} over.`;
  const hrs = Math.floor(mem.minutes / 60);
  const mins = mem.minutes % 60;
  const perDay = mem.practiceDays
    ? Math.round((mem.minutes / mem.practiceDays) * 10) / 10
    : 0;
  return (
    <Two
      txt={
        <>
          <h2>
            You recited <CountUp value={w} /> words from memory
          </h2>
          <p className="sub">{say}</p>
          {mem.minutes > 0 ? (
            <div className="kv">
              <div>
                <span>Time reciting</span>
                <b>
                  {hrs
                    ? `${plural(hrs, "hour")}, ${plural(mins, "minute")}`
                    : plural(mins, "minute")}
                </b>
              </div>
              {perDay > 0 ? (
                <div>
                  <span>A typical practice day</span>
                  <b>About {fmt(perDay)} minutes</b>
                </div>
              ) : null}
            </div>
          ) : null}
          <Foot />
        </>
      }
      vis={
        <div className="vols">
          {fills.map((f, i) => (
            <div className="vol" key={i}>
              <i
                style={{
                  height: `${(entered ? f * 100 : 0).toFixed(0)}%`,
                  transitionDelay: `${i * 0.5}s`,
                }}
              />
              <span>{book?.name === "Psalms" ? "Psalms" : book?.name}</span>
              <small>{Math.round(f * 100)}%</small>
            </div>
          ))}
        </div>
      }
    />
  );
}

/** Act 3: how far the verses started this year got, rung by rung. */
export function LadderCard({ model }: CardProps) {
  const { ladder } = model;
  const { reducedMotion } = useStage();
  const memo = ladder.rungs.find((r) => r.label === "Memorized")?.count ?? 0;
  const top = Math.max(1, ladder.started);
  return (
    <Two
      txt={
        <>
          <h2>
            You started {plural(ladder.started, "new verse")} and memorized{" "}
            {memo}
          </h2>
          <p className="sub">
            {ladder.avgDaysToMemorized === null
              ? ""
              : Math.round(ladder.avgDaysToMemorized) === 0
                ? "They usually went from first read to Memorized the same day. "
                : `It usually took about ${plural(Math.round(ladder.avgDaysToMemorized), "day")} from first read to Memorized. `}
            {ladder.stillLearning
              ? `${fmt(ladder.stillLearning)} ${ladder.stillLearning === 1 ? "is" : "are"} still in progress, heading into ${model.clock.year + 1}.`
              : ""}
          </p>
          <Foot />
        </>
      }
      vis={
        <div className={`lad${reducedMotion ? "" : " anim"}`}>
          {ladder.rungs.map((x, i) => (
            <div key={x.label}>
              <span>{x.label}</span>
              <i
                style={{
                  background: `var(--${x.tone})`,
                  width: `${((x.count / top) * 100).toFixed(1)}%`,
                  animationDelay: `${i * 0.12}s`,
                }}
              />
              <b>{x.count}</b>
            </div>
          ))}
        </div>
      }
    />
  );
}
