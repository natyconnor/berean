import {
  memo,
  useCallback,
  useEffect,
  useRef,
  useState,
  type RefObject,
} from "react";
import { motion, useReducedMotion } from "framer-motion";
import { ChevronUp, Heart, Plus } from "lucide-react";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import {
  splitSegmentsByHeadings,
  splitTextByHighlights,
  VERSE_ASIDE_ATTRIBUTE,
  type HighlightRange,
  type VerseHeadingAtOffset,
} from "@/lib/highlight-utils";
import { getHighlightColor } from "@/lib/highlight-colors";
import { READER_VERSE_TEXT_CLASS } from "@/lib/reader-typography";
import { formatVerseRef } from "@/lib/verse-ref-utils";
import {
  verseHeartLabels,
  type HeartMemoryCopy,
} from "@/lib/heart-memory-copy";
import { VERSE_EXPAND_TRANSITION } from "./note-animation-config";
import { UnheartMemorizingDialog } from "./unheart-memorizing-dialog";

export interface VerseSelectionState {
  isSelected: boolean;
  isInSelectionRange: boolean;
  isPassageSelection: boolean;
}

export interface VerseNoteIndicatorState {
  hasOwnNote: boolean;
  isPassageAnchor: boolean;
  isInPassageRange: boolean;
  /** Hollow ring: unfinished verse or range draft. Last in the ember column. */
  draftRing?: "verse" | "range" | null;
}

export interface VerseHoverState {
  isPassageRangeActive: boolean;
  isNoteBubbleHovered: boolean;
}

export interface VerseFocusState {
  isTarget: boolean;
}

export interface VerseInteractionHandlers {
  onAddNote: (verseNumber: number) => void;
  onMouseDown: (verseNumber: number) => void;
  onMouseEnter: (verseNumber: number) => void;
  onMouseLeave: () => void;
}

export interface PassageHeartControl {
  filled: boolean;
  /** `anchor` is the heart button, for a popover that points at it. */
  onToggle: (anchor: HTMLElement) => void;
  alwaysVisible?: boolean;
  /**
   * Mastery-ring fill fraction (0..1) drawn subtly around the heart to reflect
   * spaced-repetition progress. Absent/0 = no ring. See `masteryRingFraction`.
   */
  masteryFraction?: number;
  /** Unhearting would stop memorizing, so the heart asks first. */
  stopsMemorizing?: boolean;
  /** Names the verse in that confirm: "Psalm 1:5". */
  reference?: string;
  /**
   * Set when clicking the filled heart offers Memorize or Unheart instead of
   * unhearting; `unheart` unhearts it.
   */
  onOfferChoices?: (anchor: HTMLElement, unheart: () => void) => void;
  /** Set while the verse is in Memory: replaces "Heart Verse" / "Unheart". */
  memoryCopy?: HeartMemoryCopy;
  /** True while this heart's memorize popover is open. Keeps the tooltip closed. */
  nudgeOpen?: boolean;
}

interface VerseRowLeftProps {
  verseNumber: number;
  text: string;
  /** Section headings / speakers the ESV prints partway through this verse. */
  midHeadings?: VerseHeadingAtOffset[];
  selection: VerseSelectionState;
  noteIndicator: VerseNoteIndicatorState;
  hover: VerseHoverState;
  focus?: VerseFocusState;
  isExpanded?: boolean;
  onCollapseVerse?: (verseNumber: number) => void;
  highlights?: HighlightRange[];
  activeHighlightId?: string | null;
  verseTextRef?: RefObject<HTMLSpanElement | null>;
  onTextMouseUp?: () => void;
  onMarkClick?: (highlightId: string, rect: DOMRect) => void;
  forceAddButtonVisible?: boolean;
  /** Passage the verse belongs to, used to name the add-note button. */
  book?: string;
  chapter?: number;
  addNoteTourId?: string;
  rowTourId?: string;
  /** When set, shows a heart toggle (including when expanded, e.g. grouped passage). */
  passageHeart?: PassageHeartControl | null;
  /** When true, shows a red gradient to indicate this verse is in a hovered saved-passage range. */
  isInHoveredSavedPassage?: boolean;
  handlers: VerseInteractionHandlers;
  variant?: "default" | "groupedPassage";
  density?: "default" | "reading";
}

