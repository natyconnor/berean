/**
 * Launch argument carrying the shell version to the preload, which is
 * sandboxed and cannot ask `app` for it.
 */
export const SHELL_VERSION_ARG = "--berean-shell-version";

/** Sent by the offline page's Retry button; main reloads the app URL. */
export const RETRY_LOAD_CHANNEL = "berean:retry-load";

/** Main → page: the update state changed. Page → main (invoke): read it. */
export const UPDATE_STATE_CHANNEL = "berean:update-state";
/** Page → main (invoke): run "Check for Updates…" and return what it found. */
export const UPDATE_CHECK_CHANNEL = "berean:update-check";
/** Page → main: quit and install the downloaded update. */
export const UPDATE_INSTALL_CHANNEL = "berean:update-install";

/** Main → page: whether Back and Forward can move. Page → main (invoke): read it. */
export const HISTORY_STATE_CHANNEL = "berean:history-state";
/** Page → main: go "back" or "forward" in the window's history. */
export const HISTORY_NAVIGATE_CHANNEL = "berean:history-navigate";

/**
 * Main → page: flush note drafts (with a request id). The page answers on
 * the same channel with the id once it has tried.
 */
export const FLUSH_DRAFTS_CHANNEL = "berean:flush-drafts";
