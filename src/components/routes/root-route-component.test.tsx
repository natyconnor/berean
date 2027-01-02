import { act, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RootRouteComponent } from "@/components/routes/root-route-component";
import {
  convexMock,
  LOADING,
  useConvexAuth,
  useConvexConnectionState,
} from "@/test/convex-mock";
import { onboardingStatus } from "@/test/fixtures";
import { api } from "../../../convex/_generated/api";
import { HOME_PAGE_TITLE } from "../../../shared/home-page-copy";

const { locationState, versionState, loginPaints } = vi.hoisted(() => ({
  loginPaints: [] as string[],
  locationState: { pathname: "/privacy", searchStr: "" },
  versionState: {
    latestVersion: null as { buildId: string; appVersion: string } | null,
  },
}));

const authState = { isAuthenticated: false, isLoading: false };
const getOnboardingStatus = convexMock.query(
  api.onboarding.getOnboardingStatus,
);
const ensureNoteMilestones = convexMock.mutation(
  api.onboarding.ensureNoteMilestones,
);

vi.mock("convex/react", () => import("@/test/convex-mock"));
vi.mock("convex-helpers/react/cache", () => import("@/test/convex-mock"));

vi.mock("@tanstack/react-router", async () => {
  const React = await import("react");
  return {
    Outlet: () =>
      React.createElement(
        "div",
        { "data-testid": "route-outlet" },
        locationState.pathname,
      ),
    useLocation: () => locationState,
    useMatches: () => [{ pathname: locationState.pathname }],
    useNavigate: () => vi.fn(),
    useCanGoBack: () => false,
    Link: React.forwardRef<
      HTMLAnchorElement,
      React.AnchorHTMLAttributes<HTMLAnchorElement> & { to: string }
    >(function Link({ to, children, ...props }, ref) {
      return (
        <a ref={ref} href={to} {...props}>
          {children}
        </a>
      );
    }),
  };
});

vi.mock("@/hooks/use-dismiss-splash", () => ({
  useDismissSplashBackdrop: () => undefined,
}));

vi.mock("@/hooks/use-preview-auto-sign-in", () => ({
  usePreviewAutoSignIn: () => undefined,
}));

vi.mock("@/hooks/use-app-version-monitor", () => ({
  useAppVersionMonitor: () => ({
    latestVersion: versionState.latestVersion,
    showRefreshPrompt: versionState.latestVersion !== null,
    refreshToLatestVersion: vi.fn(),
  }),
}));

vi.mock("@/components/login-page", () => ({
  LoginPage: ({
    isLoading,
    isSignedIn,
  }: {
    isLoading?: boolean;
    isSignedIn?: boolean;
  }) => {
    const text = isLoading
      ? "Loading…"
      : isSignedIn
        ? "Enter Berean"
        : "Sign in";
    loginPaints.push(text);
    return <div data-testid="login-page">{text}</div>;
  },
}));

vi.mock("@/components/layout/app-shell", () => ({
  AppShell: ({
    children,
    webUpdate,
  }: {
    children: ReactNode;
    webUpdate?: { buildId: string } | null;
  }) => (
    <div data-testid="app-shell" data-web-update={webUpdate?.buildId ?? ""}>
      {children}
    </div>
  ),
}));

vi.mock("@/components/sample/bring-over-sample-work", () => ({
  BringOverSampleWork: () => <div data-testid="bring-over" />,
}));

vi.mock("@/lib/tab-context", () => ({
  TabProvider: ({ children }: { children: ReactNode }) => children,
}));

vi.mock("@/components/tutorial/tutorial-provider", () => ({
  TutorialProvider: ({ children }: { children: ReactNode }) => children,
}));

vi.mock("@/components/tutorial/staged-onboarding-provider", () => ({
  StagedOnboardingProvider: ({ children }: { children: ReactNode }) => children,
}));

beforeEach(() => {
  useConvexAuth.mockReturnValue(authState);
  useConvexConnectionState.mockReturnValue({
    isWebSocketConnected: false,
    hasInflightRequests: false,
  });
  getOnboardingStatus.mockReturnValue(onboardingStatus());
  ensureNoteMilestones.mockResolvedValue(null);
});

