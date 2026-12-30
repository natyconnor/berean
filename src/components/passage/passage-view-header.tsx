"use client";

import { memo } from "react";
import { Crosshair } from "lucide-react";
import {
  ChapterHeader,
  type ChapterMemorizeControl,
} from "@/components/bible/chapter-header";
import { cn } from "@/lib/utils";
import { FEATURE_HINTS } from "@/lib/feature-hints";
import { shouldRevealExpandAllNotes } from "@/lib/staged-onboarding-thresholds";
import { useOptionalStagedOnboarding } from "@/components/tutorial/staged-onboarding-context";
import { useFeatureHint } from "@/components/tutorial/use-feature-hint";
import { FeatureCallout } from "@/components/tutorial/feature-callout";
import {
  NOTES_CHROME_COMPACT_LABEL_CLASS,
  PASSAGE_HEADER_CONTAINER_CLASS,
} from "./header-chrome";
import { ExpandAllNotesButton } from "./expand-all-notes-button";
import { HeaderShortcutToggle } from "./header-shortcut-toggle";

const ACTIVE_TOGGLE_CLASS =
  "border-primary/35 bg-primary/8 text-foreground shadow-[inset_0_1px_0_hsl(var(--background)/0.45),0_0_0_1px_hsl(var(--primary)/0.06),0_8px_24px_hsl(var(--primary)/0.10)]";
const INACTIVE_TOGGLE_CLASS = "border-border bg-background";

interface PassageViewHeaderProps {
  book: string;
  chapter: number;
  isScrolled: boolean;
  passageGridClass: string;
  headerInnerClass: string;
  /** Every note group in the chapter is open. */
  areAllNotesExpanded: boolean;
  isFocusMode: boolean;
  showSectionHeaders: boolean;
  hasAnyNotes: boolean;
  /** Number of notes in this chapter, used for the expand-all reveal hint. */
  chapterNotesCount: number;
  /** Maximum single-verse note count on any one verse in this chapter. */
  maxNotesPerVerse: number;
  onToggleExpandAllNotes: () => void;
  onToggleFocusMode: () => void;
  onToggleSectionHeaders: () => void;
  /** Whole-chapter notes for the sticky header chrome. */
  chapterScopedNoteCount?: number;
  /** Floating chapter panel is open (header button toggles closed). */
  chapterNotesOpen?: boolean;
  /** A chapter-scoped draft with text is waiting. */
  hasChapterDraft?: boolean;
  onChapterNotesClick?: () => void;
  /** Chapter Memorize button. */
  memorize?: ChapterMemorizeControl | null;
}

/** `memo`, because the reader renders on every keystroke in a note. */
export const PassageViewHeader = memo(function PassageViewHeader({
  book,
  chapter,
  isScrolled,
  passageGridClass,
  headerInnerClass,
  areAllNotesExpanded,
  isFocusMode,
  showSectionHeaders,
  hasAnyNotes,
  chapterNotesCount,
  maxNotesPerVerse,
  onToggleExpandAllNotes,
  onToggleFocusMode,
  onToggleSectionHeaders,
  chapterScopedNoteCount = 0,
  chapterNotesOpen = false,
  hasChapterDraft = false,
  onChapterNotesClick,
  memorize = null,
}: PassageViewHeaderProps) {
  const stagedOnboarding = useOptionalStagedOnboarding();
  const milestones = stagedOnboarding?.milestones;
  const expandRevealReached =
    hasAnyNotes && milestones
      ? shouldRevealExpandAllNotes(milestones, {
          chapterNotesCount,
          maxNotesPerVerse,
        })
      : false;
  const expandHint = useFeatureHint(
    FEATURE_HINTS.EXPAND_NOTES_REVEAL,
    expandRevealReached && !areAllNotesExpanded,
  );
  const handleExpandToggle = () => {
    if (!expandHint.completed && !expandHint.dismissed) {
      expandHint.complete();
    }
    onToggleExpandAllNotes();
  };

  return (
    <div
      className={cn(
        "shrink-0 transition-[box-shadow,border-color] duration-200",
        "bg-background",
        isScrolled && "shadow-sm",
      )}
      data-passage-dismiss-exempt
    >
      <div
        className={cn(
          PASSAGE_HEADER_CONTAINER_CLASS,
          "grid items-center",
          passageGridClass,
          headerInnerClass,
        )}
      >
        <div className="flex w-full min-w-0 items-center">
          <ChapterHeader
            book={book}
            chapter={chapter}
            showSectionHeaders={showSectionHeaders}
            onToggleSectionHeaders={onToggleSectionHeaders}
            chapterScopedNoteCount={chapterScopedNoteCount}
            chapterNotesOpen={chapterNotesOpen}
            hasChapterDraft={hasChapterDraft}
            onChapterNotesClick={onChapterNotesClick}
            memorize={memorize}
          />
        </div>
        <div className="min-w-0 py-2">
          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
            <span className="shrink-0 text-sm font-semibold text-muted-foreground uppercase tracking-wider">
              Notes
            </span>
            <div className="flex min-w-0 flex-wrap items-center justify-end gap-2">
              {/* Both controls always render so the row never shifts. */}
              <FeatureCallout
                state={expandHint}
                title="Expand all notes"
                description="Open every note in the chapter at once, so you can read them beside the passage. To open just a few, drag from one note to another."
                primaryActionLabel="Expand all"
                onPrimaryAction={handleExpandToggle}
                side="bottom"
                align="end"
              >
                <div data-tour-id="passage-expand-notes-toggle">
                  <ExpandAllNotesButton
                    isExpanded={areAllNotesExpanded}
                    onClick={handleExpandToggle}
                    compactLabelClassName={NOTES_CHROME_COMPACT_LABEL_CLASS}
                  />
                </div>
              </FeatureCallout>
              <HeaderShortcutToggle
                id="passage-focus-mode"
                label="Focus"
                shortcut="F"
                checked={isFocusMode}
                onToggle={onToggleFocusMode}
                compactLabelClassName={NOTES_CHROME_COMPACT_LABEL_CLASS}
                tooltip={
                  isFocusMode ? "Turn off focus mode" : "Turn on focus mode"
                }
                icon={
                  <Crosshair
                    className={cn(
                      "h-3 w-3 shrink-0 transition-colors",
                      isFocusMode && "text-primary",
                    )}
                    aria-hidden
                  />
                }
                className={
                  isFocusMode ? ACTIVE_TOGGLE_CLASS : INACTIVE_TOGGLE_CLASS
                }
                labelClassName={
                  isFocusMode ? "text-foreground" : "text-muted-foreground"
                }
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
});
