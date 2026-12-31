/** The shell's self-update, as the page sees it. */
export type DesktopUpdateState = {
  /** False for unpackaged and unsigned copies: they never update themselves. */
  canSelfUpdate: boolean;
  state: "idle" | "checking" | "downloading" | "downloaded";
  /** The version downloading, while `state` is "downloading". */
  downloadingVersion: string | null;
  /** The version downloaded and installed on the next quit or restart. */
  readyVersion: string | null;
};

/** What one "Check for updates" found. */
export type DesktopUpdateCheckResult =
  | { kind: "unsupported" }
  | { kind: "up-to-date" }
  | { kind: "downloading"; version: string }
  | { kind: "ready"; version: string }
  | { kind: "error" };

/** Whether the window's Back and Forward have anywhere to go. */
export type DesktopHistoryState = { canGoBack: boolean; canGoForward: boolean };

/**
 * What the Electron preload script exposes as `window.bereanDesktop`.
 *
 * Everything after `platform` arrived with shell 1.0.2, and the history
 * members after 1.1.2. The web app is newer than the shell it runs in, so it
 * must check each one before using it.
 */
export type BereanDesktopBridge = {
  isDesktop: true;
  platform: "darwin" | "win32" | "linux";
  /** The shell's own version, e.g. "1.0.2". */
  shellVersion?: string;
  /** Calls `listener` with the current state, then on every change. */
  subscribeToUpdates?: (
    listener: (state: DesktopUpdateState) => void,
  ) => () => void;
  /** The same check as Berean → Check for Updates…, without its windows. */
  checkForUpdates?: () => Promise<DesktopUpdateCheckResult>;
  /** Quits and installs a downloaded update. Drafts flush on before-quit. */
  installUpdate?: () => void;
  /**
   * Lets the shell ask this window to flush note drafts before it closes.
   * `flush` should resolve once the writes have been attempted.
   */
  onFlushDrafts?: (flush: () => Promise<void>) => () => void;
  /** Calls `listener` with the current history state, then on every change. */
  subscribeToHistory?: (
    listener: (state: DesktopHistoryState) => void,
  ) => () => void;
  /** The same as History → Back. */
  goBack?: () => void;
  /** The same as History → Forward. */
  goForward?: () => void;
};

// Declared here rather than in `vite-env.d.ts` so the Electron preload, which
// type-imports the bridge from this module, type-checks on its own.
declare global {
  interface Window {
    /** Present only inside the desktop (Electron) shell. */
    bereanDesktop?: BereanDesktopBridge;
  }
}

/** Where the browser lands after sign-in started from the desktop app. */
export const DESKTOP_AUTH_REDIRECT_PATH = "/desktop-auth.html";

/** True inside the Berean desktop (Electron) shell. */
export function isBereanDesktop(): boolean {
  if (typeof window === "undefined") return false;
  return window.bereanDesktop?.isDesktop === true;
}

/**
 * iPad, either by name (older iPadOS, or "Request Mobile Website") or as the
 * desktop-class Safari iPadOS uses by default: a "Macintosh" user agent on a
 * touch screen. Real Macs report no touch points.
 */
export function isIpad(userAgent: string, maxTouchPoints: number): boolean {
  if (/\biPad\b/.test(userAgent)) return true;
  return /\bMacintosh\b/.test(userAgent) && maxTouchPoints > 1;
}

/**
 * True on a Mac, in a browser rather than the Berean desktop app: the place
 * to offer Berean for Mac. Read synchronously so the first paint is right.
 * Every Mac browser's user agent says "Macintosh", and so does an iPad's;
 * when it can't be read, this is not a Mac.
 */
export function isMacBrowser(): boolean {
  if (isBereanDesktop() || typeof navigator === "undefined") return false;
  const { userAgent, maxTouchPoints } = navigator;
  return /Macintosh/.test(userAgent) && !isIpad(userAgent, maxTouchPoints);
}

/** True when running as an installed PWA (home-screen app), not in a tab. */
export function isPwaStandalone(): boolean {
  if (typeof window === "undefined") return false;

  if (
    typeof window.matchMedia === "function" &&
    window.matchMedia("(display-mode: standalone)").matches
  ) {
    return true;
  }

  // iOS Safari predates the display-mode media query for home-screen apps.
  const navigatorWithStandalone: Navigator & { standalone?: boolean } =
    window.navigator;
  return navigatorWithStandalone.standalone === true;
}
