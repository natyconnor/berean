import { X } from "lucide-react";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from "react";
import type { CardId } from "@/lib/year-in-review/cards";
import { STRENGTH_EXIT_MS } from "@/lib/year-in-review/learn-grid";
import type { YearInReviewModel } from "@/lib/year-in-review/model";
import { CARD_COMPONENTS } from "./card-registry";
import { StageContext, type StageApi } from "./stage-api";
import { Tip, Toast, type TipHandle, type ToastHandle } from "./stage";

const INTERACTIVE =
  "button,textarea,input,canvas,a,label,.poembox,.wall,.cal,.months,.sheet,.opts,.lanes,.cats";

function useReducedMotion(): boolean {
  const [rm, setRm] = useState(
    () =>
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const on = () => setRm(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return rm;
}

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
}: {
  model: YearInReviewModel;
  sample?: boolean;
  initialCard?: string;
  onCardChange?: (id: CardId) => void;
  onClose: () => void;
  notice: string;
  sampleSwitcher?: ReactNode;
}) {
  const frameRef = useRef<HTMLDivElement>(null);
  const tipRef = useRef<TipHandle>(null);
  const toastRef = useRef<ToastHandle>(null);
  const reducedMotion = useReducedMotion();
  const visible = useMemo(
    () => model.cards.filter((c) => c.shown),
    [model.cards],
  );
  // The linked card may join the deck later (cards that quote Bible text wait
  // for it), so keep asking for it until the person moves on their own.
  // Until then the deck shows its first card.
  const [currentId, setCurrentId] = useState<string | undefined>(initialCard);
  const [visit, setVisit] = useState(0);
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
    if (!next) return;
    const holdExit =
      current?.id === "strength" && next.id !== "strength" && !reducedMotion;
    const commit = () => {
      tipRef.current?.hide();
      setCurrentId(next.id);
      setVisit((v) => v + 1);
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
    toast: (m) => toastRef.current?.show(m),
    reducedMotion,
    anim: !reducedMotion,
    card: current,
    restart: () => go(0),
    next: () => go(index + 1),
    sample,
    notice,
  };

  const onHostClick = (e: ReactMouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    if (target.closest(INTERACTIVE)) return;
    const r = frameRef.current?.getBoundingClientRect();
    if (!r) return;
    go(e.clientX - r.left < r.width / 3 ? index - 1 : index + 1);
  };

  const Comp = current ? CARD_COMPONENTS[current.id] : null;

  return (
    <StageContext.Provider value={api}>
      <div
        ref={frameRef}
        className={`frame${current?.theme === "parch" ? " light" : ""}${sampleSwitcher ? " has-switcher" : ""}`}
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
          {current && Comp ? (
            <div
              key={`${current.id}-${visit}`}
              className={`card t-${current.theme}${leaving ? " leaving" : ""}`}
              data-card={current.id}
            >
              <Comp model={model} />
            </div>
          ) : null}
        </div>
        <Tip ref={tipRef} frameRef={frameRef} />
        <Toast ref={toastRef} />
        {sampleSwitcher}
      </div>
    </StageContext.Provider>
  );
}
