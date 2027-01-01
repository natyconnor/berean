import { Outlet, useLocation, useMatches } from "@tanstack/react-router";
import { useConvexAuth, useMutation } from "convex/react";
import { useQuery } from "convex-helpers/react/cache";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AppRefreshPrompt } from "@/components/app-refresh-prompt";
import { HeroBackdrop } from "@/components/hero-backdrop";
import { AppShell } from "@/components/layout/app-shell";
import { ServerClockCheckIn } from "@/components/layout/server-clock-check-in";
import { LoginPage } from "@/components/login-page";
import { MemorizeProvider } from "@/components/memory/memorize/memorize-provider";
import { AdminRouteGate } from "@/components/admin-stats/admin-route-gate";
import { NotFoundPage } from "@/components/routes/not-found-page";
import { BringOverSampleWork } from "@/components/sample/bring-over-sample-work";
import { useDismissSplashBackdrop } from "@/hooks/use-dismiss-splash";
import { StagedOnboardingProvider } from "@/components/tutorial/staged-onboarding-provider";
import { TutorialProvider } from "@/components/tutorial/tutorial-provider";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useAppVersionMonitor } from "@/hooks/use-app-version-monitor";
import { usePreviewAutoSignIn } from "@/hooks/use-preview-auto-sign-in";
import { devLog, logInteraction } from "@/lib/dev-log";
import { isBereanDesktop, isPwaStandalone } from "@/lib/desktop-platform";
import { isYearInReviewSampleLocation } from "@/lib/year-in-review/search";
import { flushOpenNoteDrafts } from "@/lib/note-draft-flush";
import { TabProvider } from "@/lib/tab-context";
import { ThemeProvider } from "@/lib/theme-provider";
import {
  clearWebSignInReturn,
  isWebSignInReturn,
} from "@/lib/web-sign-in-return";
import { HOME_PAGE_TITLE } from "../../../shared/home-page-copy";
import {
  PUBLIC_LEGAL_PATHS,
  resolveAppPath,
  SAMPLE_CHAPTER_PATH,
} from "../../../shared/http-routes";
import { api } from "../../../convex/_generated/api";

const MIN_SPLASH_MS = 600;
const AUTH_BOOTSTRAP_DIAGNOSTIC_MS = 10_000;
const AUTH_BOOTSTRAP_TIMEOUT_MS = 15_000;
/** Pages that open without sign-in: the legal pages and the sample chapter. */
const PUBLIC_PATH_SET = new Set<string>([
  ...PUBLIC_LEGAL_PATHS,
  SAMPLE_CHAPTER_PATH,
]);

export function RootRouteComponent() {
  const { pathname, searchStr } = useLocation();
  const decision = resolveAppPath(pathname, searchStr);

  // The desktop app waits for this answer before it closes, so every page has
  // to give one, including those with no notes to save.
  useEffect(
    () => window.bereanDesktop?.onFlushDrafts?.(flushOpenNoteDrafts),
    [],
  );

  // Exact `/admin` stays out of the shared route table so HTTP is 404, but
  // the SPA still gates it here before the signed-out login page.
  if (pathname === "/admin") {
    return (
      <AdminRouteGate>
        <RootRouteShell />
      </AdminRouteGate>
    );
  }

  if (decision.type === "not-found") {
    return <NotFoundPage />;
  }

  if (decision.type === "redirect") {
    return <RedirectToCanonicalPath pathname={decision.pathname} />;
  }

  return <RootRouteShell />;
}

function RedirectToCanonicalPath({ pathname }: { pathname: string }) {
  useDismissSplashBackdrop();

  useEffect(() => {
    const href = `${pathname}${window.location.search}${window.location.hash}`;
    window.location.replace(href);
  }, [pathname]);

  return null;
}