afterEach(() => {
  authState.isAuthenticated = false;
  authState.isLoading = false;
  locationState.pathname = "/privacy";
  locationState.searchStr = "";
  versionState.latestVersion = null;
  loginPaints.length = 0;
  sessionStorage.clear();
  window.history.replaceState(null, "", "/");
  delete window.bereanDesktop;
  Reflect.deleteProperty(window.navigator, "standalone");
  vi.useRealTimers();
});

function splashOverlay() {
  return screen.queryByTestId("app-splash-overlay");
}

describe("RootRouteComponent page title", () => {
  it("names the app on the home page and goes back to Berean elsewhere", () => {
    locationState.pathname = "/";
    const { rerender } = render(<RootRouteComponent />);
    expect(document.title).toBe(HOME_PAGE_TITLE);

    locationState.pathname = "/privacy";
    rerender(<RootRouteComponent />);
    expect(document.title).toBe("Berean");
  });
});

describe("RootRouteComponent sample chapter", () => {
  it("opens signed out, without the splash overlay or the app around it", () => {
    locationState.pathname = "/sample";
    render(<RootRouteComponent />);

    expect(screen.getByTestId("route-outlet")).toHaveTextContent("/sample");
    expect(splashOverlay()).not.toBeInTheDocument();
    expect(screen.queryByTestId("login-page")).not.toBeInTheDocument();
    expect(screen.queryByTestId("app-shell")).not.toBeInTheDocument();
  });

  it("brings over what was written there only once signed in to the app", () => {
    locationState.pathname = "/passage/John-1";
    const signedOut = render(<RootRouteComponent />);
    expect(screen.queryByTestId("bring-over")).not.toBeInTheDocument();
    signedOut.unmount();

    authState.isAuthenticated = true;
    render(<RootRouteComponent />);
    expect(screen.getByTestId("bring-over")).toBeInTheDocument();
  });
});

describe("RootRouteComponent legal navigation", () => {
  it("loads a passage after a signed-out visit to a legal page without the splash overlay", () => {
    const { rerender } = render(<RootRouteComponent />);

    expect(screen.getByTestId("route-outlet")).toHaveTextContent("/privacy");
    expect(splashOverlay()).not.toBeInTheDocument();

    locationState.pathname = "/passage/John-1";
    rerender(<RootRouteComponent />);

    expect(screen.getByTestId("login-page")).toHaveTextContent("Sign in");
    expect(splashOverlay()).not.toBeInTheDocument();
  });

  it("loads a passage after a signed-in visit to a legal page without the splash overlay", () => {
    authState.isAuthenticated = true;
    const { rerender } = render(<RootRouteComponent />);

    expect(screen.getByTestId("route-outlet")).toHaveTextContent("/privacy");
    expect(splashOverlay()).not.toBeInTheDocument();

    locationState.pathname = "/passage/John-1";
    rerender(<RootRouteComponent />);

    expect(screen.getByTestId("app-shell")).toBeInTheDocument();
    expect(screen.getByTestId("route-outlet")).toHaveTextContent(
      "/passage/John-1",
    );
    expect(splashOverlay()).not.toBeInTheDocument();
  });

  it("clears a protected-route splash overlay even if animationend never fires", () => {
    vi.useFakeTimers();
    locationState.pathname = "/passage/John-1";
    render(<RootRouteComponent />);

    expect(splashOverlay()).toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(800);
    });
    expect(splashOverlay()).not.toBeInTheDocument();
    expect(screen.getByTestId("login-page")).toHaveTextContent("Sign in");
    vi.useRealTimers();
  });

  it("waits for the note totals row and asks the server to build it", () => {
    authState.isAuthenticated = true;
    locationState.pathname = "/passage/John-1";
    getOnboardingStatus.mockReturnValue(null);
    const { rerender } = render(<RootRouteComponent />);

    expect(screen.queryByTestId("app-shell")).not.toBeInTheDocument();
    expect(ensureNoteMilestones).toHaveBeenCalledTimes(1);

    getOnboardingStatus.mockReturnValue(onboardingStatus());
    rerender(<RootRouteComponent />);
    expect(screen.getByTestId("app-shell")).toBeInTheDocument();
    expect(ensureNoteMilestones).toHaveBeenCalledTimes(1);
  });

  it("does not call the note totals backfill once the row exists", () => {
    authState.isAuthenticated = true;
    locationState.pathname = "/passage/John-1";
    render(<RootRouteComponent />);

    expect(screen.getByTestId("app-shell")).toBeInTheDocument();
    expect(ensureNoteMilestones).not.toHaveBeenCalled();
  });
});

