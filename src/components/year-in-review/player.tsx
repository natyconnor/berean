import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
} from "react";
import { ACTS, type CardId } from "@/lib/year-in-review/cards";
import type { CardStatus, YirModel } from "@/lib/year-in-review/model";
import { CARD_COMPONENTS } from "./card-registry";
import { CardNotes } from "./card-notes";
import { StageContext, type StageApi } from "./stage-api";
import { Tip, Toast, type TipHandle, type ToastHandle } from "./stage";

const INTERACTIVE =
  "button,textarea,input,canvas,a,label,.poembox,.wall,.cal,.swarm,.months,.sheet,.opts,.lanes,.cats";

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

export function YearInReviewPlayer({
  model,
  initialCard,
  onCardChange,
  sample = false,
}: {
  model: YirModel;
  sample?: boolean;
  initialCard?: string;
  onCardChange?: (id: CardId) => void;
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
  const [inspectId, setInspectId] = useState<CardId | null>(null);
  const index = Math.max(
    0,
    visible.findIndex((c) => c.id === currentId),
  );
  const current = visible[index];

  const go = (i: number) => {
    const next = visible[Math.max(0, Math.min(visible.length - 1, i))];
    if (!next) return;
    tipRef.current?.hide();
    setInspectId(null);
    setCurrentId(next.id);
    setVisit((v) => v + 1);
    onCardChange?.(next.id);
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
  };

  const onHostClick = (e: ReactMouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    if (target.closest(INTERACTIVE)) return;
    const r = frameRef.current?.getBoundingClientRect();
    if (!r) return;
    go(e.clientX - r.left < r.width / 3 ? index - 1 : index + 1);
  };

  const Comp = current ? CARD_COMPONENTS[current.id] : null;
  const inspected: CardStatus | undefined =
    (inspectId && model.cards.find((c) => c.id === inspectId)) || current;

  return (
    <StageContext.Provider value={api}>
      <div
        ref={frameRef}
        className={`frame${current?.theme === "parch" ? " light" : ""}`}
      >
        <div className="prog" aria-hidden>
          {visible.map((c, k) => (
            <i
              key={c.id}
              className={`${k <= index ? "on" : ""}${k > 0 && c.act !== visible[k - 1]?.act ? " gap" : ""}`}
            />
          ))}
        </div>
        <div className="host" aria-live="polite" onClick={onHostClick}>
          {current && Comp ? (
            <div
              key={`${current.id}-${visit}`}
              className={`card t-${current.theme}`}
              data-card={current.id}
            >
              <Comp model={model} />
            </div>
          ) : null}
        </div>
        <Tip ref={tipRef} frameRef={frameRef} />
        <Toast ref={toastRef} />
      </div>
      <div className="nav">
        <button
          type="button"
          aria-label="Previous card"
          onClick={() => go(index - 1)}
        >
          ←
        </button>
        <span>
          {index + 1} of {visible.length}
        </span>
        <button
          type="button"
          aria-label="Next card"
          onClick={() => go(index + 1)}
        >
          →
        </button>
        <span>
          · {visible.length} {visible.length === 1 ? "card" : "cards"}
          {model.cards.length > visible.length
            ? `, ${model.cards.length - visible.length} skipped`
            : ""}
        </span>
      </div>
      <section className="below">
        {inspected ? (
          <CardNotes card={inspected} model={model} current={current} />
        ) : null}
        <div>
          <h3 className="sbh">Storyboard</h3>
          <div className="sb">
            {ACTS.map((act, ai) => (
              <div className="act" key={act}>
                <h4>{act}</h4>
                <ol>
                  {model.cards
                    .filter((c) => c.act === ai)
                    .map((c) => {
                      const vi = visible.findIndex((v) => v.id === c.id);
                      return (
                        <li key={c.id}>
                          <button
                            type="button"
                            className={vi < 0 ? "skipped" : undefined}
                            title={c.reason}
                            aria-current={
                              vi >= 0 && vi === index ? "true" : undefined
                            }
                            onClick={() =>
                              vi < 0 ? setInspectId(c.id) : go(vi)
                            }
                          >
                            <span>{c.title}</span>
                            {vi < 0 ? (
                              <em>skipped</em>
                            ) : c.priority ? (
                              <em>#{c.priority}</em>
                            ) : c.share ? (
                              <em>share</em>
                            ) : null}
                          </button>
                        </li>
                      );
                    })}
                </ol>
              </div>
            ))}
          </div>
        </div>
      </section>
    </StageContext.Provider>
  );
}
