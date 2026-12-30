import type { Id } from "../../../../convex/_generated/dataModel";
import type { VerseSpan } from "@/lib/hearted-verse-coverage";
import type { MemoryStatus } from "@/lib/memory-scheduler";

export type HeartedVerse = VerseSpan & {
  verseRefId: Id<"verseRefs">;
  /** Set only for verses in Memory. */
  memory?: { status: MemoryStatus };
};
