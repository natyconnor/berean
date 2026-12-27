import { useMemo, useState } from "react";
import { Loader2, Search } from "lucide-react";

import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { cn } from "@/lib/utils";
import type { VerseSpan } from "@/lib/hearted-verse-coverage";
import { formatVerseRef, formatVerseRefTitle } from "@/lib/verse-ref-utils";
import { sortByVerseRef } from "../../../../shared/compare-verse-refs";

import type { HeartedVerse } from "./pack-verse-types";
import { VerseBrowsePicker } from "./verse-browse-picker";

type PickerTab = "hearted" | "browse";

interface PackVersePickerProps {
  heartedVerses: ReadonlyArray<HeartedVerse>;
  isLoadingHearted: boolean;
  onSelect: (span: VerseSpan) => void;
}

export function PackVersePicker({
  heartedVerses,
  isLoadingHearted,
  onSelect,
}: PackVersePickerProps) {
  const [heartedSearch, setHeartedSearch] = useState("");
  const [activeTab, setActiveTab] = useState<PickerTab>("browse");

  const filteredHearted = useMemo(() => {
    const q = heartedSearch.trim().toLowerCase();
    return sortByVerseRef(heartedVerses).filter((verse) =>
      formatVerseRef(verse).toLowerCase().includes(q),
    );
  }, [heartedSearch, heartedVerses]);

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1">
        {(["hearted", "browse"] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setActiveTab(tab)}
            className={cn(
              "rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
              activeTab === tab
                ? "bg-background text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground",
            )}
            aria-pressed={activeTab === tab}
          >
            {tab === "hearted" ? "Hearted" : "Browse"}
          </button>
        ))}
      </div>

      {activeTab === "hearted" ? (
        <HeartedTab
          verses={filteredHearted}
          isLoading={isLoadingHearted}
          rawCount={heartedVerses.length}
          search={heartedSearch}
          onSearchChange={setHeartedSearch}
          onSelect={onSelect}
        />
      ) : (
        <VerseBrowsePicker heartedVerses={heartedVerses} onSelect={onSelect} />
      )}
    </div>
  );
}

function HeartedTab({
  verses,
  isLoading,
  rawCount,
  search,
  onSearchChange,
  onSelect,
}: {
  verses: ReadonlyArray<HeartedVerse>;
  isLoading: boolean;
  rawCount: number;
  search: string;
  onSearchChange: (value: string) => void;
  onSelect: (span: VerseSpan) => void;
}) {
  if (isLoading) {
    return (
      <div className="flex justify-center py-10">
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (rawCount === 0) {
    return (
      <div className="rounded-lg border px-4 py-8 text-center">
        <p className="text-sm text-muted-foreground">
          No hearted verses yet. Browse to add one.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div className="relative">
        <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={search}
          onChange={(event) => onSearchChange(event.target.value)}
          placeholder="Filter hearted verses…"
          className="h-9 pl-8"
          aria-label="Filter hearted verses by reference"
        />
      </div>
      <ScrollArea className="h-56 rounded-lg border">
        {verses.length === 0 ? (
          <p className="px-3 py-8 text-center text-sm text-muted-foreground">
            No hearted verses match “{search.trim()}”. Browse to add it.
          </p>
        ) : (
          <ul className="space-y-0.5 p-1.5">
            {verses.map((verse) => (
              <li key={verse.verseRefId}>
                <button
                  type="button"
                  onClick={() => onSelect(verse)}
                  className="flex w-full items-center rounded-md px-2.5 py-2 text-left text-sm transition-colors hover:bg-muted"
                >
                  <span className="min-w-0 flex-1 truncate">
                    {formatVerseRefTitle(verse)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </ScrollArea>
    </div>
  );
}
