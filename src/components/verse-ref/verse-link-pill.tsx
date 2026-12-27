import { cn } from "@/lib/utils";
import { VerseRefHoverPreview } from "@/components/verse-ref/verse-ref-hover-preview";
import type { VerseRef } from "@/lib/verse-ref-utils";
import { useVerseLinkNavigation } from "@/hooks/use-verse-link-navigation";
import type { CurrentChapter } from "@/hooks/use-verse-link-navigation";

interface VerseLinkPillProps {
  refValue: VerseRef;
  label: string;
  /** When set, the pill is a link that opens the verse. */
  currentChapter?: CurrentChapter;
  className?: string;
}

export function VerseLinkPill({
  refValue,
  label,
  currentChapter,
  className,
}: VerseLinkPillProps) {
  const navigateToVerse = useVerseLinkNavigation(currentChapter);

  return (
    <VerseRefHoverPreview refValue={refValue} showClickHint={!!currentChapter}>
      <span
        className={cn(
          "inline-block",
          currentChapter ? "cursor-pointer" : "cursor-help",
        )}
      >
        <span
          className={cn(
            "inline-flex items-center gap-1 rounded-full border border-sky-300 bg-sky-100/80 px-2 py-0.5 align-baseline text-xs font-medium text-sky-900 dark:border-sky-700/60 dark:bg-sky-900/35 dark:text-sky-100",
            currentChapter && "cursor-pointer",
            className,
          )}
          {...(currentChapter
            ? {
                role: "link",
                tabIndex: 0,
                onClick: (e: React.MouseEvent) => {
                  e.preventDefault();
                  e.stopPropagation();
                  navigateToVerse(refValue);
                },
                onKeyDown: (e: React.KeyboardEvent) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    navigateToVerse(refValue);
                  }
                },
              }
            : {})}
        >
          <span>{label}</span>
        </span>
      </span>
    </VerseRefHoverPreview>
  );
}
