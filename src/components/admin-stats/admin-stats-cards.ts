import type { AdminStatsPeriod } from "@/lib/admin-stats";

export type AdminStatsLine = {
  id: string;
  label: string;
  value: (period: AdminStatsPeriod) => number | null;
  dashed?: boolean;
  muted?: boolean;
};

export type AdminStatsCardSpec = {
  name: string;
  lines: AdminStatsLine[];
};

export const ADMIN_STATS_CARDS: readonly AdminStatsCardSpec[] = [
  {
    name: "Active users",
    lines: [
      {
        id: "active",
        label: "Active users",
        value: (period) => period.activeUsers,
      },
      {
        id: "visitors",
        label: "Visitors",
        value: (period) => period.visitors,
        dashed: true,
        muted: true,
      },
    ],
  },
  {
    name: "New sign-ups",
    lines: [
      {
        id: "signups",
        label: "New sign-ups",
        value: (period) => period.signups,
      },
    ],
  },
  {
    name: "Notes written",
    lines: [
      {
        id: "notes",
        label: "Notes written",
        value: (period) => period.notes,
      },
    ],
  },
  {
    name: "Memory",
    lines: [
      {
        id: "practiceUsers",
        label: "People practicing",
        value: (period) => period.practiceUsers,
      },
      {
        id: "practiceTries",
        label: "Practice tries",
        value: (period) => period.practiceTries,
        muted: true,
      },
    ],
  },
  {
    name: "Highlights and verse links",
    lines: [
      {
        id: "highlights",
        label: "Highlights",
        value: (period) => period.highlights,
      },
      {
        id: "verseLinks",
        label: "Verse links",
        value: (period) => period.verseLinks,
        muted: true,
      },
    ],
  },
  {
    name: "Verses memorized and mastered",
    lines: [
      {
        id: "versesMemorized",
        label: "Memorized",
        value: (period) => period.versesMemorized,
      },
      {
        id: "versesMastered",
        label: "Mastered",
        value: (period) => period.versesMastered,
        muted: true,
      },
    ],
  },
  {
    name: "Passages memorized and mastered",
    lines: [
      {
        id: "passagesMemorized",
        label: "Memorized",
        value: (period) => period.passagesMemorized,
      },
      {
        id: "passagesMastered",
        label: "Mastered",
        value: (period) => period.passagesMastered,
        muted: true,
      },
    ],
  },
];
