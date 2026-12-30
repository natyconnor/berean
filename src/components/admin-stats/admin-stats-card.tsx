import {
  formatCount,
  formatPeriodCaption,
  type AdminStatsGrouping,
  type AdminStatsPeriod,
} from "@/lib/admin-stats";
import type { AdminStatsCardSpec } from "./admin-stats-cards";
import { AdminStatsChart, AdminStatsChartAxis } from "./admin-stats-chart";

export function AdminStatsCard({
  spec,
  grouping,
  periods,
  latestIndex,
}: {
  spec: AdminStatsCardSpec;
  grouping: AdminStatsGrouping;
  periods: readonly AdminStatsPeriod[];
  latestIndex: number;
}) {
  const latest = latestIndex >= 0 ? periods[latestIndex] : undefined;
  const two = spec.lines.length > 1;

  return (
    <section className="flex h-full flex-col rounded-xl border bg-card p-4 shadow-sm">
      <h2 className="text-sm font-semibold tracking-tight">{spec.name}</h2>
      {two ? (
        <div className="mt-1 flex flex-wrap gap-6">
          {spec.lines.map((line) => {
            const value = latest ? line.value(latest) : null;
            return (
              <div key={line.id}>
                <p className="text-3xl font-semibold tabular-nums tracking-tight">
                  {value === null ? "–" : formatCount(value)}
                </p>
                <p className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                  <LineSample
                    dashed={line.dashed === true}
                    muted={line.muted === true}
                  />
                  {line.label}
                </p>
              </div>
            );
          })}
        </div>
      ) : (
        <p className="mt-1 text-3xl font-semibold tabular-nums tracking-tight">
          {latest && spec.lines[0]
            ? formatCount(spec.lines[0].value(latest) ?? 0)
            : "–"}
        </p>
      )}
      <p className="mt-1 text-xs text-muted-foreground">
        {latest ? formatPeriodCaption(grouping, latest.key) : ""}
      </p>
      <AdminStatsChart
        name={spec.name}
        grouping={grouping}
        periods={periods}
        lines={spec.lines}
        latestIndex={latestIndex}
      />
      <AdminStatsChartAxis grouping={grouping} periods={periods} />
    </section>
  );
}

export function AdminStatsCardSkeleton({ name }: { name: string }) {
  return (
    <section
      className="flex h-full min-h-[17.5rem] flex-col rounded-xl border bg-card p-4 shadow-sm"
      aria-busy="true"
      aria-label={`Loading ${name}`}
    >
      <h2 className="text-sm font-semibold tracking-tight">{name}</h2>
      <div className="mt-3 h-8 w-20 animate-pulse rounded bg-muted motion-reduce:animate-none" />
      <div className="mt-2 h-3 w-24 animate-pulse rounded bg-muted motion-reduce:animate-none" />
      <div className="mt-3 h-32 animate-pulse rounded-md bg-muted/80 motion-reduce:animate-none" />
    </section>
  );
}

function LineSample({ dashed, muted }: { dashed: boolean; muted: boolean }) {
  return (
    <svg
      width="12"
      height="4"
      viewBox="0 0 12 4"
      aria-hidden
      className="shrink-0"
    >
      <line
        x1="0"
        y1="2"
        x2="12"
        y2="2"
        stroke={muted ? "currentColor" : "var(--primary)"}
        strokeWidth="2"
        strokeDasharray={dashed ? "3 2" : undefined}
      />
    </svg>
  );
}
