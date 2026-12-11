import { useEffect, useRef, useState } from "react";
import { readStorageItem, writeStorageItem } from "@/lib/browser-storage";
import { firstLetters, reciteHits } from "@/lib/year-in-review/recite";
import { MONTHS_LONG } from "@/lib/year-in-review/year-range";
import {
  fmt,
  plural,
  stop,
  useEntered,
  useSize,
  useStage,
  type CardProps,
} from "./stage-api";
import { Foot, ShareButton, Solo, Two } from "./stage";

function joinAnd(parts: string[]) {
  if (parts.length < 2) return parts.join("");
  return `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
}

/** Act 4: the word that showed up across their notes, highlights and verses. */
export function WordCard({ model }: CardProps) {
  const word = model.word;
  if (!word) return null;
  const lanes = (
    [
      ["notes", "note", "notes"],
      ["highlights", "highlight", "highlights"],
      ["verses", "memorized verse", "memorized verses"],
    ] as const
  ).filter(([k]) => word.counts[k] > 0);
  const counted = lanes.map(([k, one, many]) =>
    plural(word.counts[k], one, many),
  );
  return (
    <Two
      txt={
        <>
          <h2>One word kept showing up.</h2>
          <div className="word">{word.word}</div>
          <p className="sub">
            It turned up in {joinAnd(counted)}, more than any other word across
            them. Each one counts once, however many times the word appears in
            it.
          </p>
          <Foot />
        </>
      }
      vis={
        <div className={`lanes${lanes.length === 2 ? " two" : ""}`}>
          {lanes.map(([k, one, many]) => (
            <div className="lane" key={k}>
              <h3>
                <b>{word.counts[k]}</b>
                {word.counts[k] === 1 ? one : many}
              </h3>
              <ul>
                {word.examples[k].map((x, i) => (
                  <li key={i}>
                    {k === "verses" ? x.text : `“${x.text}”`}
                    <small>{x.meta}</small>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      }
    />
  );
}

/** Act 4: up to three lines from their notes; they pick one or skip. */
export function LineCard({ model }: CardProps) {
  const { next } = useStage();
  const [chosen, setChosen] = useState<number | null>(null);
  const pick = chosen === null ? null : model.lines[chosen];
  if (pick)
    return (
      <Solo>
        <p className="quote">“{pick.sentence}”</p>
        <p className="meta">{pick.meta}</p>
        <div className="acts">
          <button
            type="button"
            className="btn"
            onClick={(e) => {
              stop(e);
              setChosen(null);
            }}
          >
            Choose another
          </button>
          <ShareButton />
        </div>
        <p className="sub">
          Only you see your notes unless you share this card.
        </p>
      </Solo>
    );
  return (
    <Two
      txt={
        <>
          <h2>
            {model.lines.length === 1
              ? "Does this say it best?"
              : "Which of these says it best?"}
          </h2>
          <p className="sub">
            {model.lines.length === 1
              ? "A line"
              : `${model.lines.length === 2 ? "Two" : "Three"} lines`}{" "}
            from your notes about {model.word?.word}. Pick the one that’s most
            yours, or skip.
          </p>
          <div className="acts">
            <button
              type="button"
              className="btn"
              onClick={(e) => {
                stop(e);
                next();
              }}
            >
              Skip
            </button>
          </div>
          <Foot />
        </>
      }
      vis={
        <div className="opts">
          {model.lines.map((x, i) => (
            <button
              type="button"
              className="opt"
              key={x.noteId + i}
              onClick={(e) => {
                stop(e);
                setChosen(i);
              }}
            >
              <q>{x.sentence}</q>
              <small>{x.meta}</small>
            </button>
          ))}
        </div>
      }
    />
  );
}

const depthWord = (d: number) =>
  d >= 0.6 ? "deep" : d <= 0.4 ? "wide" : "between wide and deep";

/**
 * Act 4: each month as a dot, wide (spread across chapters) to deep (a few
 * chapters). Up-down is the share of days given to Memory, when used.
 */
export function CompassCard({ model }: CardProps) {
  const months = model.compass;
  const m = model.usesMemory;
  const { tip, hideTip, reducedMotion } = useStage();
  const entered = useEntered();
  const [ref, { w: W, h: H }] = useSize<HTMLDivElement>();
  const trail = useRef<SVGPathElement>(null);
  const [len, setLen] = useState(0);
  useEffect(() => {
    if (trail.current) setLen(trail.current.getTotalLength());
  }, [W, H]);
  if (months.length === 0) return null;
  const avg = months.reduce((s, x) => s + x.depth, 0) / months.length;
  const mem = months.reduce((s, x) => s + x.memoryShare, 0) / months.length;
  const first = months[0];
  const last = months[months.length - 1];
  const l = 60;
  const r = 70;
  const t = 30;
  const b = 40;
  const X = (v: number) => l + v * (W - l - r);
  const midY = m ? (t + H - b) / 2 : H / 2;
  // Up-down is relative to their own year: the middle line is halfway
  // between their most-writing and most-memorizing months. (Daily Memory
  // users sit near 100% every month, which would pin every dot to the top.)
  const shares = months.map((x) => x.memoryShare);
  const lo = Math.min(...shares);
  const hi = Math.max(...shares);
  const span = Math.max(0.2, hi - lo);
  const rel = (v: number) => 0.5 + ((v - (lo + hi) / 2) / span) * 0.85;
  const Y = (v: number) => (m ? t + (1 - rel(v)) * (H - t - b) : midY);
  const pts = months.map((x) => [X(x.depth), Y(x.memoryShare)] as const);
  const head =
    avg >= 0.5 ? "You went deep, not wide." : "You read wide, not deep.";
  let story = "";
  if (first && last && first !== last) {
    const a = depthWord(first.depth);
    const z = depthWord(last.depth);
    story =
      a === z
        ? `You stayed ${a === "between wide and deep" ? "balanced" : a} from ${MONTHS_LONG[first.month]} to ${MONTHS_LONG[last.month]}`
        : `You started the year ${a}, and by ${MONTHS_LONG[last.month]} you were ${z}`;
    if (m)
      story +=
        mem > 0.5
          ? ", and gave more of your days to Memory than to writing"
          : ", and gave more of your days to writing than to Memory";
    story += ".";
  }
  return (
    <Two
      txt={
        <>
          <h2>{head}</h2>
          <p className="sub">
            Deep means most of a month’s notes sat in a few chapters; wide means
            they spread across many.{" "}
            {m
              ? "Higher means more of that month’s days went to Memory than usual for you. "
              : ""}
            Each dot is a month.
          </p>
          {story ? <p className="sub">{story}</p> : null}
          <Foot>Hover a month to see its numbers.</Foot>
        </>
      }
      vis={
        <div className="fig" ref={ref}>
          {W > 0 && H > 0 ? (
            <svg
              role="img"
              aria-label="Your months plotted from wide to deep"
              onMouseLeave={hideTip}
            >
              <line
                x1={l}
                x2={W - r}
                y1={midY}
                y2={midY}
                stroke="color-mix(in srgb,var(--i) 20%,transparent)"
              />
              {m ? (
                <>
                  <line
                    x1={(l + W - r) / 2}
                    x2={(l + W - r) / 2}
                    y1={t}
                    y2={H - b}
                    stroke="color-mix(in srgb,var(--i) 20%,transparent)"
                  />
                  <text
                    x={(l + W - r) / 2}
                    y={t - 12}
                    textAnchor="middle"
                    fill="var(--m)"
                  >
                    More memorizing
                  </text>
                  <text
                    x={(l + W - r) / 2}
                    y={H - b + 24}
                    textAnchor="middle"
                    fill="var(--m)"
                  >
                    More writing
                  </text>
                </>
              ) : null}
              <text x={l - 12} y={midY + 4} textAnchor="end" fill="var(--m)">
                Wide
              </text>
              <text x={W - r + 12} y={midY + 4} fill="var(--m)">
                Deep
              </text>
              <path
                ref={trail}
                d={`M${pts.map((q) => `${q[0].toFixed(1)} ${q[1].toFixed(1)}`).join("L")}`}
                fill="none"
                stroke="var(--a2)"
                strokeWidth={2}
                strokeLinejoin="round"
                style={
                  len && !reducedMotion
                    ? {
                        strokeDasharray: len,
                        strokeDashoffset: entered ? 0 : len,
                        transition: "stroke-dashoffset 1.8s ease-out",
                      }
                    : undefined
                }
              />
              {months.map((x, i) => {
                const q = pts[i];
                if (!q) return null;
                const isLast = i === months.length - 1;
                return (
                  <g key={x.month}>
                    <circle
                      cx={q[0]}
                      cy={q[1]}
                      r={isLast ? 10 : 6}
                      fill={isLast ? "var(--a)" : "var(--a2)"}
                      stroke="var(--g)"
                      strokeWidth={2}
                      onMouseMove={(e) =>
                        tip(
                          e,
                          <>
                            <b>{MONTHS_LONG[x.month]}</b>
                            <br />
                            {plural(x.notes, "note")} across{" "}
                            {plural(x.chapters, "chapter")}
                            {m ? (
                              <>
                                <br />
                                {plural(x.memoryDays, "day")} in Memory,{" "}
                                {plural(x.writingDays, "day")} writing
                              </>
                            ) : null}
                          </>,
                        )
                      }
                    />
                    {i === 0 || isLast ? (
                      <text
                        x={q[0] + (isLast ? 16 : 12)}
                        y={q[1] + (isLast ? 24 : 18)}
                        fill="var(--i)"
                        fontWeight={500}
                      >
                        {MONTHS_LONG[x.month]}
                      </text>
                    ) : null}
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

/** Act 4: the verse with the most kinds of activity. */
export function VerseCard({ model }: CardProps) {
  const v = model.verse;
  if (!v) return null;
  return (
    <Solo>
      {v.text ? <p className="verse">{v.text}</p> : null}
      <p className="vref">{v.label} · your verse of the year</p>
      <div className="chips">
        {v.evidence.map((e) => (
          <span key={e}>{e}</span>
        ))}
      </div>
      <div className="acts" style={{ marginTop: 8 }}>
        <ShareButton />
      </div>
    </Solo>
  );
}

/**
 * Act 5: say the verse once more. Checked in the browser only; nothing is
 * saved and no schedule changes. Non-Memory users watch it appear.
 */
export function ReciteCard({ model }: CardProps) {
  const rc = model.recite;
  const [typed, setTyped] = useState("");
  const [letters, setLetters] = useState(false);
  const [hits, setHits] = useState<Set<number> | null>(null);
  if (!rc) return null;
  const words = rc.text.replace(/\s+/g, " ").trim().split(" ");
  if (!rc.byHeart)
    return (
      <Solo>
        <h2>Read it once more, slowly.</h2>
        <p className="verse reveal">
          {words.map((w, i) => (
            <span
              key={i}
              style={{ animationDelay: `${(i * 0.3).toFixed(2)}s` }}
            >
              {w}{" "}
            </span>
          ))}
        </p>
        <p className="vref">{rc.label}</p>
      </Solo>
    );
  const pct = hits ? Math.round((hits.size / words.length) * 100) : 0;
  const msg =
    pct >= 90
      ? "Word for word. You still have it."
      : pct >= 60
        ? "Nearly all there. You still have it."
        : "It’s still in there. A refresher would bring it right back.";
  const opener = words
    .slice(0, 3)
    .join(" ")
    .replace(/[,;:.]$/, "");
  return (
    <Solo>
      <h2>Say it once more.</h2>
      <p className="sub">
        {rc.label}, from memory. Just for you. It’s checked here on your screen
        and won’t change your schedule.
      </p>
      <textarea
        aria-label={`Type ${rc.label} from memory`}
        placeholder={`${opener}…`}
        value={typed}
        onChange={(e) => setTyped(e.target.value)}
        onClick={stop}
      />
      {letters ? <p className="fl">{firstLetters(rc.text)}</p> : null}
      <div className="acts">
        <button
          type="button"
          className="btn pri"
          onClick={(e) => {
            stop(e);
            setHits(reciteHits(words, typed.split(/\s+/)));
          }}
        >
          Check
        </button>
        <button
          type="button"
          className="btn"
          aria-pressed={letters}
          onClick={(e) => {
            stop(e);
            setLetters((v) => !v);
          }}
        >
          First letters
        </button>
      </div>
      {hits ? (
        <div>
          <p className="res">
            {words.map((w, k) => (
              <span key={k}>{hits.has(k) ? w : <s>{w}</s>} </span>
            ))}
          </p>
          <p className="sub" style={{ marginTop: 8 }}>
            <b style={{ color: "var(--a)" }}>{pct}%</b> · {msg}
          </p>
        </div>
      ) : null}
    </Solo>
  );
}

/**
 * Act 5: a letter to next year. Kept in this browser only for the preview;
 * saving it as a note on the verse of the year comes later.
 */
export function LetterCard({ model }: CardProps) {
  const { sample } = useStage();
  const key = `berean:year-in-review-letter-${model.clock.year}${sample ? "-sample" : ""}`;
  const [text, setText] = useState(() => readStorageItem("local", key) ?? "");
  const [status, setStatus] = useState("");
  return (
    <Solo>
      <h2>A letter to next year</h2>
      <p className="sub">
        What did God teach you this year? Write a few lines for December{" "}
        {model.clock.year + 1}.
      </p>
      <textarea
        aria-label="Letter to next year"
        placeholder="This year I learned…"
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setStatus("");
        }}
        onClick={stop}
      />
      <div className="acts">
        <button
          type="button"
          className="btn pri"
          onClick={(e) => {
            stop(e);
            const v = text.trim();
            if (!v) {
              setStatus("Write a line or two first, or just go on to skip.");
              return;
            }
            writeStorageItem("local", key, v);
            setStatus("Saved in this browser.");
          }}
        >
          Save letter
        </button>
      </div>
      <p className="sub">
        {status ? `${status} ` : ""}For this preview the letter stays in this
        browser only. Saving it as a note, so next year opens with it, comes
        later.
      </p>
    </Solo>
  );
}

/** Act 5: closing tiles for only what they used. */
export function EndCard({ model }: CardProps) {
  const { restart, toast } = useStage();
  const t = model.totals;
  const tiles: [string, string][] = [];
  if (t.notes) tiles.push([fmt(t.notes), t.notes === 1 ? "note" : "notes"]);
  if (model.totals.booksTouched)
    tiles.push([fmt(t.booksTouched), "books of the Bible"]);
  if (t.links)
    tiles.push([fmt(t.links), t.links === 1 ? "connection" : "connections"]);
  if (t.highlights)
    tiles.push([
      fmt(t.highlights),
      t.highlights === 1 ? "highlight" : "highlights",
    ]);
  if (t.memorized)
    tiles.push([
      fmt(t.memorized),
      t.memorized === 1 ? "verse by heart" : "verses by heart",
    ]);
  if (model.memory.streak.len > 1)
    tiles.push([fmt(model.memory.streak.len), "day streak"]);
  if (model.word) tiles.push([model.word.word, "word of the year"]);
  return (
    <Solo>
      <h2>That was your {model.clock.year}.</h2>
      <div className="tiles">
        {tiles.map(([b, s]) => (
          <div key={s}>
            <b>{b}</b>
            <span>{s}</span>
          </div>
        ))}
      </div>
      {model.verse ? (
        <p className="vref">{model.verse.label} · your verse of the year</p>
      ) : null}
      <div className="acts">
        <button
          type="button"
          className="btn"
          onClick={(e) => {
            stop(e);
            restart();
          }}
        >
          Watch again
        </button>
        <button
          type="button"
          className="btn pri"
          onClick={(e) => {
            stop(e);
            toast("Exports this card as an image");
          }}
        >
          Share your year
        </button>
      </div>
    </Solo>
  );
}
