import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

/**
 * Cron times are UTC. 07:30 UTC is 11:30pm Pacific the evening before, so
 * these run from the night December starts in the US through December 31.
 * The December 31 run leaves the year's final stats: it is the `1 1` line,
 * because by then it is January 1 in UTC.
 */
const crons = cronJobs();

crons.cron(
  "year stats: nightly in December",
  "30 7 * 12 *",
  internal.yearStats.refreshAll,
  {},
);
crons.cron(
  "year stats: final run, December 31",
  "30 7 1 1 *",
  internal.yearStats.refreshAll,
  {},
);
crons.cron(
  "admin stats: nightly after Pacific midnight",
  "15 8 * * *",
  internal.adminStats.fillMissingDays,
  {},
);

export default crons;