describe("RootRouteComponent home page", () => {
  /** Auth resolves to signed in after the splash minimum, as on a real load. */
  function finishSignedInLoad(rerender: () => void) {
    act(() => {
      vi.advanceTimersByTime(600);
    });
    authState.isLoading = false;
    authState.isAuthenticated = true;
    rerender();
  }

  it("keeps a signed-in website visitor on the landing page without waiting on onboarding", () => {
    authState.isAuthenticated = true;
    locationState.pathname = "/";
    getOnboardingStatus.mockReturnValue(null);
    render(<RootRouteComponent />);

    expect(screen.getByTestId("login-page")).toHaveTextContent("Enter Berean");
    expect(screen.queryByTestId("app-shell")).not.toBeInTheDocument();
    expect(loginPaints).not.toContain("Sign in");
  });

  it("shows Loading… then Enter Berean, never Sign in, while auth loads", () => {
    vi.useFakeTimers();
    authState.isLoading = true;
    locationState.pathname = "/";
    const { rerender } = render(<RootRouteComponent />);
    expect(screen.getByTestId("login-page")).toHaveTextContent("Loading…");

    finishSignedInLoad(() => rerender(<RootRouteComponent />));

    expect(screen.getByTestId("login-page")).toHaveTextContent("Enter Berean");
    expect(loginPaints).not.toContain("Sign in");
  });

  it("sends the Mac app straight into the app from /", () => {
    window.bereanDesktop = { isDesktop: true, platform: "darwin" };
    authState.isAuthenticated = true;
    locationState.pathname = "/";
    render(<RootRouteComponent />);

    expect(screen.getByTestId("app-shell")).toBeInTheDocument();
    expect(screen.getByTestId("route-outlet")).toHaveTextContent("/");
    expect(loginPaints).not.toContain("Enter Berean");
  });

  it("sends the home-screen app straight into the app from /", () => {
    Object.defineProperty(window.navigator, "standalone", {
      configurable: true,
      value: true,
    });
    authState.isAuthenticated = true;
    locationState.pathname = "/";
    render(<RootRouteComponent />);

    expect(screen.getByTestId("app-shell")).toBeInTheDocument();
    expect(loginPaints).not.toContain("Enter Berean");
  });

  it.each([
    ["the login page", "/"],
    ["a legal page", "/privacy"],
    ["a page that doesn't exist", "/no-such-page"],
  ])(
    "answers the Mac app's request to save drafts on %s",
    (_page, pathname) => {
      const stopAnswering = vi.fn();
      const onFlushDrafts = vi.fn(() => stopAnswering);
      window.bereanDesktop = {
        isDesktop: true,
        platform: "darwin",
        onFlushDrafts,
      };
      locationState.pathname = pathname;
      const { unmount } = render(<RootRouteComponent />);

      expect(onFlushDrafts).toHaveBeenCalledTimes(1);
      expect(stopAnswering).not.toHaveBeenCalled();
      unmount();
      expect(stopAnswering).toHaveBeenCalledTimes(1);
    },
  );

  it.each([
    [
      "the sign-in marker",
      () =>
        sessionStorage.setItem("berean.webSignInStartedAt", `${Date.now()}`),
    ],
    [
      "the ?code= callback",
      () => window.history.replaceState(null, "", "/?code=abc"),
    ],
  ])(
    "goes straight into the app after website sign-in (%s)",
    (_label, arrange) => {
      vi.useFakeTimers();
      arrange();
      authState.isLoading = true;
      locationState.pathname = "/";
      const { rerender } = render(<RootRouteComponent />);
      expect(screen.getByTestId("login-page")).toHaveTextContent("Loading…");

      finishSignedInLoad(() => rerender(<RootRouteComponent />));

      expect(screen.getByTestId("app-shell")).toBeInTheDocument();
      expect(loginPaints).not.toContain("Enter Berean");
    },
  );

  it("shows the landing page again on a refresh after sign-in", () => {
    sessionStorage.setItem("berean.webSignInStartedAt", `${Date.now()}`);
    authState.isAuthenticated = true;
    locationState.pathname = "/";
    const { unmount } = render(<RootRouteComponent />);
    expect(screen.getByTestId("app-shell")).toBeInTheDocument();
    unmount();

    render(<RootRouteComponent />);
    expect(screen.getByTestId("login-page")).toHaveTextContent("Enter Berean");
  });

  it("opens an app route directly for a signed-in website visitor", () => {
    authState.isAuthenticated = true;
    locationState.pathname = "/passage/Romans-8";
    render(<RootRouteComponent />);

    expect(screen.getByTestId("app-shell")).toBeInTheDocument();
    expect(screen.getByTestId("route-outlet")).toHaveTextContent(
      "/passage/Romans-8",
    );
    expect(screen.queryByTestId("login-page")).not.toBeInTheDocument();
  });
});

