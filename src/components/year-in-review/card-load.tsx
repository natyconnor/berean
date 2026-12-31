import type { ReactNode } from "react";
import { stop, useStage } from "./stage-api";

const PAGE_VERSE_SHAPE =
  "In the beginning was the Word, and the Word was with God, and the Word was God. He was. ";

function PageVerseSizeHint({ lines }: { lines: number }) {
  return (
    <p className="ph-size">
      {Array.from({ length: lines }, (_, i) => (
        <span key={i}>{PAGE_VERSE_SHAPE}</span>
      ))}
    </p>
  );
}

/** Soft bars where verse text will go. No words, no "Loading…". */
export function VersePlaceholder({ lines }: { lines: number }) {
  const { reducedMotion } = useStage();
  return (
    <div className={`ph${reducedMotion ? " still" : ""}`} aria-hidden>
      <PageVerseSizeHint lines={lines} />
      <div className="ph-bars">
        {Array.from({ length: lines }, (_, i) => (
          <i key={i} />
        ))}
      </div>
    </div>
  );
}

/**
 * Placeholder, Retry, or the ready verse. Failed Retry keeps the same line
 * and button; a second press is ignored until the first attempt settles.
 */
export function VerseLoadBody({
  book,
  chapter,
  ready,
  failedLabel,
  placeholderLines,
  children,
}: {
  book: string;
  chapter: number;
  ready: boolean;
  failedLabel: string;
  placeholderLines: number;
  children: ReactNode;
}) {
  const { chapterLoad, retryChapter, reducedMotion } = useStage();
  const load = chapterLoad(book, chapter);
  if (ready) {
    return (
      <div className={reducedMotion ? undefined : "yir-in"}>{children}</div>
    );
  }
  if (load === "failed" || load === "retrying" || load === "ready") {
    return (
      <div className="load-fail">
        <PageVerseSizeHint lines={placeholderLines} />
        <div className="load-fail-copy">
          <p className="sub">{failedLabel}</p>
          <button
            type="button"
            className="btn"
            disabled={load === "retrying"}
            onClick={(e) => {
              stop(e);
              retryChapter(book, chapter);
            }}
          >
            Retry
          </button>
        </div>
      </div>
    );
  }
  return <VersePlaceholder lines={placeholderLines} />;
}