// Explicit pixel values for each expand state. Editing these two objects is the
// single place to tune the verse growing animation — no class swaps involved.
const COLLAPSED = {
  paddingTop: "0.5rem", // py-2
  paddingBottom: "0.5rem",
  paddingLeft: "0.75rem", // px-3
  paddingRight: "0.75rem",
  verseNumberFontSize: "0.75rem", // text-xs
  textFontSize: "1rem", // text-base
  verseNumberPaddingTop: "0.125rem", // pt-0.5
} as const;

const COLLAPSED_READING = {
  paddingTop: "0.625rem",
  paddingBottom: "0.625rem",
  paddingLeft: "0.75rem",
  paddingRight: "0.75rem",
  verseNumberFontSize: "0.8125rem", // ~13px, between text-xs and text-sm
  textFontSize: "1.1875rem", // ~19px, between text-lg and text-xl
  verseNumberPaddingTop: "0.1875rem",
} as const;

const EXPANDED = {
  paddingTop: "1.25rem", // py-5
  paddingBottom: "1.25rem",
  paddingLeft: "1.25rem", // px-5
  paddingRight: "1.25rem",
  verseNumberFontSize: "1rem", // text-base
  textFontSize: "1.5rem", // text-2xl
  verseNumberPaddingTop: "0.375rem", // pt-1.5
} as const;

const GROUPED_EXPANDED = {
  paddingTop: "0.625rem", // tighter vertical gap between grouped verses
  paddingBottom: "0.625rem",
  paddingLeft: "0.5rem",
  paddingRight: "1.25rem",
  verseNumberFontSize: "0.875rem", // text-sm
  textFontSize: "1.25rem", // text-xl — slightly smaller than solo expanded
  verseNumberPaddingTop: "0.25rem",
} as const;

function addNoteButtonName(
  verseNumber: number,
  book: string | undefined,
  chapter: number | undefined,
): string {
  if (book === undefined || chapter === undefined) return "Add a note";
  return `Add a note to ${formatVerseRef({
    book,
    chapter,
    startVerse: verseNumber,
    endVerse: verseNumber,
  })}`;
}

const HEART_BURST_SPARK_DEGREES = [0, 45, 90, 135, 180, 225, 270, 315] as const;
const HEART_BURST_SPARK_DISTANCE_PX = 22;

// Mastery ring geometry (in the SVG's 36-unit viewBox). Circumference is used
// to convert a 0..1 fill fraction into a stroke-dashoffset.
const MASTERY_RING_RADIUS = 15;
const MASTERY_RING_CIRCUMFERENCE = 2 * Math.PI * MASTERY_RING_RADIUS;

/** Progress ring drawn around a heart in its `currentColor`; `fraction` is 0..1. */
export function MasteryRing({
  fraction,
  className,
  progressClassName,
}: {
  fraction: number;
  className?: string;
  progressClassName?: string;
}) {
  const clamped = Math.max(0, Math.min(1, fraction));
  return (
    <svg
      viewBox="0 0 36 36"
      className={className}
      aria-hidden
      data-mastery-ring=""
    >
      <circle
        cx="18"
        cy="18"
        r={MASTERY_RING_RADIUS}
        fill="none"
        stroke="currentColor"
        strokeWidth={2.5}
        className="opacity-15"
      />
      {clamped > 0 ? (
        <circle
          cx="18"
          cy="18"
          r={MASTERY_RING_RADIUS}
          fill="none"
          stroke="currentColor"
          strokeWidth={2.5}
          strokeLinecap="round"
          className={cn("opacity-70", progressClassName)}
          strokeDasharray={MASTERY_RING_CIRCUMFERENCE}
          strokeDashoffset={MASTERY_RING_CIRCUMFERENCE * (1 - clamped)}
          transform="rotate(-90 18 18)"
          data-ring-progress=""
        />
      ) : null}
    </svg>
  );
}

