import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { StrictMode } from "react";
import {
  Link,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  redirect,
} from "@tanstack/react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RootRouteComponent } from "@/components/routes/root-route-component";
import { useTutorial } from "@/components/tutorial/tutorial-context";
import { useTabs } from "@/lib/use-tabs";
import {
  convexMock,
  useConvexAuth,
  useConvexConnectionState,
} from "@/test/convex-mock";
import { onboardingStatus } from "@/test/fixtures";
import { api } from "../../../convex/_generated/api";
import { canonicalRedirectHref } from "../../../shared/http-routes";

vi.mock("convex/react", () => import("@/test/convex-mock"));
vi.mock("convex-helpers/react/cache", () => import("@/test/convex-mock"));

vi.mock("@/hooks/use-dismiss-splash", () => ({
  useDismissSplashBackdrop: () => undefined,
}));

vi.mock("@/hooks/use-preview-auto-sign-in", () => ({
  usePreviewAutoSignIn: () => undefined,
}));

vi.mock("@/hooks/use-app-version-monitor", () => ({
  useAppVersionMonitor: () => ({
    latestVersion: null,
    showRefreshPrompt: false,
    refreshToLatestVersion: vi.fn(),
  }),
}));

vi.mock("@/components/login-page", () => ({
  LoginPage: () => <div>Sign in</div>,
}));

vi.mock("@/components/layout/app-shell", () => ({
  AppShell: ({ children }: { children: ReactNode }) => (
    <div data-testid="app-shell">{children}</div>
  ),
}));

vi.mock("@/lib/tab-context", async () => {
  const React = await import("react");
  const { TabContext } = await import("@/lib/tab-context-internal");
  const value = {
    tabs: [],
    activeTabId: null,
    backPassageId: "John-1",
    searchModeActive: false,
    openTab: () => undefined,
    navigateActiveTab: () => undefined,
    closeTab: () => undefined,
    reorderTabs: () => undefined,
    setActiveTab: () => undefined,
    setSearchModeActive: () => undefined,
  };
  return {
    TabProvider: ({ children }: { children: ReactNode }) =>
      React.createElement(TabContext.Provider, { value }, children),
  };
});

vi.mock("@/components/tutorial/tutorial-provider", async () => {
  const React = await import("react");
  const { TutorialContext } =
    await import("@/components/tutorial/tutorial-context");
  const value = {
    activeTour: null,
    activeStep: null,
    startTour: () => undefined,
    isTourActive: () => false,
    isStepActive: () => false,
    isFocusModeTutorialComplete: true,
    finishedMainTourBeforeMemorizeStep: false,
  };
  return {
    TutorialProvider: ({ children }: { children: ReactNode }) =>
      React.createElement(TutorialContext.Provider, { value }, children),
  };
});

vi.mock("@/components/tutorial/staged-onboarding-provider", () => ({
  StagedOnboardingProvider: ({ children }: { children: ReactNode }) => children,
}));

function SettingsPageProbe() {
  useTutorial();
  useTabs();
  return (
    <div>
      <h1>Settings</h1>
      <Link to="/privacy">Privacy Policy</Link>
      <Link to="/terms">Terms of Service</Link>
      <Link to="/license">License</Link>
    </div>
  );
}

function providerErrorText(value: unknown): string | undefined {
  const text = value instanceof Error ? value.message : String(value);
  if (
    text.includes("useTutorial must be used within TutorialProvider") ||
    text.includes("useTabs must be used within TabProvider")
  ) {
    return text;
  }
  return undefined;
}

/** Renders the app's root route at `initialPath`, with a probe for each page. */
function renderAt(initialPath: string) {
  const rootRoute = createRootRoute({
    component: RootRouteComponent,
    beforeLoad: ({ location }) => {
      const href = canonicalRedirectHref(
        location.pathname,
        location.searchStr,
        location.hash,
      );
      if (href) {
        redirect({ href, replace: true, throw: true });
      }
    },
    errorComponent: ({ error }) => (
      <div data-testid="route-error">
        {error instanceof Error ? error.message : String(error)}
      </div>
    ),
  });

  const routeTree = rootRoute.addChildren([
    createRoute({
      getParentRoute: () => rootRoute,
      path: "/settings",
      component: SettingsPageProbe,
    }),
    createRoute({
      getParentRoute: () => rootRoute,
      path: "/privacy",
      component: () => <h1>Privacy Policy</h1>,
    }),
    createRoute({
      getParentRoute: () => rootRoute,
      path: "/terms",
      component: () => <h1>Terms of Service</h1>,
    }),
    createRoute({
      getParentRoute: () => rootRoute,
      path: "/license",
      component: () => <h1>License</h1>,
    }),
  ]);

  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [initialPath] }),
  });
  render(
    <StrictMode>
      <RouterProvider router={router} />
    </StrictMode>,
  );
  return router;
}

