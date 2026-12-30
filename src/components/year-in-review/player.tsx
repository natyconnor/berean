import { X } from "lucide-react";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from "react";
import { useMediaQuery } from "@/hooks/use-media-query";
import type { CardId } from "@/lib/year-in-review/cards";
import { STRENGTH_EXIT_MS } from "@/lib/year-in-review/learn-grid";
import type { YearInReviewModel } from "@/lib/year-in-review/model";
import { CARD_COMPONENTS } from "./card-registry";
import { StageContext, type ChapterLoad, type StageApi } from "./stage-api";
import { Tip, type TipHandle } from "./stage";

const INTERACTIVE =
  "button,textarea,input,canvas,a,label,.wall,.cal,.months,.sheet,.opts,.lanes,.cats";

/** Quiet × in the frame, outside `.host` so it never pages the deck. */
export function YearInReviewCloseButton({ onClose }: { onClose: () => void }) {
  return (
    <button
      type="button"
      className="close"
      aria-label="Close Year in Review"
      title="Close"
      onClick={onClose}
    >
      <X size={20} aria-hidden />
    </button>
  );
}

export function YearInReviewPlayer({
  model,
  initialCard,
  onCardChange,
  onClose,
  notice,
  sampleSwitcher,
  sample = false,
  chapterLoad = () => "ready",
  retryChapter = () => undefined,
}: {
  model: YearInReviewModel;
  sample?: boolean;
  initialCard?: string;
  onCardChange?: (id: CardId) => void;
  onClose: () => void;
  notice: string;
  sampleSwitcher?: ReactNode;
  chapterLoad?: (book: string, chapter: number) => ChapterLoad;
  retryChapter?: (book: string, chapter: number) => void;
}) {
  const frameRef = useRef<HTMLDivElement>(null);
  const tipRef = useRef<TipHandle>(null);
  const reducedMotion = useMediaQuery("(prefers-reduced-motion: reduce)");
  const visible = useMemo(
    () => model.cards.filter((c) => c.shown),
    [model.cards],
  );
  // An unknown `?card=` (including the retired Found poem) stays on Slide 1
  // until the person moves, then is left alone.
  const [currentId, setCurrentId] = useState<string | undefined>(initialCard);
  const [leaving, setLeaving] = useState(false);
  const leavingRef = useRef(false);
  const leaveTimer = useRef(0);
  const index = Math.max(
    0,
    visible.findIndex((c) => c.id === currentId),
  );
  const current = visible[index];

  useEffect(() => () => window.clearTimeout(leaveTimer.current), []);

  const go = (i: number) => {
    if (leavingRef.current) return;
    const next = visible[Math.max(0, Math.min(visible.length - 1, i))];
    // Next on the last card or Previous on the first: showing it again would
    // replay it and lose what was typed there.
    if (!next || next.id === current?.id) return;
    const holdExit =
      current?.id === "strength" && next.id !== "strength" && !reducedMotion;
    const commit = () => {
      tipRef.current?.hide();
      setCurrentId(next.id);
      onCardChange?.(next.id);
    };
    if (!holdExit) {
      commit();
      return;
    }
    leavingRef.current = true;
    setLeaving(true);
    tipRef.current?.hide();
    leaveTimer.current = window.setTimeout(() => {
      leavingRef.current = false;
      setLeaving(false);
      commit();
    }, STRENGTH_EXIT_MS);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t?.closest?.("textarea,input")) return;
      // Cmd+Left and Alt+Left are the browser's Back.
      if (e.metaKey || e.altKey || e.ctrlKey) return;
      if (e.key === "ArrowRight") {
        e.preventDefault();
        go(index + 1);
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        go(index - 1);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  });

  if (!current) return null;

  const api: StageApi = {
    tip: (e, content) => tipRef.current?.show(e, content),
    hideTip: () => tipRef.current?.hide(),
    reducedMotion,
    restart: () => go(0),
    next: () => go(index + 1),
    sample,
    notice,
    chapterLoad,
    retryChapter,
  };

  const onHostClick = (e: ReactMouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    if (target.closest(INTERACTIVE)) return;
    const r = frameRef.current?.getBoundingClientRect();
    if (!r) return;
    go(e.clientX - r.left < r.width / 3 ? index - 1 : index + 1);
  };

  const Comp = CARD_COMPONENTS[current.id];

  return (
    <StageContext.Provider value={api}>
      <div
        ref={frameRef}
        className={`frame${current.theme === "parch" ? " light" : ""}${sampleSwitcher ? " has-switcher" : ""}`}
      >
        <div className="prog" aria-hidden>
          {visible.map((c, k) => (
            <i
              key={c.id}
              className={`${k <= index ? "on" : ""}${k > 0 && c.act !== visible[k - 1]?.act ? " gap" : ""}`}
            />
          ))}
        </div>
        <YearInReviewCloseButton onClose={onClose} />
        <div className="host" aria-live="polite" onClick={onHostClick}>
          <div
            key={current.id}
            className={`card t-${current.theme}${leaving ? " leaving" : ""}`}
            data-card={current.id}
          >
            <Comp model={model} />
          </div>
        </div>
        <Tip ref={tipRef} frameRef={frameRef} />
        {sampleSwitcher}
      </div>
    </StageContext.Provider>
  );
}
