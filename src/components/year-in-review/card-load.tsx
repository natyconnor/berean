import type { ReactNode } from "react";
import { stop, useStage } from "./stage-api";

/** Soft bars where verse text will go. No words, no "Loading…". */
export function VersePlaceholder({ lines }: { lines: number }) {
  const { reducedMotion } = useStage();
  return (
    <div className={`ph${reducedMotion ? " still" : ""}`} aria-hidden>
      {Array.from({ length: lines }, (_, i) => (
        <i key={i} />
      ))}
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
    );
  }
  return <VersePlaceholder lines={placeholderLines} />;
}
