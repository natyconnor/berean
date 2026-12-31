import { useQuery } from "convex-helpers/react/cache";
import { useEffect, useRef, useState } from "react";
import { api } from "../../../convex/_generated/api";
import { readStorageItem, writeStorageItem } from "@/lib/browser-storage";
import { firstLetters, reciteHits } from "@/lib/year-in-review/recite";
import { MONTHS_LONG } from "@/lib/year-in-review/year-range";
import { VerseLoadBody } from "./card-load";
import {
  fmt,
  plural,
  stop,
  useEntered,
  useSize,
  useStage,
  type CardProps,
} from "./stage-api";
import { Solo, Two } from "./stage";

/**
 * In quote marks. Verse text often opens or closes with its own (“For God so
 * loved…), so those are dropped first.
 */
function quoted(text: string) {
  return `“${text.replace(/^[“"]|[”"]$/g, "")}”`;
}

/** Act 4: the word that showed up across their notes. */
export function WordCard({ model }: CardProps) {
  const word = model.word;
  if (!word) return null;
  return (
    <Two
      txt={
        <>
          <h2>Your word of the year</h2>
          <div className="word">{word.word}</div>
          <p className="sub">It came up in {plural(word.count, "note")}.</p>
        </>
      }
      vis={
        <div className="lanes one">
          <div className="lane">
            <h3>
              <b>{word.count}</b>
              {word.count === 1 ? "note" : "notes"}
            </h3>
            <ul>
              {word.examples.map((x, i) => (
                <li key={i}>
                  {quoted(x.text)}
                  <small>{x.meta}</small>
                </li>
              ))}
            </ul>
          </div>
        </div>
      }
    />
  );
}

