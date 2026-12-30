import {
  Link,
  Navigate,
  getRouteApi,
  useCanGoBack,
  useNavigate,
} from "@tanstack/react-router";
import { useMutation } from "convex/react";
import { useCallback, useEffect, type ReactNode } from "react";
import { api } from "../../../convex/_generated/api";
import type { CardId } from "@/lib/year-in-review/cards";
import {
  isEmptyYear,
  type YearInReviewModel,
} from "@/lib/year-in-review/model";
import { getDefaultReviewYear } from "@/lib/year-in-review/season";
import {
  SAMPLE_PROFILES,
  type SampleProfile,
} from "@/lib/year-in-review/search";
import {
  YearInReviewCloseButton,
  YearInReviewPlayer,
} from "@/components/year-in-review/player";
import type { ChapterLoad } from "@/components/year-in-review/stage-api";
import {
  useLiveYearInReview,
  useSampleYearInReview,
} from "@/components/year-in-review/use-year-in-review";
import "@/components/year-in-review/year-in-review.css";
import "@/components/year-in-review/year-in-review-cards.css";

const route = getRouteApi("/year-in-review");

const FONTS_ID = "year-in-review-fonts";
const FONTS_HREF =
  "https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&family=Newsreader:ital,opsz,wght@0,6..72,400;0,6..72,500;0,6..72,600;1,6..72,400&display=swap";

const ESV_NOTICE =
  "Scripture quotations are from the ESV® Bible (The Holy Bible, English Standard Version®), © 2001 by Crossway, a publishing ministry of Good News Publishers. Used by permission. All rights reserved.";

const PROFILE_LABELS: Record<SampleProfile, string> = {
  full: "Everything",
  reduced: "Small counts",
  notes: "Notes only",
  memory: "Memory only",
};

/** Newsreader and Inter load only on this page, so nothing else changes. */
function useYearInReviewFonts() {
  useEffect(() => {
    if (document.getElementById(FONTS_ID)) return;
    const link = document.createElement("link");
    link.id = FONTS_ID;
    link.rel = "stylesheet";
    link.href = FONTS_HREF;
    document.head.appendChild(link);
  }, []);
}

function useCloseYearInReview() {
  const canGoBack = useCanGoBack();
  const navigate = useNavigate();
  return useCallback(() => {
    if (canGoBack) {
      window.history.back();
      return;
    }
    void navigate({ to: "/" });
  }, [canGoBack, navigate]);
}

function useEscapeToClose(onClose: () => void) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t?.closest?.("textarea,input")) return;
      if (e.key !== "Escape") return;
      e.preventDefault();
      onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);
}

export function YearInReviewPage() {
  const search = route.useSearch();
  const year = search.year ?? getDefaultReviewYear(new Date());
  const onClose = useCloseYearInReview();
  useYearInReviewFonts();
  useEscapeToClose(onClose);
  if (search.sample === 1)
    return (
      <SampleView
        year={year}
        profile={search.profile ?? "full"}
        card={search.card}
        onClose={onClose}
      />
    );
  return <LiveView year={year} card={search.card} onClose={onClose} />;
}

function useCardInUrl() {
  const navigate = useNavigate({ from: "/year-in-review" });
  return (id: CardId) =>
    void navigate({
      search: (prev) => ({ ...prev, card: id }),
      replace: true,
    });
}

function SampleProfileNav({
  year,
  profile,
}: {
  year: number;
  profile: SampleProfile;
}) {
  return (
    <nav
      className="seg"
      aria-label="Sample profile"
      onClick={(e) => e.stopPropagation()}
    >
      {SAMPLE_PROFILES.map((p) => (
        <Link
          key={p}
          to="/year-in-review"
          search={{ year, sample: 1, profile: p }}
          replace
          aria-current={p === profile ? "page" : undefined}
        >
          {PROFILE_LABELS[p]}
        </Link>
      ))}
    </nav>
  );
}

function SampleView({
  year,
  profile,
  card,
  onClose,
}: {
  year: number;
  profile: SampleProfile;
  card?: string;
  onClose: () => void;
}) {
  const model = useSampleYearInReview(profile, year);
  const onCardChange = useCardInUrl();
  return (
    <div className="year-in-review sample">
      <Deck
        key={profile}
        model={model}
        card={card}
        sample
        onCardChange={onCardChange}
        onClose={onClose}
        notice={ESV_NOTICE}
        sampleSwitcher={<SampleProfileNav year={year} profile={profile} />}
      />
    </div>
  );
}

function LiveView({
  year,
  card,
  onClose,
}: {
  year: number;
  card?: string;
  onClose: () => void;
}) {
  const { model, copyright, chapterLoad, retryChapter } =
    useLiveYearInReview(year);
  const onCardChange = useCardInUrl();
  const markOpened = useMutation(api.yearInReview.markOpened);
  const recheckYear = useMutation(api.yearInReview.recheckYear);
  // The model is rebuilt as verse text arrives; this only changes once.
  const empty = model ? isEmptyYear(model) : null;
  useEffect(() => {
    if (empty === null) return;
    // An empty year may still be listed if its last item was deleted.
    const save = empty ? recheckYear({ year }) : markOpened({ year });
    // Nothing the reader needs to know: the next visit tries again.
    save.catch(() => undefined);
  }, [empty, year, markOpened, recheckYear]);
  // Nothing to look back on: back to Settings, where the entry lives.
  if (empty) return <Navigate to="/settings" replace />;
  const notice = copyright && copyright.length > 40 ? copyright : ESV_NOTICE;
  return (
    <div className="year-in-review">
      {model ? (
        <Deck
          model={model}
          card={card}
          onCardChange={onCardChange}
          onClose={onClose}
          notice={notice}
          chapterLoad={chapterLoad}
          retryChapter={retryChapter}
        />
      ) : (
        <main>
          <div className="frame">
            <YearInReviewCloseButton onClose={onClose} />
            <div className="loading">Loading your year…</div>
          </div>
        </main>
      )}
    </div>
  );
}

function Deck({
  model,
  card,
  sample = false,
  onCardChange,
  onClose,
  notice,
  sampleSwitcher,
  chapterLoad,
  retryChapter,
}: {
  model: YearInReviewModel;
  card?: string;
  sample?: boolean;
  onCardChange: (id: CardId) => void;
  onClose: () => void;
  notice: string;
  sampleSwitcher?: ReactNode;
  chapterLoad?: (book: string, chapter: number) => ChapterLoad;
  retryChapter?: (book: string, chapter: number) => void;
}) {
  return (
    <main>
      <YearInReviewPlayer
        model={model}
        sample={sample}
        initialCard={card}
        onCardChange={onCardChange}
        onClose={onClose}
        notice={notice}
        sampleSwitcher={sampleSwitcher}
        chapterLoad={chapterLoad}
        retryChapter={retryChapter}
      />
    </main>
  );
}
