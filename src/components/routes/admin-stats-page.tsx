import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "convex-helpers/react/cache";
import { motion, useReducedMotion } from "framer-motion";
import { ArrowLeft } from "lucide-react";

import { api } from "../../../convex/_generated/api";
import {
  AdminStatsCard,
  AdminStatsCardSkeleton,
} from "@/components/admin-stats/admin-stats-card";
import { ADMIN_STATS_CARDS } from "@/components/admin-stats/admin-stats-cards";
import { AdminStatsErrorBoundary } from "@/components/admin-stats/admin-stats-error-boundary";
import { AdminStatsSwitch } from "@/components/admin-stats/admin-stats-switch";
import { Button } from "@/components/ui/button";
import { TooltipButton } from "@/components/ui/tooltip-button";
import type { AdminStatsGrouping } from "@/lib/admin-stats";

const ADMIN_STATS_TITLE = "Admin stats · Berean";

export function AdminStatsPage() {
  const [grouping, setGrouping] = useState<AdminStatsGrouping>("week");
  const [now, setNow] = useState(() => Date.now());
  const [retry, setRetry] = useState(0);
  const reduceMotion = useReducedMotion();

  const retryStats = () => {
    setNow((current) => Math.max(Date.now(), current + 1));
    setRetry((value) => value + 1);
  };

  useEffect(() => {
    document.title = ADMIN_STATS_TITLE;
    return () => {
      document.title = "Berean";
    };
  }, []);

  return (
    <div className="h-full overflow-auto">
      <motion.div
        className="mx-auto max-w-6xl space-y-6 px-4 py-8 pb-24"
        initial={reduceMotion ? false : { opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.2, ease: "easeOut" }}
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <TooltipButton
              variant="ghost"
              size="icon"
              className="h-8 w-8"
              tooltip="Back to settings"
              aria-label="Back to settings"
              asChild
            >
              <Link to="/settings">
                <ArrowLeft className="h-4 w-4" />
              </Link>
            </TooltipButton>
            <h1 className="text-2xl font-semibold tracking-tight">
              Admin stats
            </h1>
          </div>
          <div className="max-sm:self-start">
            <AdminStatsSwitch value={grouping} onChange={setGrouping} />
          </div>
        </div>

        <AdminStatsErrorBoundary
          key={`${grouping}:${retry}`}
          fallback={
            <div
              className="flex min-h-[17.5rem] items-center justify-center"
              role="status"
            >
              <div className="space-y-3 text-center">
                <p className="text-sm text-muted-foreground">
                  Couldn&apos;t load stats.
                </p>
                <Button size="sm" variant="outline" onClick={retryStats}>
                  Try again
                </Button>
              </div>
            </div>
          }
        >
          <AdminStatsGrid
            grouping={grouping}
            now={now}
            reduceMotion={reduceMotion === true}
          />
        </AdminStatsErrorBoundary>
      </motion.div>
    </div>
  );
}

function AdminStatsGrid({
  grouping,
  now,
  reduceMotion,
}: {
  grouping: AdminStatsGrouping;
  now: number;
  reduceMotion: boolean;
}) {
  const stats = useQuery(api.adminStats.get, { grouping, now });
  if (stats === undefined) {
    return (
      <div className="grid gap-4 md:grid-cols-2">
        {ADMIN_STATS_CARDS.map((card) => (
          <AdminStatsCardSkeleton key={card.name} name={card.name} />
        ))}
      </div>
    );
  }

  return (
    <motion.div
      key={grouping}
      className="grid gap-4 md:grid-cols-2"
      initial={reduceMotion ? false : { opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: reduceMotion ? 0 : 0.15 }}
    >
      {ADMIN_STATS_CARDS.map((card) => (
        <AdminStatsCard
          key={card.name}
          spec={card}
          grouping={grouping}
          periods={stats.periods}
          latestIndex={stats.latestIndex}
        />
      ))}
    </motion.div>
  );
}