/** The excerpt, with an ellipsis where a sentence was cut short. */
function excerptText(x: { excerpt: string; cutAfter: boolean }) {
  return x.cutAfter && !/[.!?”"]$/.test(x.excerpt)
    ? `${x.excerpt}…`
    : x.excerpt;
}

/**
 * Act 4: note of the year. One candidate is simply shown; with two or
 * three they pick one (or skip).
 */
export function LineCard({ model }: CardProps) {
  const { next } = useStage();
  const notes = model.noteOfYear;
  const only = notes.length === 1;
  const [chosen, setChosen] = useState<number | null>(only ? 0 : null);
  const pick = chosen === null ? null : notes[chosen];
  if (pick)
    return (
      <Solo>
        <p className="eyebrow">Your note of the year</p>
        <p className="quote">“{excerptText(pick)}”</p>
        <p className="meta">{pick.meta}</p>
        {only ? null : (
          <div className="acts">
            <button
              type="button"
              className="btn"
              onClick={(e) => {
                stop(e);
                setChosen(null);
              }}
            >
              Pick a different one
            </button>
          </div>
        )}
      </Solo>
    );
  return (
    <Two
      txt={
        <>
          <h2>Pick your note of the year</h2>
          <p className="sub">
            {notes.length === 2 ? "These two" : "These three"} stood out from
            everything you wrote.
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
        </>
      }
      vis={
        <div className="opts">
          {notes.map((x, i) => (
            <button
              type="button"
              className="opt"
              key={x.noteId + i}
              onClick={(e) => {
                stop(e);
                setChosen(i);
              }}
            >
              <q>{excerptText(x)}</q>
              <small>{x.meta}</small>
            </button>
          ))}
        </div>
      }
    />
  );
}

/** Finishes "your notes were …" for a month's depth. */
const depthWord = (d: number) =>
  d >= 0.6
    ? "focused on a few chapters"
    : d <= 0.4
      ? "spread across many chapters"
      : "somewhere in between";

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
  const memoryDays = model.memory.practiceDays;
  const writingDays = model.writingDays;
  const first = months[0];
  const last = months[months.length - 1];
  const l = 84;
  const r = 76;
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
    avg >= 0.5
      ? "Most months, your notes stayed in a few chapters"
      : "Most months, your notes moved around a lot";
  const stories: string[] = [];
  if (first && last && first !== last) {
    const a = depthWord(first.depth);
    const z = depthWord(last.depth);
    if (a !== z)
      stories.push(
        `In ${MONTHS_LONG[first.month]} your notes were ${a}. By ${MONTHS_LONG[last.month]} they were ${z}.`,
      );
  }
  if (m && memoryDays !== writingDays)
    stories.push(
      memoryDays > writingDays
        ? "You spent more days on Memory than on writing."
        : "You spent more days writing than on Memory.",
    );
  const story = stories.join(" ");
  return (
    <Two
      txt={
        <>
          <h2>{head}</h2>
          {story ? <p className="sub">{story}</p> : null}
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
                Spread out
              </text>
              <text x={W - r + 12} y={midY + 4} fill="var(--m)">
                Focused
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
      <p className="eyebrow">Your verse of the year</p>
      <VerseLoadBody
        book={v.book}
        chapter={v.chapter}
        ready={v.text !== null}
        failedLabel="Couldn't load this verse."
        placeholderLines={3}
      >
        <p className="verse">{v.text}</p>
      </VerseLoadBody>
      <p className="vref">{v.label}</p>
      <div className="chips">
        {v.evidence.map((e) => (
          <span key={e}>{e}</span>
        ))}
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
  const heading = rc.byHeart ? (
    <>
      {rc.fallback ? <p className="eyebrow">One you know by heart</p> : null}
      <h2>Can you still say {rc.label}?</h2>
    </>
  ) : (
    <h2>One more time, slowly</h2>
  );
  const words = (rc.text ?? "").replace(/\s+/g, " ").trim().split(" ");
  const body = !rc.byHeart ? (
    <>
      <p className="verse reveal">
        {words.map((w, i) => (
          <span key={i} style={{ animationDelay: `${(i * 0.3).toFixed(2)}s` }}>
            {w}{" "}
          </span>
        ))}
      </p>
      <p className="vref">{rc.label}</p>
    </>
  ) : (
    <ReciteFromMemory
      label={rc.label}
      text={rc.text ?? ""}
      words={words}
      typed={typed}
      setTyped={setTyped}
      letters={letters}
      setLetters={setLetters}
      hits={hits}
      setHits={setHits}
    />
  );
  return (
    <Solo>
      {heading}
      <VerseLoadBody
        book={rc.book}
        chapter={rc.chapter}
        ready={rc.text !== null}
        failedLabel="Couldn't load this verse."
        placeholderLines={4}
      >
        {body}
      </VerseLoadBody>
    </Solo>
  );
}

function ReciteFromMemory({
  label,
  text,
  words,
  typed,
  setTyped,
  letters,
  setLetters,
  hits,
  setHits,
}: {
  label: string;
  text: string;
  words: string[];
  typed: string;
  setTyped: (v: string) => void;
  letters: boolean;
  setLetters: (v: boolean | ((prev: boolean) => boolean)) => void;
  hits: Set<number> | null;
  setHits: (v: Set<number>) => void;
}) {
  const pct = hits ? Math.round((hits.size / words.length) * 100) : 0;
  const msg =
    pct >= 90
      ? "You’ve still got it."
      : pct >= 60
        ? "Most of it’s there."
        : "Some of it has slipped. A review would bring it back.";
  const opener = words
    .slice(0, 3)
    .join(" ")
    .replace(/[,;:.]$/, "");
  return (
    <>
      <p className="sub">Type it from memory.</p>
      <textarea
        aria-label={`Type ${label} from memory`}
        placeholder={`${opener}…`}
        value={typed}
        onChange={(e) => setTyped(e.target.value)}
        onClick={stop}
      />
      {letters ? <p className="fl">{firstLetters(text)}</p> : null}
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
    </>
  );
}

/**
 * Act 5: a letter to next year. Kept only in this browser, under the account
 * that wrote it, so someone else signing in here doesn't see it.
 *
 * Letters saved before the key had an account (`…-letter-<year>`) could be
 * anyone's, so they're never read. They're left in storage, not deleted:
 * it's the only copy.
 */
export function LetterCard({ model }: CardProps) {
  const { sample } = useStage();
  const userId = useQuery(api.users.getMe)?.id;
  const year = model.clock.year;
  const key = userId
    ? `berean:year-in-review-letter-${year}-${userId}${sample ? "-sample" : ""}`
    : null;
  // Remounted per key, so one account's text never carries over to another.
  return <LetterForm key={key} year={year} storageKey={key} />;
}

/** `storageKey` is null until the account is known; nothing can be typed yet. */
function LetterForm({
  year,
  storageKey,
}: {
  year: number;
  storageKey: string | null;
}) {
  const [text, setText] = useState(
    () => (storageKey && readStorageItem("local", storageKey)) ?? "",
  );
  const [status, setStatus] = useState("");
  return (
    <Solo>
      <h2>Your {year}, in your words</h2>
      <p className="sub">
        What has God been teaching you through His Word this year? Write a few
        lines to remember it by.
      </p>
      <textarea
        aria-label={`Your ${year}, in your words`}
        placeholder="This year I learned…"
        value={text}
        disabled={storageKey === null}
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
          disabled={storageKey === null}
          onClick={(e) => {
            stop(e);
            if (storageKey === null) return;
            const v = text.trim();
            if (!v) {
              setStatus("There’s nothing to save yet.");
              return;
            }
            setStatus(
              writeStorageItem("local", storageKey, v)
                ? "Saved in this browser."
                : "This browser couldn’t save your letter. Copy it somewhere safe before you leave.",
            );
          }}
        >
          Save
        </button>
      </div>
      {status ? <p className="sub">{status}</p> : null}
    </Solo>
  );
}

/** Act 5: closing tiles for only what they used. */
export function EndCard({ model }: CardProps) {
  const { restart, notice } = useStage();
  const t = model.totals;
  const tiles: [string, string][] = [];
  if (t.notes) tiles.push([fmt(t.notes), t.notes === 1 ? "note" : "notes"]);
  if (model.totals.booksTouched)
    tiles.push([
      fmt(t.booksTouched),
      t.booksTouched === 1 ? "book of the Bible" : "books of the Bible",
    ]);
  if (t.links)
    tiles.push([fmt(t.links), t.links === 1 ? "verse link" : "verse links"]);
  if (t.highlights)
    tiles.push([
      fmt(t.highlights),
      t.highlights === 1 ? "highlight" : "highlights",
    ]);
  if (t.memorized)
    tiles.push([
      fmt(t.memorized),
      t.memorized === 1 ? "verse memorized" : "verses memorized",
    ]);
  if (model.memory.streak.len > 1)
    tiles.push([fmt(model.memory.streak.len), "day streak"]);
  if (model.word) tiles.push([model.word.word, "word of the year"]);
  return (
    <Solo>
      <h2>Your {model.clock.year} in the Word</h2>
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
          Replay
        </button>
      </div>
      {notice ? <p className="esv-notice">{notice}</p> : null}
    </Solo>
  );
}