describe("RootRouteComponent web update", () => {
  const NEW_BUILD = { buildId: "build-2", appVersion: "1.23.0" };

  it("keeps the website's corner card, signed in or not", () => {
    versionState.latestVersion = NEW_BUILD;
    locationState.pathname = "/passage/John-1";
    const { rerender } = render(<RootRouteComponent />);
    expect(screen.getByText("An update is available.")).toBeInTheDocument();

    authState.isAuthenticated = true;
    rerender(<RootRouteComponent />);
    expect(screen.getByText("An update is available.")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Refresh now" }),
    ).toBeInTheDocument();
  });

  it("hands a new build to the top bar instead of the card in the Mac app", () => {
    window.bereanDesktop = { isDesktop: true, platform: "darwin" };
    versionState.latestVersion = NEW_BUILD;
    locationState.pathname = "/passage/John-1";
    const { unmount } = render(<RootRouteComponent />);
    // Sign-in screen: no card, and no app shell for an arrow.
    expect(screen.queryByText("An update is available.")).toBeNull();
    expect(screen.queryByTestId("app-shell")).toBeNull();
    unmount();

    authState.isAuthenticated = true;
    render(<RootRouteComponent />);
    expect(screen.queryByText("An update is available.")).toBeNull();
    expect(screen.getByTestId("app-shell")).toHaveAttribute(
      "data-web-update",
      "build-2",
    );
  });
});

describe("RootRouteComponent /admin (A7)", () => {
  const isAllowed = convexMock.query(api.adminStats.isAllowed);
  const getStats = convexMock.query(api.adminStats.get);

  beforeEach(() => {
    locationState.pathname = "/admin";
    isAllowed.mockReturnValue(false);
  });

  it("shows the not-found page signed out, with no stats request", () => {
    render(<RootRouteComponent />);
    expect(
      screen.getByRole("heading", { name: "This page isn't here" }),
    ).toBeInTheDocument();
    expect(document.title).toBe("Page not found · Berean");
    expect(screen.queryByTestId("login-page")).toBeNull();
    expect(getStats).not.toHaveBeenCalled();
    expect(convexMock.lastQueryArgs(api.adminStats.isAllowed)).toBe("skip");
  });

  it("shows the same not-found page for another signed-in account", () => {
    authState.isAuthenticated = true;
    render(<RootRouteComponent />);
    expect(
      screen.getByRole("heading", { name: "This page isn't here" }),
    ).toBeInTheDocument();
    expect(screen.queryByTestId("app-shell")).toBeNull();
    expect(getStats).not.toHaveBeenCalled();
  });

  it("shows the Settings spinner while access is loading", () => {
    authState.isAuthenticated = true;
    isAllowed.mockReturnValue(LOADING);
    const { container } = render(<RootRouteComponent />);
    expect(container.querySelector(".animate-spin")).not.toBeNull();
    expect(screen.queryByText("This page isn't here")).toBeNull();
    expect(getStats).not.toHaveBeenCalled();
  });

  it("opens the app shell for an allowed account", () => {
    authState.isAuthenticated = true;
    isAllowed.mockReturnValue(true);
    render(<RootRouteComponent />);
    expect(screen.getByTestId("app-shell")).toBeInTheDocument();
    expect(screen.getByTestId("route-outlet")).toHaveTextContent("/admin");
  });
});
