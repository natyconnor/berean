import {
  Link,
  Navigate,
  getRouteApi,
  useNavigate,
} from "@tanstack/react-router";
import { useMutation } from "convex/react";
import { useEffect } from "react";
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
import { YearInReviewPlayer } from "@/components/year-in-review/player";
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

export function YearInReviewPage() {
  const search = route.useSearch();
  const year = search.year ?? getDefaultReviewYear(new Date());
  useYearInReviewFonts();
  if (search.sample === 1)
    return (
      <SampleView
        year={year}
        profile={search.profile ?? "full"}
        card={search.card}
      />
    );
  return <LiveView year={year} card={search.card} />;
}

function useCardInUrl() {
  const navigate = useNavigate({ from: "/year-in-review" });
  return (id: CardId) =>
    void navigate({
      search: (prev) => ({ ...prev, card: id }),
      replace: true,
    });
}

function SampleView({
  year,
  profile,
  card,
}: {
  year: number;
  profile: SampleProfile;
  card?: string;
}) {
  const model = useSampleYearInReview(profile, year);
  const onCardChange = useCardInUrl();
  return (
    <div className="year-in-review h-dvh overflow-y-auto">
      <header className="top">
        <div>
          <h1>Your {year} in the Word</h1>
          <p>
            Sample data, built in. Pick a profile to see how the deck adapts to
            what someone used.
          </p>
        </div>
        <nav className="seg" aria-label="Sample profile">
          {SAMPLE_PROFILES.map((p) => (
            <Link
              key={p}
              to="/year-in-review"
              search={{ year, sample: 1, profile: p }}
              aria-current={p === profile ? "page" : undefined}
            >
              {PROFILE_LABELS[p]}
            </Link>
          ))}
        </nav>
      </header>
      <Deck
        key={profile}
        model={model}
        card={card}
        sample
        onCardChange={onCardChange}
        notice={ESV_NOTICE}
      />
    </div>
  );
}

function LiveView({ year, card }: { year: number; card?: string }) {
  const { model, pendingChapters, textError, copyright } =
    useLiveYearInReview(year);
  const onCardChange = useCardInUrl();
  const markOpened = useMutation(api.yearInReview.markOpened);
  const recheckYear = useMutation(api.yearInReview.recheckYear);
  useEffect(() => {
    if (!model) return;
    // An empty year may still be listed if its last item was deleted.
    if (isEmptyYear(model)) void recheckYear({ year });
    else void markOpened({ year });
  }, [model, year, markOpened, recheckYear]);
  // Nothing to look back on: back to Settings, where the entry lives.
  if (model && isEmptyYear(model)) return <Navigate to="/settings" replace />;
  const status = !model
    ? null
    : textError
      ? "Some verse text couldn’t load, so a few cards are hidden."
      : pendingChapters > 0
        ? `Loading verse text for ${pendingChapters} more chapter${pendingChapters === 1 ? "" : "s"}…`
        : null;
  return (
    <div className="year-in-review h-full overflow-y-auto">
      <header className="top">
        <div>
          <h1>Your {year} in the Word</h1>
        </div>
        {status ? <p aria-live="polite">{status}</p> : null}
      </header>
      {model ? (
        <Deck
          model={model}
          card={card}
          onCardChange={onCardChange}
          notice={copyright && copyright.length > 40 ? copyright : ESV_NOTICE}
        />
      ) : (
        <main>
          <div className="frame">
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
  notice,
}: {
  model: YearInReviewModel;
  card?: string;
  sample?: boolean;
  onCardChange: (id: CardId) => void;
  notice: string;
}) {
  return (
    <main>
      <YearInReviewPlayer
        model={model}
        sample={sample}
        initialCard={card}
        onCardChange={onCardChange}
      />
      <p className="small">{notice}</p>
    </main>
  );
}
