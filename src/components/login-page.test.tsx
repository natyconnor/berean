import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { DESKTOP_AUTH_REDIRECT_PATH } from "@/lib/desktop-platform";
import { STORAGE_KEY as TABS_STORAGE_KEY } from "@/lib/tab-context-internal";
import { isWebSignInReturn } from "@/lib/web-sign-in-return";

import { LoginPage } from "./login-page";

const mocks = vi.hoisted(() => ({
  aboutAction: null as ReactNode,
  signIn: vi.fn(),
  logInteraction:
    vi.fn<
      (
        category: string,
        action: string,
        details?: Record<string, unknown>,
      ) => void
    >(),
}));

vi.mock("@convex-dev/auth/react", () => ({
  useAuthActions: () => ({ signIn: mocks.signIn }),
}));

vi.mock("@tanstack/react-router", () => ({
  Link: ({
    to,
    params,
    children,
    className,
  }: {
    to: string;
    params?: { passageId: string };
    children: ReactNode;
    className?: string;
  }) => (
    <a
      href={params ? to.replace("$passageId", params.passageId) : to}
      className={className}
    >
      {children}
    </a>
  ),
}));

vi.mock("@/components/login-page-atmosphere", () => ({
  LoginPageAtmosphere: () => null,
}));

// It repeats the sign-in button, so its action is only kept, not shown;
// `home/home-page-about.test.tsx` covers the rest.
vi.mock("@/components/home/home-page-about", () => ({
  HomePageAbout: ({ action }: { action: ReactNode }) => {
    mocks.aboutAction = action;
    return <div data-testid="home-page-about" />;
  },
}));

vi.mock("@/lib/dev-log", () => ({
  devLog: { error: vi.fn() },
  logInteraction: mocks.logInteraction,
}));

const WAITING_TEXT = "Finish signing in in your browser";
const DESKTOP_REDIRECT = new RegExp(
  `^${DESKTOP_AUTH_REDIRECT_PATH.replace(".", "\\.")}\\?signInAttempt=[\\w-]{16,64}$`,
);

function loggedActions(): string[] {
  return mocks.logInteraction.mock.calls.map(([, action]) => action);
}

beforeEach(() => {
  mocks.signIn.mockReset();
  mocks.logInteraction.mockReset();
  // Convex Auth resolves once it has pointed the page at the provider.
  mocks.signIn.mockResolvedValue({ signingIn: false });
});

afterEach(() => {
  delete window.bereanDesktop;
  localStorage.clear();
  sessionStorage.clear();
});

describe("LoginPage signed in on the web", () => {
  it("shows Enter Berean, linked to the first open tab, instead of Sign in", () => {
    localStorage.setItem(
      TABS_STORAGE_KEY,
      JSON.stringify([{ id: "t1", passageId: "Romans-8", label: "Romans 8" }]),
    );
    render(<LoginPage isSignedIn />);

    const enter = screen.getByRole("link", { name: "Enter Berean" });
    expect(enter).toHaveAttribute("href", "/passage/Romans-8");
    expect(
      screen.queryByRole("button", { name: /Sign in with Google/ }),
    ).not.toBeInTheDocument();
  });

  it("falls back to John 1 when no tabs are saved", () => {
    render(<LoginPage isSignedIn />);

    expect(screen.getByRole("link", { name: "Enter Berean" })).toHaveAttribute(
      "href",
      "/passage/John-1",
    );
  });

  it("shows only Loading… until auth is known", () => {
    render(<LoginPage isLoading isSignedIn />);

    expect(screen.getByText("Loading…")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Enter Berean" })).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
  });
});

describe("LoginPage about section", () => {
  const arrow = () =>
    screen.queryByRole("button", { name: "Read about Berean" });

  it("sits below the opening screen on the web, with an arrow to it", () => {
    render(<LoginPage />);
    expect(screen.getByTestId("home-page-about")).toBeInTheDocument();
    expect(arrow()).toBeInTheDocument();
  });

  it("waits until auth is known", () => {
    render(<LoginPage isLoading />);
    expect(screen.queryByTestId("home-page-about")).toBeNull();
    expect(arrow()).toBeNull();
  });

  it("offers the sample chapter only to people who aren't signed in", () => {
    const { rerender } = render(<LoginPage />);
    const about = render(mocks.aboutAction);
    const sampleLink = () =>
      about.queryByRole("link", { name: "Explore a sample chapter" });
    expect(sampleLink()).toHaveAttribute("href", "/sample");

    rerender(<LoginPage isSignedIn />);
    about.rerender(mocks.aboutAction);
    expect(sampleLink()).toBeNull();
  });

  it("is left out of the Mac app", () => {
    window.bereanDesktop = { isDesktop: true, platform: "darwin" };
    render(<LoginPage />);
    expect(screen.queryByTestId("home-page-about")).toBeNull();
    expect(arrow()).toBeNull();
  });
});

describe("LoginPage sign-in on the web", () => {
  it("starts Google sign-in with no redirect override and keeps the spinner", async () => {
    const user = userEvent.setup();
    render(<LoginPage />);

    await user.click(
      screen.getByRole("button", { name: "Sign in with Google" }),
    );

    expect(mocks.signIn).toHaveBeenCalledTimes(1);
    expect(mocks.signIn).toHaveBeenCalledWith("google");
    // Coming back from Google goes into the app, not the landing page.
    expect(isWebSignInReturn()).toBe(true);
    await waitFor(() => {
      expect(loggedActions()).toContain("sign-in-completed");
    });
    // The browser is navigating to Google; the button stays busy until then.
    expect(screen.getByRole("button", { name: "Signing in…" })).toBeDisabled();
    expect(screen.queryByText(WAITING_TEXT)).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Open browser again" }),
    ).not.toBeInTheDocument();
    expect(loggedActions()).not.toContain("sign-in-handed-off-to-browser");
  });
});

