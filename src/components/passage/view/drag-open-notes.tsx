import { useEffect, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import { useDragAutoScroll } from "@/hooks/use-drag-auto-scroll";
import { logInteraction } from "@/lib/dev-log";

const NO_VERSE_HOVER = () => undefined;

/** On each verse row; a note bubble inside it starts a drag-open from that verse. */
export const VERSE_ROW_ATTRIBUTE = "data-verse-row";
/** The note column of a verse row; the band covers only this column. */
export const NOTES_COLUMN_ATTRIBUTE = "data-notes-column";
const VERSE_NUMBER_ATTRIBUTE = "data-verse-number";
/** Collapsed note bubbles and pills (a click opens them). */
const NOTE_TRIGGER_SELECTOR = "[data-note-trigger]";

/** The rows being dragged across, drawn inside the passage container. */
interface Band {
  host: HTMLElement;
  top: number;
  height: number;
  left: number;
  width: number;
}

interface DragOpenNotesProps {
  /** The passage verses; the band is drawn inside it. */
  containerRef: RefObject<HTMLElement | null>;
  /** Scrolls when a drag nears its top or bottom edge. */
  viewportRef: RefObject<HTMLDivElement | null>;
  /** Off in focus mode (one group at a time) and during tours. */
  enabled: boolean;
  /** Open every note group from one verse to another (either order). */
  onOpenSpan: (fromVerse: number, toVerse: number) => void;
}

/** The verse whose note bubble was pressed, or null if it wasn't a bubble. */
function triggerVerse(
  container: HTMLElement | null,
  target: EventTarget | null,
): number | null {
  if (!container || !(target instanceof Element)) return null;
  if (!container.contains(target)) return null;
  if (!target.closest(NOTE_TRIGGER_SELECTOR)) return null;
  const row = target.closest(`[${VERSE_ROW_ATTRIBUTE}]`);
  const verse = Number(row?.getAttribute(VERSE_ROW_ATTRIBUTE));
  return Number.isInteger(verse) && verse > 0 ? verse : null;
}

function verseElements(container: HTMLElement): HTMLElement[] {
  return Array.from(
    container.querySelectorAll<HTMLElement>(`[${VERSE_NUMBER_ATTRIBUTE}]`),
  );
}

function verseOf(element: HTMLElement): number {
  return Number(element.getAttribute(VERSE_NUMBER_ATTRIBUTE));
}

/** The verse level with a screen y: the last verse whose top is above it. */
function verseAtY(container: HTMLElement, y: number): number | null {
  let found: number | null = null;
  for (const element of verseElements(container)) {
    const verse = verseOf(element);
    if (!Number.isInteger(verse)) continue;
    if (found === null || element.getBoundingClientRect().top <= y) {
      found = verse;
    }
  }
  return found;
}

/**
 * The note column across the rows a span covers, in the container's own
 * coordinates. It marks notes being picked, not verses (dragging across verse
 * text selects verses). Every row shares one column grid, so any row's note
 * column gives the sides.
 */
function bandForSpan(
  container: HTMLElement,
  fromVerse: number,
  toVerse: number,
): Band | null {
  const lo = Math.min(fromVerse, toVerse);
  const hi = Math.max(fromVerse, toVerse);
  let top = Infinity;
  let bottom = -Infinity;
  for (const element of verseElements(container)) {
    const verse = verseOf(element);
    if (verse < lo || verse > hi) continue;
    const box = (
      element.closest<HTMLElement>(`[${VERSE_ROW_ATTRIBUTE}]`) ?? element
    ).getBoundingClientRect();
    top = Math.min(top, box.top);
    bottom = Math.max(bottom, box.bottom);
  }
  if (!Number.isFinite(top)) return null;
  const origin = container.getBoundingClientRect();
  const column = container
    .querySelector(`[${NOTES_COLUMN_ATTRIBUTE}]`)
    ?.getBoundingClientRect();
  return {
    host: container,
    top: top - origin.top,
    height: bottom - top,
    left: column ? column.left - origin.left : 0,
    width: column ? column.width : origin.width,
  };
}

/**
 * Open many note groups by dragging from one collapsed bubble across others,
 * or by shift-clicking a bubble after opening one. On release everything
 * between the two verses opens, exactly as if each group were clicked.
 */
export function DragOpenNotes({
  containerRef,
  viewportRef,
  enabled,
  onOpenSpan,
}: DragOpenNotesProps) {
  const [band, setBand] = useState<Band | null>(null);
  useDragAutoScroll({
    viewportRef,
    isActive: band !== null,
    onPointerOverVerse: NO_VERSE_HOVER,
  });
  const onOpenSpanRef = useRef(onOpenSpan);
  useEffect(() => {
    onOpenSpanRef.current = onOpenSpan;
  }, [onOpenSpan]);
  /** Last bubble opened by a click or drag: where a shift-click spans from. */
  const lastOpenedVerseRef = useRef<number | null>(null);

  useEffect(() => {
    if (!enabled) return;

    let drag: {
      container: HTMLElement;
      from: number;
      to: number;
      active: boolean;
      y: number;
    } | null = null;

    const openSpan = (
      from: number,
      to: number,
      how: "drag" | "shift-click",
    ) => {
      logInteraction("notes", "note-groups-opened-together", {
        how,
        fromVerse: from,
        toVerse: to,
      });
      onOpenSpanRef.current(from, to);
      lastOpenedVerseRef.current = to;
    };

    const preventSelection = (event: Event) => event.preventDefault();

    // A drag ends with a click on whatever is under the pointer, which would
    // otherwise close what just opened (or open one bubble).
    const swallowNextClick = () => {
      const swallow = (event: MouseEvent) => {
        event.stopPropagation();
        event.preventDefault();
      };
      window.addEventListener("click", swallow, { capture: true, once: true });
      window.setTimeout(
        () => window.removeEventListener("click", swallow, { capture: true }),
        0,
      );
    };

    const endDrag = () => {
      drag = null;
      setBand(null);
      document.removeEventListener("mousemove", handleMouseMove);
      document.removeEventListener("mouseup", handleMouseUp);
      document.removeEventListener("selectstart", preventSelection);
      window.removeEventListener("scroll", handleScroll, true);
    };

    const track = (y: number) => {
      if (!drag) return;
      drag.y = y;
      const verse = verseAtY(drag.container, y);
      if (verse === null) return;
      if (!drag.active && verse !== drag.from) {
        drag.active = true;
        window.getSelection()?.removeAllRanges();
        document.addEventListener("selectstart", preventSelection);
      }
      drag.to = verse;
      if (drag.active) setBand(bandForSpan(drag.container, drag.from, verse));
    };

    function handleMouseMove(event: MouseEvent) {
      track(event.clientY);
    }

    // The passage scrolls under a still pointer while auto-scrolling.
    function handleScroll() {
      if (drag) track(drag.y);
    }

    function handleMouseUp() {
      if (drag?.active) {
        swallowNextClick();
        openSpan(drag.from, drag.to, "drag");
      }
      endDrag();
    }

    const handleMouseDown = (event: MouseEvent) => {
      if (event.button !== 0 || event.shiftKey || event.metaKey) return;
      if (event.ctrlKey || event.altKey) return;
      const container = containerRef.current;
      const from = triggerVerse(container, event.target);
      if (from === null || !container) return;
      drag = { container, from, to: from, active: false, y: event.clientY };
      document.addEventListener("mousemove", handleMouseMove);
      document.addEventListener("mouseup", handleMouseUp);
      window.addEventListener("scroll", handleScroll, true);
    };

    // Capture phase, so a shift-click spans instead of opening one bubble.
    const handleClick = (event: MouseEvent) => {
      const verse = triggerVerse(containerRef.current, event.target);
      if (verse === null) return;
      const from = lastOpenedVerseRef.current;
      lastOpenedVerseRef.current = verse;
      if (!event.shiftKey || from === null) return;
      event.stopPropagation();
      event.preventDefault();
      openSpan(from, verse, "shift-click");
    };

    document.addEventListener("mousedown", handleMouseDown);
    document.addEventListener("click", handleClick, true);
    return () => {
      document.removeEventListener("mousedown", handleMouseDown);
      document.removeEventListener("click", handleClick, true);
      endDrag();
    };
  }, [containerRef, enabled]);

  if (!band) return null;
  return createPortal(
    <div
      aria-hidden
      data-testid="drag-open-notes-band"
      className="pointer-events-none absolute z-40 -mx-1.5 rounded-lg bg-primary/5 ring-1 ring-primary/30 dark:bg-primary/10"
      style={{
        top: band.top,
        height: band.height,
        left: band.left,
        width: band.width + 12,
      }}
    />,
    band.host,
  );
}
