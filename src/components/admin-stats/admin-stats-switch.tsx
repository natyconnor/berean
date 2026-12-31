import { cn } from "@/lib/utils";
import {
  ADMIN_STATS_GROUPINGS,
  type AdminStatsGrouping,
} from "@/lib/admin-stats";

const LABELS: Record<AdminStatsGrouping, string> = {
  day: "Day",
  week: "Week",
  month: "Month",
};

export function AdminStatsSwitch({
  value,
  onChange,
}: {
  value: AdminStatsGrouping;
  onChange: (grouping: AdminStatsGrouping) => void;
}) {
  return (
    <div
      role="group"
      aria-label="Group by"
      className="inline-flex rounded-lg bg-muted p-0.5"
    >
      {ADMIN_STATS_GROUPINGS.map((option) => (
        <button
          key={option}
          type="button"
          aria-pressed={value === option}
          onClick={() => {
            if (option !== value) onChange(option);
          }}
          className={cn(
            "rounded-md px-3 py-1 text-xs font-medium transition-colors max-sm:min-h-9",
            "outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1",
            value === option
              ? "bg-background text-foreground shadow-sm"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          {LABELS[option]}
        </button>
      ))}
    </div>
  );
}
