import { Button } from "@/components/ui/button";

/** Shown in place of the chapter when its text can't be loaded. */
export function ChapterLoadError({
  error,
  onRetry,
}: {
  error: string;
  onRetry: () => void;
}) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-4 p-6">
      <div className="max-w-md space-y-2 rounded-lg border border-border bg-card px-4 py-3 text-center shadow-sm">
        <p className="text-sm font-medium text-foreground">
          Couldn&apos;t load this chapter
        </p>
        <p className="text-xs text-muted-foreground">{error}</p>
        <Button type="button" size="sm" className="mt-1" onClick={onRetry}>
          Try again
        </Button>
      </div>
    </div>
  );
}