export const PassageHeartAnimatedButton = memo(
  function PassageHeartAnimatedButton({
    passageHeart,
    shouldFlipTooltipBelow,
    alwaysVisible = false,
    size = "default",
  }: {
    passageHeart: PassageHeartControl;
    shouldFlipTooltipBelow: boolean;
    alwaysVisible?: boolean;
    size?: "default" | "large";
  }) {
    const reduceMotion = useReducedMotion();
    const buttonRef = useRef<HTMLButtonElement>(null);
    const [fxKey, setFxKey] = useState(0);
    const [playHeartAnim, setPlayHeartAnim] = useState(false);
    const [confirmUnheartOpen, setConfirmUnheartOpen] = useState(false);
    const [tooltipOpen, setTooltipOpen] = useState(false);
    const [optimisticFilled, setOptimisticFilled] = useState(
      passageHeart.filled,
    );
    // Track server value so we can reset optimistic state when it changes.
    // https://react.dev/learn/you-might-not-need-an-effect#adjusting-some-state-when-a-prop-changes
    const [prevServerFilled, setPrevServerFilled] = useState(
      passageHeart.filled,
    );
    if (passageHeart.filled !== prevServerFilled) {
      setPrevServerFilled(passageHeart.filled);
      setOptimisticFilled(passageHeart.filled);
    }

    const masteryFraction = Math.max(
      0,
      Math.min(1, passageHeart.masteryFraction ?? 0),
    );
    const showMasteryRing = optimisticFilled && masteryFraction > 0;
    const { memoryCopy } = passageHeart;
    const offerChoices =
      optimisticFilled && !passageHeart.stopsMemorizing
        ? passageHeart.onOfferChoices
        : undefined;
    const labels = verseHeartLabels(
      optimisticFilled,
      Boolean(offerChoices),
      memoryCopy,
    );
    const suppressTooltip =
      confirmUnheartOpen || playHeartAnim || Boolean(passageHeart.nudgeOpen);
    if (suppressTooltip && tooltipOpen) {
      setTooltipOpen(false);
    }

    return (
      <div
        className={cn(
          "relative flex w-full min-h-8 items-center justify-center overflow-visible transition-opacity",
          alwaysVisible || passageHeart.alwaysVisible || optimisticFilled
            ? "opacity-100"
            : "opacity-0 group-hover:opacity-100",
        )}
      >
        {fxKey > 0 && !reduceMotion ? (
          <span
            key={fxKey}
            className="pointer-events-none absolute inset-0 overflow-visible"
            aria-hidden
          >
            <span
              className="absolute rounded-full bg-red-500/65 dark:bg-red-400/60"
              style={{
                width: 40,
                height: 40,
                top: "50%",
                left: "50%",
                marginLeft: -20,
                marginTop: -20,
                animation:
                  "heart-burst-puff 0.55s cubic-bezier(0.22, 1, 0.36, 1) forwards",
              }}
            />
            {HEART_BURST_SPARK_DEGREES.map((deg, i) => {
              const r = (deg * Math.PI) / 180;
              const tx = Math.cos(r) * HEART_BURST_SPARK_DISTANCE_PX;
              const ty = Math.sin(r) * HEART_BURST_SPARK_DISTANCE_PX;
              return (
                <span
                  key={deg}
                  className="absolute rounded-full bg-red-500 dark:bg-red-400"
                  style={
                    {
                      width: 6,
                      height: 6,
                      top: "50%",
                      left: "50%",
                      marginLeft: -3,
                      marginTop: -3,
                      "--spark-tx": `${tx}px`,
                      "--spark-ty": `${ty}px`,
                      animation: `heart-burst-spark 0.45s cubic-bezier(0.22, 1, 0.36, 1) ${i * 0.025}s forwards`,
                    } as React.CSSProperties
                  }
                />
              );
            })}
          </span>
        ) : null}
        <Tooltip
          open={suppressTooltip ? false : tooltipOpen}
          onOpenChange={(open) => {
            if (suppressTooltip) return;
            setTooltipOpen(open);
          }}
        >
          <TooltipTrigger asChild>
            <motion.button
              ref={buttonRef}
              type="button"
              aria-label={labels.ariaLabel}
              aria-pressed={optimisticFilled}
              className={cn(
                "relative z-10 flex h-full min-h-9 min-w-9 items-center justify-center rounded px-2 hover:bg-primary/10",
                optimisticFilled &&
                  "text-red-500 dark:text-red-400 hover:text-red-600 dark:hover:text-red-300",
              )}
              onMouseDown={(e) => {
                e.preventDefault();
                e.stopPropagation();
              }}
              disabled={playHeartAnim}
              aria-busy={playHeartAnim}
              onClick={(e) => {
                e.stopPropagation();
                if (optimisticFilled && passageHeart.stopsMemorizing) {
                  setConfirmUnheartOpen(true);
                  return;
                }
                if (offerChoices) {
                  const anchor = e.currentTarget;
                  offerChoices(anchor, () => {
                    setOptimisticFilled(false);
                    passageHeart.onToggle(anchor);
                  });
                  return;
                }
                const nextFilled = !optimisticFilled;
                setOptimisticFilled(nextFilled);
                if (nextFilled && !reduceMotion) {
                  setFxKey((k) => k + 1);
                  setPlayHeartAnim(true);
                }
                passageHeart.onToggle(e.currentTarget);
              }}
              whileTap={
                reduceMotion
                  ? undefined
                  : {
                      scale: 0.92,
                      transition: { duration: 0.08, ease: [0.22, 1, 0.36, 1] },
                    }
              }
            >
              {showMasteryRing ? (
                <span
                  aria-hidden
                  className="pointer-events-none absolute inset-0 flex items-center justify-center"
                >
                  <MasteryRing
                    fraction={masteryFraction}
                    className={size === "large" ? "h-8 w-8" : "h-7 w-7"}
                  />
                </span>
              ) : null}
              <motion.span
                className="inline-flex"
                initial={false}
                animate={
                  playHeartAnim
                    ? {
                        y: [0, -6, -1.5, 0],
                        scale: [1, 1.12, 1.04, 1],
                      }
                    : { y: 0, scale: 1 }
                }
                transition={
                  playHeartAnim
                    ? {
                        duration: 0.45,
                        times: [0, 0.32, 0.62, 1],
                        ease: [0.22, 1, 0.36, 1],
                      }
                    : { duration: 0.15 }
                }
                onAnimationComplete={() => {
                  setPlayHeartAnim((p) => (p ? false : p));
                }}
              >
                <Heart
                  className={cn(
                    size === "large"
                      ? "h-[22px] w-[22px]"
                      : "h-[18px] w-[18px]",
                    optimisticFilled ? "fill-current" : "text-primary",
                  )}
                />
              </motion.span>
            </motion.button>
          </TooltipTrigger>
          <TooltipContent
            side={shouldFlipTooltipBelow ? "bottom" : "top"}
            className="max-w-64"
            collisionPadding={8}
          >
            {labels.tooltip}
          </TooltipContent>
        </Tooltip>
        {passageHeart.stopsMemorizing ? (
          <UnheartMemorizingDialog
            open={confirmUnheartOpen}
            onOpenChange={setConfirmUnheartOpen}
            reference={passageHeart.reference ?? "this verse"}
            onConfirm={() => {
              setOptimisticFilled(false);
              if (buttonRef.current) passageHeart.onToggle(buttonRef.current);
            }}
          />
        ) : null}
      </div>
    );
  },
);