describe("Settings to legal page navigation", () => {
  const loggedProviderErrors: string[] = [];

  beforeEach(() => {
    useConvexConnectionState.mockReturnValue({
      isWebSocketConnected: false,
      hasInflightRequests: false,
    });
    convexMock
      .query(api.onboarding.getOnboardingStatus)
      .mockReturnValue(onboardingStatus());
    loggedProviderErrors.length = 0;
    vi.spyOn(console, "error").mockImplementation((...args: unknown[]) => {
      for (const arg of args) {
        const text = providerErrorText(arg);
        if (text) loggedProviderErrors.push(text);
      }
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  function expectNoProviderErrors() {
    expect(screen.queryByTestId("route-error")).not.toBeInTheDocument();
    expect(loggedProviderErrors).toEqual([]);
  }

  it.each(["Privacy Policy", "Terms of Service", "License"])(
    "does not throw provider errors when opening %s from Settings",
    async (page) => {
      renderAt("/settings");
      const user = userEvent.setup();

      expect(
        await screen.findByRole("heading", { name: "Settings" }),
      ).toBeInTheDocument();

      await user.click(screen.getByRole("link", { name: page }));

      expect(
        await screen.findByRole("heading", { name: page }),
      ).toBeInTheDocument();
      expectNoProviderErrors();
    },
  );

  it("does not throw provider errors on browser Forward from Settings to a legal page", async () => {
    const router = renderAt("/settings");

    expect(
      await screen.findByRole("heading", { name: "Settings" }),
    ).toBeInTheDocument();

    await act(async () => {
      await router.navigate({ to: "/privacy" });
    });
    expect(
      await screen.findByRole("heading", { name: "Privacy Policy" }),
    ).toBeInTheDocument();
    expectNoProviderErrors();

    act(() => {
      router.history.back();
    });
    expect(
      await screen.findByRole("heading", { name: "Settings" }),
    ).toBeInTheDocument();
    expectNoProviderErrors();

    act(() => {
      router.history.forward();
    });

    expect(
      await screen.findByRole("heading", { name: "Privacy Policy" }),
    ).toBeInTheDocument();
    expectNoProviderErrors();
  });

  it("does not throw provider errors when moving from Terms to Privacy", async () => {
    const router = renderAt("/terms");

    expect(
      await screen.findByRole("heading", { name: "Terms of Service" }),
    ).toBeInTheDocument();

    await act(async () => {
      await router.navigate({ to: "/privacy" });
    });

    expect(
      await screen.findByRole("heading", { name: "Privacy Policy" }),
    ).toBeInTheDocument();
    expectNoProviderErrors();
  });

  it("serves /license signed out without the login page", async () => {
    useConvexAuth.mockReturnValue({ isAuthenticated: false, isLoading: false });
    renderAt("/license");

    expect(
      await screen.findByRole("heading", { name: "License" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Sign in")).not.toBeInTheDocument();
    expect(screen.queryByTestId("app-splash-overlay")).not.toBeInTheDocument();
    expectNoProviderErrors();
  });

  it("loads Settings after a legal page without the splash overlay", async () => {
    const router = renderAt("/privacy");

    expect(
      await screen.findByRole("heading", { name: "Privacy Policy" }),
    ).toBeInTheDocument();
    expect(screen.queryByTestId("app-splash-overlay")).not.toBeInTheDocument();

    await act(async () => {
      await router.navigate({ to: "/settings" });
    });

    expect(
      await screen.findByRole("heading", { name: "Settings" }),
    ).toBeInTheDocument();
    expect(screen.queryByTestId("app-splash-overlay")).not.toBeInTheDocument();
    expectNoProviderErrors();
  });
});