const MAC_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15";
const WINDOWS_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

function stubUserAgent(userAgent: string) {
  vi.spyOn(window.navigator, "userAgent", "get").mockReturnValue(userAgent);
}

function downloadLink(): HTMLElement | null {
  return screen.queryByRole("link", { name: "Download for Mac" });
}

describe("LoginPage Download for Mac", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("sits after Sign in with Google on a Mac, linking to /download", () => {
    stubUserAgent(MAC_UA);
    render(<LoginPage />);

    const signIn = screen.getByRole("button", { name: "Sign in with Google" });
    const download = downloadLink();
    expect(download).toHaveAttribute("href", "/download");
    expect(
      signIn.compareDocumentPosition(download as HTMLElement) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("sits after Enter Berean when signed in on a Mac", () => {
    stubUserAgent(MAC_UA);
    render(<LoginPage isSignedIn />);

    const enter = screen.getByRole("link", { name: "Enter Berean" });
    expect(enter.nextElementSibling).toBe(downloadLink());
  });

  it("stays clickable while Signing in… shows", async () => {
    stubUserAgent(MAC_UA);
    mocks.signIn.mockReturnValue(new Promise(() => {}));
    const user = userEvent.setup();
    render(<LoginPage />);

    await user.click(
      screen.getByRole("button", { name: "Sign in with Google" }),
    );

    expect(screen.getByRole("button", { name: "Signing in…" })).toBeDisabled();
    expect(downloadLink()).toHaveAttribute("href", "/download");
    expect(downloadLink()).not.toHaveAttribute("aria-disabled");
  });

  it("shows with the connection trouble box too", () => {
    stubUserAgent(MAC_UA);
    render(<LoginPage authBootstrapStalled onRetryConnection={() => {}} />);

    expect(screen.getByText(/Having trouble connecting/)).toBeInTheDocument();
    expect(downloadLink()).toBeInTheDocument();
  });

  it("is absent off a Mac and inside the Mac app", () => {
    stubUserAgent(WINDOWS_UA);
    const { unmount } = render(<LoginPage />);
    expect(downloadLink()).toBeNull();
    unmount();

    stubUserAgent(MAC_UA);
    window.bereanDesktop = { isDesktop: true, platform: "darwin" };
    render(<LoginPage />);
    expect(downloadLink()).toBeNull();
  });
});

describe("LoginPage sign-in in the desktop app", () => {
  beforeEach(() => {
    window.bereanDesktop = { isDesktop: true, platform: "darwin" };
  });

  it("sends the browser back to the hand-off page and shows the waiting state", async () => {
    const user = userEvent.setup();
    render(<LoginPage />);

    await user.click(
      screen.getByRole("button", { name: "Sign in with Google" }),
    );

    expect(mocks.signIn).toHaveBeenCalledTimes(1);
    expect(mocks.signIn).toHaveBeenCalledWith("google", {
      redirectTo: expect.stringMatching(DESKTOP_REDIRECT) as unknown,
    });
    expect(await screen.findByText(WAITING_TEXT)).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Sign in with Google|Signing in/ }),
    ).not.toBeInTheDocument();
    expect(isWebSignInReturn()).toBe(false);
    expect(loggedActions()).toContain("sign-in-handed-off-to-browser");
    expect(loggedActions()).not.toContain("sign-in-completed");
  });

  it("restarts sign-in from Open browser again", async () => {
    const user = userEvent.setup();
    render(<LoginPage />);

    await user.click(
      screen.getByRole("button", { name: "Sign in with Google" }),
    );
    const again = await screen.findByRole("button", {
      name: "Open browser again",
    });
    expect(again).toBeEnabled();

    await user.click(again);

    expect(mocks.signIn).toHaveBeenCalledTimes(2);
    // Each attempt gets its own id, so only the newest tab's code is redeemed.
    const redirects = mocks.signIn.mock.calls.map(
      (call) => (call[1] as { redirectTo: string }).redirectTo,
    );
    expect(redirects[1]).toMatch(DESKTOP_REDIRECT);
    expect(redirects[1]).not.toBe(redirects[0]);
    expect(screen.getByText(WAITING_TEXT)).toBeInTheDocument();
    expect(
      await screen.findByRole("button", { name: "Open browser again" }),
    ).toBeEnabled();
  });

  it("returns to the sign-in button when starting sign-in fails", async () => {
    mocks.signIn.mockRejectedValueOnce(new Error("network down"));
    const user = userEvent.setup();
    render(<LoginPage />);

    await user.click(
      screen.getByRole("button", { name: "Sign in with Google" }),
    );

    await waitFor(() => {
      expect(loggedActions()).toContain("sign-in-failed");
    });
    expect(
      screen.getByRole("button", { name: "Sign in with Google" }),
    ).toBeEnabled();
    expect(screen.queryByText(WAITING_TEXT)).not.toBeInTheDocument();
  });
});