function RootRouteShell() {
  useDismissSplashBackdrop();
  usePreviewAutoSignIn();
  const { latestVersion, showRefreshPrompt, refreshToLatestVersion } =
    useAppVersionMonitor();
  const { isAuthenticated, isLoading } = useConvexAuth();
  const location = useLocation();
  const matches = useMatches();
  const presentedPathname =
    matches[matches.length - 1]?.pathname ?? location.pathname;
  // The Year in review sample renders fixture data, so it skips sign-in like
  // the legal pages.
  const isYearInReviewSample = isYearInReviewSampleLocation(
    location.pathname,
    location.searchStr,
  );
  const isPublicPath =
    PUBLIC_PATH_SET.has(location.pathname) || isYearInReviewSample;
  const isPublicMatch =
    PUBLIC_PATH_SET.has(presentedPathname) || isYearInReviewSample;
  const isHomeMatch = presentedPathname === "/";
  useEffect(() => {
    if (isHomeMatch) {
      document.title = HOME_PAGE_TITLE;
    } else if (document.title === HOME_PAGE_TITLE) {
      // Leave other titles alone: some pages set their own.
      document.title = "Berean";
    }
  }, [isHomeMatch]);
  // Read once per page load: a return from website sign-in goes into the app.
  const [isSignInReturn, setIsSignInReturn] = useState(isWebSignInReturn);
  if (isSignInReturn && !isHomeMatch) {
    setIsSignInReturn(false);
  }
  useEffect(() => {
    clearWebSignInReturn();
  }, []);
  // On the website, `/` stays a landing page when signed in (Enter Berean).
  // The Mac app, the home-screen app (which always starts at `/`) and a
  // sign-in return go on to the home route instead.
  const showsSignedInLanding =
    isHomeMatch &&
    isAuthenticated &&
    !isBereanDesktop() &&
    !isPwaStandalone() &&
    !isSignInReturn;
  const onboardingStatus = useQuery(
    api.onboarding.getOnboardingStatus,
    isAuthenticated ? {} : "skip",
  );
  // Null means the user's note totals row is not built yet: keep waiting (as
  // while loading) and ask the server to build it once.
  const ensureNoteMilestones = useMutation(api.onboarding.ensureNoteMilestones);
  const needsNoteMilestones = isAuthenticated && onboardingStatus === null;
  useEffect(() => {
    if (!needsNoteMilestones) return;
    ensureNoteMilestones().catch((error: unknown) => {
      devLog.warn("onboarding", "ensureNoteMilestones failed", error);
    });
  }, [ensureNoteMilestones, needsNoteMilestones]);
  const tutorialStatus = useMemo(() => {
    if (!onboardingStatus) return undefined;
    return {
      mainTutorialCompletedAt: onboardingStatus.mainTutorialCompletedAt,
      advancedSearchTutorialCompletedAt:
        onboardingStatus.advancedSearchTutorialCompletedAt,
    };
  }, [onboardingStatus]);
  const lastAuthStateRef = useRef<string | null>(null);
  const lastRouteKeyRef = useRef<string | null>(null);
  const protectedShellReadyRef = useRef(false);

  const alreadyReady = !isLoading && isAuthenticated;

  const [minTimePassed, setMinTimePassed] = useState(
    () => alreadyReady || isPublicPath,
  );
  const [splashGone, setSplashGone] = useState(
    () => isPublicPath || (alreadyReady && tutorialStatus !== undefined),
  );
  const [authBootstrapTimedOut, setAuthBootstrapTimedOut] = useState(false);

  // Public pages never wait on the splash overlay. Mark it dismissed during
  // render so leaving them does not remount a stuck hero cover (jsdom and
  // some browsers never fire animationend on `.animate-splash-exit`).
  if (isPublicPath && !splashGone) {
    setSplashGone(true);
  }
  if (isPublicPath && !minTimePassed) {
    setMinTimePassed(true);
  }

  useEffect(() => {
    if (minTimePassed) return;
    const timer = setTimeout(() => setMinTimePassed(true), MIN_SPLASH_MS);
    return () => clearTimeout(timer);
  }, [minTimePassed]);

  useEffect(() => {
    if (splashGone || isPublicPath) return;
    // Same idea as `useDismissSplashBackdrop`: animationend is missing on some
    // browsers (and in jsdom), so the overlay must not depend on it alone.
    const fallback = window.setTimeout(() => setSplashGone(true), 800);
    return () => window.clearTimeout(fallback);
  }, [isPublicPath, splashGone]);

  useEffect(() => {
    if (isPublicPath || !isLoading) return;

    const slowId = window.setTimeout(() => {
      if (isLoading) {
        logInteraction("app", "auth-bootstrap-slow", {
          ms: AUTH_BOOTSTRAP_DIAGNOSTIC_MS,
        });
      }
    }, AUTH_BOOTSTRAP_DIAGNOSTIC_MS);
    const timeoutId = window.setTimeout(() => {
      if (isLoading) {
        logInteraction("app", "auth-bootstrap-timeout", {
          ms: AUTH_BOOTSTRAP_TIMEOUT_MS,
        });
        setAuthBootstrapTimedOut(true);
      }
    }, AUTH_BOOTSTRAP_TIMEOUT_MS);
    return () => {
      window.clearTimeout(slowId);
      window.clearTimeout(timeoutId);
      setAuthBootstrapTimedOut(false);
    };
  }, [isLoading, isPublicPath]);

  const isReady = !isLoading && minTimePassed;
  const authBootstrapShowingRecovery = authBootstrapTimedOut && isLoading;
  const effectiveReady = isReady || authBootstrapShowingRecovery;

  useEffect(() => {
    const authState = isLoading
      ? "loading"
      : isAuthenticated
        ? "authenticated"
        : "signed-out";
    if (lastAuthStateRef.current === authState) return;
    lastAuthStateRef.current = authState;
    logInteraction("app", "auth-state-changed", { state: authState });
  }, [isAuthenticated, isLoading]);

  useEffect(() => {
    const routeKey = `${location.pathname}${window.location.search}`;
    if (lastRouteKeyRef.current === routeKey) return;
    lastRouteKeyRef.current = routeKey;
    logInteraction("route", "viewed", {
      path: location.pathname,
      hasSearch: window.location.search.length > 0,
      isPublicPath,
    });
  }, [isPublicPath, location.pathname]);

  useEffect(() => {
    if (
      !isReady ||
      !isAuthenticated ||
      showsSignedInLanding ||
      tutorialStatus === undefined
    ) {
      protectedShellReadyRef.current = false;
      return;
    }
    if (protectedShellReadyRef.current) return;
    protectedShellReadyRef.current = true;
    logInteraction("app", "protected-shell-ready", {
      path: location.pathname,
    });
  }, [
    isAuthenticated,
    isReady,
    location.pathname,
    showsSignedInLanding,
    tutorialStatus,
  ]);

  const retryAuthBootstrap = () => {
    logInteraction("app", "auth-bootstrap-retry-navigation", {});
    window.location.reload();
  };

  const webUpdate =
    showRefreshPrompt && latestVersion
      ? { buildId: latestVersion.buildId, refresh: refreshToLatestVersion }
      : null;
  // The desktop app shows a new build as the arrow in its top bar instead.
  const refreshPrompt =
    webUpdate && !isBereanDesktop() ? (
      <AppRefreshPrompt onRefresh={webUpdate.refresh} />
    ) : null;

  let content: ReactNode;

  if (isPublicMatch) {
    content = (
      <ThemeProvider>
        <Outlet />
      </ThemeProvider>
    );
  } else if (!effectiveReady || !isAuthenticated || showsSignedInLanding) {
    content = (
      <LoginPage
        isLoading={!effectiveReady}
        isSignedIn={isAuthenticated}
        authBootstrapStalled={authBootstrapShowingRecovery}
        onRetryConnection={retryAuthBootstrap}
      />
    );
  } else if (tutorialStatus === undefined || !onboardingStatus) {
    content = (
      <div className="fixed inset-0">
        <HeroBackdrop />
      </div>
    );
  } else {
    content = (
      <ThemeProvider>
        <TabProvider>
          <TooltipProvider>
            <StagedOnboardingProvider
              milestones={onboardingStatus.milestones}
              hints={onboardingStatus.hints}
            >
              <BringOverSampleWork />
              <MemorizeProvider>
                <TutorialProvider tutorialStatus={tutorialStatus}>
                  <AppShell webUpdate={webUpdate}>
                    <Outlet />
                  </AppShell>
                </TutorialProvider>
              </MemorizeProvider>
            </StagedOnboardingProvider>
            <Toaster />
          </TooltipProvider>
        </TabProvider>
      </ThemeProvider>
    );
  }

  return (
    <>
      {content}
      {isAuthenticated && <ServerClockCheckIn />}

      {__IS_PREVIEW__ && (
        <div className="fixed bottom-2 left-2 z-50 rounded bg-amber-500/90 px-2 py-1 text-xs font-medium text-black">
          Preview Mode
        </div>
      )}

      {refreshPrompt}

      {!splashGone && !isPublicPath && (
        <div
          data-testid="app-splash-overlay"
          className="animate-splash-exit pointer-events-none fixed inset-0 z-50"
          onAnimationEnd={() => setSplashGone(true)}
        >
          <HeroBackdrop />
        </div>
      )}
    </>
  );
}
