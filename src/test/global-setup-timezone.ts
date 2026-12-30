/**
 * Sets the time zone in Vitest's main process, before any worker starts. The
 * jsdom tests run in worker threads, where setting `process.env.TZ` (as
 * `setup-timezone.ts` does) changes only a copy and dates keep the machine's
 * zone.
 */
export default function setTimeZone() {
  process.env.TZ = "America/Los_Angeles";
}
