import { Link } from "@tanstack/react-router";
import { ChartLine, ChevronRight } from "lucide-react";
import { useQuery } from "convex/react";

import { api } from "../../../convex/_generated/api";
import { cn } from "@/lib/utils";

/** Settings row for `/admin`. Hidden while access is unknown, and for everyone else. */
export function AdminStatsSettingsLink() {
  const allowed = useQuery(api.adminStats.isAllowed);
  if (allowed !== true) return null;
  return (
    <section className="rounded-lg border bg-card">
      <Link
        to="/admin"
        className={cn(
          "flex items-center justify-between rounded-lg px-4 py-3 text-sm outline-none hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
        )}
      >
        <span className="flex items-center gap-2 font-medium">
          <ChartLine className="size-4 text-muted-foreground" aria-hidden />
          Admin stats
        </span>
        <ChevronRight className="size-4 text-muted-foreground" aria-hidden />
      </Link>
    </section>
  );
}