export const VerseRowLeft = memo(function VerseRowLeft({
  verseNumber,
  text,
  midHeadings,
  selection,
  noteIndicator,
  hover,
  focus,
  isExpanded = false,
  onCollapseVerse,
  highlights,
  activeHighlightId = null,
  verseTextRef,
  onTextMouseUp,
  onMarkClick,
  forceAddButtonVisible = false,
  book,
  chapter,
  addNoteTourId,
  rowTourId,
  passageHeart = null,
  isInHoveredSavedPassage = false,
  handlers,
  variant = "default",
  density = "default",
}: VerseRowLeftProps) {
  const { isSelected, isInSelectionRange, isPassageSelection } = selection;
  const { hasOwnNote, isPassageAnchor, isInPassageRange, draftRing } =
    noteIndicator;
  const { isPassageRangeActive, isNoteBubbleHovered } = hover;
  const isFocusTarget = focus?.isTarget ?? false;
  const shouldFlipTooltipBelow = verseNumber <= 2;
  const addNoteLabel = addNoteButtonName(verseNumber, book, chapter);
  const { onAddNote, onMouseDown, onMouseEnter, onMouseLeave } = handlers;

  const glintRef = useRef<{ x: number; y: number } | null>(null);
  const [glintPos, setGlintPos] = useState<{ x: number; y: number } | null>(
    null,
  );
  const warmTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [isWarmed, setIsWarmed] = useState(false);

  const showGlint =
    !isFocusTarget &&
    !isNoteBubbleHovered &&
    !isPassageRangeActive &&
    (isExpanded || (!isSelected && !isInSelectionRange));

  const handleGlintMove = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (!showGlint) return;
      const rect = e.currentTarget.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      glintRef.current = { x, y };
      setGlintPos({ x, y });
    },
    [showGlint],
  );

  const handleGlintLeave = useCallback(() => {
    glintRef.current = null;
    setGlintPos(null);
  }, []);

  useEffect(() => {
    return () => {
      if (warmTimerRef.current) clearTimeout(warmTimerRef.current);
    };
  }, []);

  const sizes = isExpanded
    ? variant === "groupedPassage"
      ? GROUPED_EXPANDED
      : EXPANDED
    : density === "reading"
      ? COLLAPSED_READING
      : COLLAPSED;

  const segments =
    highlights && highlights.length > 0
      ? splitTextByHighlights(text, highlights)
      : null;

  const dragStateRef = useRef<{ startX: number; startY: number } | null>(null);

  const DRAG_THRESHOLD = 4;

  const contentParts =
    segments || (midHeadings && midHeadings.length > 0)
      ? splitSegmentsByHeadings(segments ?? [{ text }], midHeadings ?? [])
      : null;

  const renderHighlightedText = useCallback(
    (expanded: boolean) => {
      if (!contentParts) return text;
      return contentParts.map((part, i) => {
        if (part.kind === "heading") {
          const isSub = part.variant === "sub";
          return (
            <span
              key={i}
              {...{ [VERSE_ASIDE_ATTRIBUTE]: "" }}
              className={
                isSub
                  ? // Speaker labels / acrostics mid-verse — sit clear of poetry
                    "mt-[0.85em] mb-[0.35em] block pl-1 font-sans text-[0.95em] font-semibold tracking-tight text-foreground/90 not-italic"
                  : "mt-[1em] mb-[0.35em] block font-serif text-[1.125em] font-semibold tracking-tight text-foreground/90"
              }
            >
              {part.text}
            </span>
          );
        }
        const seg = part.segment;
        if (part.hidden) {
          return (
            <span key={i} className="hidden">
              {seg.text}
            </span>
          );
        }
        if (!seg.color) {
          return <span key={i}>{seg.text}</span>;
        }
        const colorDef = getHighlightColor(seg.color);
        const bgClass = expanded ? colorDef?.bg : colorDef?.bgSubtle;
        const isActiveHighlight =
          expanded &&
          seg.highlightId !== undefined &&
          seg.highlightId === activeHighlightId;
        return (
          <mark
            key={i}
            className={cn(
              "rounded-sm text-foreground",
              bgClass ?? "bg-yellow-200/70 dark:bg-yellow-400/30",
              expanded && onMarkClick
                ? cn(
                    "cursor-pointer px-1 py-0.5 rounded transition-all duration-150 hover:brightness-[1.08] hover:saturate-[1.4] hover:shadow-sm",
                    isActiveHighlight &&
                      "brightness-[1.08] saturate-[1.4] shadow-sm",
                  )
                : "px-px",
            )}
            onPointerDown={
              expanded && onMarkClick
                ? (e) => {
                    dragStateRef.current = {
                      startX: e.clientX,
                      startY: e.clientY,
                    };
                  }
                : undefined
            }
            onPointerUp={
              expanded && onMarkClick && seg.highlightId
                ? (e) => {
                    if (dragStateRef.current) {
                      const dx = e.clientX - dragStateRef.current.startX;
                      const dy = e.clientY - dragStateRef.current.startY;
                      if (Math.sqrt(dx * dx + dy * dy) <= DRAG_THRESHOLD) {
                        e.stopPropagation();
                        onMarkClick(
                          seg.highlightId!,
                          e.currentTarget.getBoundingClientRect(),
                        );
                      }
                      dragStateRef.current = null;
                    }
                  }
                : undefined
            }
          >
            {seg.text}
          </mark>
        );
      });
    },
    [activeHighlightId, contentParts, text, onMarkClick],
  );

  return (
    // No `layout` here — padding and font-size are driven by explicit `animate`
    // values so Framer Motion never needs to use scale-based projection to
    // correct this element's size, eliminating the "text zooms" artifact.
    <motion.div
      initial={
        variant === "groupedPassage"
          ? {
              paddingTop: COLLAPSED.paddingTop,
              paddingBottom: COLLAPSED.paddingBottom,
              paddingLeft: COLLAPSED.paddingLeft,
              paddingRight: COLLAPSED.paddingRight,
            }
          : undefined
      }
      animate={{
        paddingTop: sizes.paddingTop,
        paddingBottom: sizes.paddingBottom,
        paddingLeft: sizes.paddingLeft,
        paddingRight: sizes.paddingRight,
        y: isExpanded ? -3 : 0,
      }}
      transition={VERSE_EXPAND_TRANSITION}
      data-verse-number={verseNumber}
      {...(rowTourId ? { "data-tour-id": rowTourId } : {})}
      style={
        showGlint && glintPos
          ? ({ "--specular-x": `${glintPos.x}px` } as React.CSSProperties)
          : undefined
      }
      className={cn(
        "group relative h-full rounded-sm transition-[color,border-color,box-shadow] duration-200 ease-out",
        !isExpanded && "cl-verse-glint",
        isExpanded ? "cursor-text" : "min-h-10 select-none cursor-pointer",
        isSelected &&
          isPassageSelection &&
          !isExpanded &&
          "bg-amber-100/80 dark:bg-[var(--cl-passage-surface)] ring-1 ring-amber-400/40 dark:ring-[var(--cl-passage-line)]",
        isSelected &&
          !isPassageSelection &&
          !isExpanded &&
          "bg-primary/10 ring-1 ring-primary/20",
        isInSelectionRange &&
          !isSelected &&
          isPassageSelection &&
          "bg-amber-50/60 dark:bg-[var(--cl-passage-surface-soft)]",
        isInSelectionRange &&
          !isSelected &&
          !isPassageSelection &&
          "bg-primary/5",
        isFocusTarget &&
          "bg-sky-100/70 ring-1 ring-sky-400/40 dark:bg-sky-900/20 dark:ring-sky-500/40",
        isNoteBubbleHovered &&
          !isSelected &&
          !isInSelectionRange &&
          "bg-muted/70",
        isPassageRangeActive &&
          !isSelected &&
          !isInSelectionRange &&
          !isNoteBubbleHovered &&
          "bg-amber-50/60 dark:bg-[var(--cl-passage-surface-soft)]",
        !isSelected && !isInSelectionRange && !isExpanded && "hover:bg-muted",
        isExpanded &&
          variant !== "groupedPassage" &&
          "bg-primary/10 dark:bg-primary/15 rounded-lg cl-depth-2 cl-transition cl-flicker",
      )}
      onMouseDown={
        isExpanded
          ? undefined
          : (e) => {
              e.preventDefault();
              onMouseDown(verseNumber);
            }
      }
      onMouseUp={isExpanded ? onTextMouseUp : undefined}
      onMouseMove={handleGlintMove}
      onMouseEnter={() => {
        onMouseEnter(verseNumber);
        if (showGlint) {
          warmTimerRef.current = setTimeout(() => setIsWarmed(true), 800);
        }
      }}
      onMouseLeave={() => {
        onMouseLeave();
        handleGlintLeave();
        if (warmTimerRef.current) {
          clearTimeout(warmTimerRef.current);
          warmTimerRef.current = null;
        }
        setIsWarmed(false);
      }}
    >
      {showGlint && (
        <>
          <div
            className="absolute inset-0 pointer-events-none rounded-[inherit] overflow-hidden"
            style={{
              backgroundImage: glintPos
                ? `radial-gradient(ellipse ${isExpanded ? "360px 240px" : "220px 140px"} at ${glintPos.x}px ${glintPos.y}px, var(--cl-glint), transparent 70%)`
                : undefined,
              opacity: glintPos ? 1 : 0,
              transition: glintPos
                ? "opacity 150ms ease-out"
                : "opacity 200ms ease-out",
            }}
          />
          <div
            className="absolute inset-0 pointer-events-none rounded-[inherit] overflow-hidden"
            style={{
              backgroundImage: glintPos
                ? `radial-gradient(ellipse ${isExpanded ? "500px 340px" : "320px 210px"} at ${glintPos.x}px ${glintPos.y}px, var(--cl-glint-warm), transparent 70%)`
                : undefined,
              opacity: isWarmed ? 1 : 0,
              transition: "opacity 2.5s ease-out",
            }}
          />
        </>
      )}
      {!isExpanded && (
        <div
          className="cl-verse-specular-strip rounded-[inherit]"
          aria-hidden
        />
      )}
      <div
        className={cn(
          "absolute left-0 top-0 bottom-0 w-28 pointer-events-none rounded-l-sm bg-gradient-to-r from-red-500/[0.12] to-transparent dark:from-red-400/10 transition-opacity duration-300 ease-out",
          isInHoveredSavedPassage ? "opacity-100" : "opacity-0",
        )}
        aria-hidden
      />
      <div className="relative z-10 flex h-full items-center">
        <div className="flex w-full gap-2">
          <motion.span
            animate={{ paddingTop: sizes.verseNumberPaddingTop }}
            transition={VERSE_EXPAND_TRANSITION}
            className={cn(
              "flex flex-col items-start shrink-0 select-none overflow-visible",
              passageHeart && "w-9",
            )}
          >
            {isExpanded && onCollapseVerse ? (
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    className="group/collapse flex items-start gap-1 shrink-0 select-none cursor-pointer rounded px-0.5 -mx-0.5 hover:bg-muted transition-colors"
                    onClick={(e) => {
                      e.stopPropagation();
                      onCollapseVerse(verseNumber);
                    }}
                  >
                    <span
                      style={{
                        fontSize: sizes.verseNumberFontSize,
                        transition:
                          "font-size 0.28s cubic-bezier(0.22, 1, 0.36, 1)",
                      }}
                      className="font-semibold text-muted-foreground tabular-nums min-w-6 text-right"
                    >
                      {verseNumber}
                    </span>
                    <span className="mt-1 flex min-w-[6px] flex-col items-center gap-0.5">
                      <ChevronUp className="h-3 w-3 text-muted-foreground opacity-0 group-hover/collapse:opacity-100 transition-opacity" />
                    </span>
                  </button>
                </TooltipTrigger>
                <TooltipContent side="left">Collapse</TooltipContent>
              </Tooltip>
            ) : (
              <span className="flex items-start gap-1">
                <span
                  style={{
                    fontSize: sizes.verseNumberFontSize,
                    transition:
                      "font-size 0.28s cubic-bezier(0.22, 1, 0.36, 1)",
                  }}
                  className="font-semibold text-muted-foreground tabular-nums min-w-6 text-right"
                >
                  {verseNumber}
                </span>
                <span className="mt-1 flex min-w-[6px] flex-col items-center gap-0.5">
                  {hasOwnNote && (
                    <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-primary/60 cl-ember-single" />
                  )}
                  {isPassageAnchor && (
                    <span className="h-1.5 w-1.5 shrink-0 rounded-sm bg-amber-400/80 dark:bg-[var(--cl-passage-ink)] cl-ember-passage" />
                  )}
                  {isInPassageRange && !isPassageAnchor && (
                    <span className="mt-0.5 h-0.5 w-2 shrink-0 rounded bg-amber-300/70 dark:bg-[var(--cl-passage-ink-dim)] cl-ember-range" />
                  )}
                  {draftRing === "verse" && (
                    <span
                      aria-hidden
                      className="h-1.5 w-1.5 shrink-0 rounded-full border-[1.5px] border-primary"
                    />
                  )}
                  {draftRing === "range" && (
                    <span
                      aria-hidden
                      className="h-1.5 w-1.5 shrink-0 rounded-full border-[1.5px] border-amber-500 dark:border-[var(--cl-passage-ink)]"
                    />
                  )}
                  {draftRing ? (
                    <span className="sr-only">Unfinished draft</span>
                  ) : null}
                </span>
              </span>
            )}
            {passageHeart && (
              <PassageHeartAnimatedButton
                passageHeart={passageHeart}
                shouldFlipTooltipBelow={shouldFlipTooltipBelow}
              />
            )}
          </motion.span>
          <div className="relative flex-1 min-w-0">
            {/* Collapsed copy — drives layout when not expanded */}
            <span
              aria-hidden={isExpanded}
              style={{
                fontSize: (density === "reading"
                  ? COLLAPSED_READING
                  : COLLAPSED
                ).textFontSize,
                opacity: isExpanded ? 0 : 1,
                pointerEvents: isExpanded ? "none" : undefined,
                transition: "opacity 0.28s cubic-bezier(0.22, 1, 0.36, 1)",
                ...(isExpanded
                  ? { position: "absolute" as const, top: 0, left: 0, right: 0 }
                  : {}),
              }}
              className={READER_VERSE_TEXT_CLASS}
            >
              {renderHighlightedText(false)}
            </span>

            {/* Expanded copy — drives layout when expanded; owns verseTextRef for HighlightToolbar */}
            <span
              ref={verseTextRef}
              aria-hidden={!isExpanded}
              style={{
                fontSize: (variant === "groupedPassage"
                  ? GROUPED_EXPANDED
                  : EXPANDED
                ).textFontSize,
                opacity: isExpanded ? 1 : 0,
                pointerEvents: isExpanded ? undefined : "none",
                transition: "opacity 0.28s cubic-bezier(0.22, 1, 0.36, 1)",
                ...(!isExpanded
                  ? { position: "absolute" as const, top: 0, left: 0, right: 0 }
                  : {}),
              }}
              className={READER_VERSE_TEXT_CLASS}
            >
              {renderHighlightedText(isExpanded)}
            </span>
          </div>
          {!isExpanded && (
            <div
              className={cn(
                "ml-3 flex min-w-8 shrink-0 self-stretch items-center justify-end transition-opacity",
                forceAddButtonVisible
                  ? "opacity-100"
                  : "opacity-0 group-hover:opacity-100",
              )}
            >
              <div className="flex h-full min-w-8 items-center justify-center">
                <Tooltip>
                  <TooltipTrigger asChild>
                    <button
                      type="button"
                      aria-label={addNoteLabel}
                      className="flex h-full min-h-9 w-full min-w-9 items-center justify-center rounded px-2 hover:bg-primary/10"
                      onMouseDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        onAddNote(verseNumber);
                      }}
                      {...(addNoteTourId
                        ? { "data-tour-id": addNoteTourId }
                        : {})}
                    >
                      <Plus className="h-[18px] w-[18px] text-primary" />
                    </button>
                  </TooltipTrigger>
                  <TooltipContent
                    side={shouldFlipTooltipBelow ? "bottom" : "top"}
                  >
                    {addNoteLabel}
                  </TooltipContent>
                </Tooltip>
              </div>
            </div>
          )}
        </div>
      </div>
    </motion.div>
  );
});
