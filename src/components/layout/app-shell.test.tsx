import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { AppShell } from "./app-shell";

const location = vi.hoisted(() => ({ pathname: "/" }));

vi.mock("@tanstack/react-router", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@tanstack/react-router")>();
  return {
    ...actual,
    useLocation: (opts?: { select?: (l: { pathname: string }) => unknown }) =>
      opts?.select ? opts.select(location) : location,
  };
});

vi.mock("@/components/feedback/feedback-fab", () => ({
  FeedbackFab: () => <div data-testid="feedback-fab" />,
}));
vi.mock("@/components/year-in-review/launch-modal", () => ({
  YearInReviewLaunchModal: () => <div data-testid="year-in-review-launch" />,
}));
vi.mock("@/components/pwa/add-to-home-screen-hint", () => ({
  AddToHomeScreenHint: () => <div data-testid="add-to-home-screen-hint" />,
}));
vi.mock("./mode-dock", () => ({
  ModeDock: () => <div data-testid="mode-dock" />,
}));
vi.mock("./tab-bar", () => ({
  TabBar: () => <div data-testid="tab-bar" />,
}));

afterEach(() => {
  location.pathname = "/";
});

it("moves the light on the shell only, and puts it back when the mouse leaves", async () => {
  const { container } = render(<AppShell>Page</AppShell>);
  const shell = container.querySelector<HTMLElement>(".cl-grain-lightfalloff")!;
  const root = document.documentElement;
  const light = (element: HTMLElement) => [
    element.style.getPropertyValue("--cl-light-x"),
    element.style.getPropertyValue("--cl-light-y"),
  ];

  fireEvent.mouseMove(document, {
    clientX: window.innerWidth / 4,
    clientY: window.innerHeight / 2,
  });
  await waitFor(() => expect(light(shell)).toEqual(["25%", "50%"]));
  // On the root element it would restyle the whole page on every move.
  expect(light(root)).toEqual(["", ""]);

  fireEvent.mouseLeave(root);
  expect(light(shell)).toEqual(["", ""]);
});

it("hides tab bar, launch modal, feedback button, and mode dock on Year in Review", () => {
  location.pathname = "/year-in-review";
  render(<AppShell>Page</AppShell>);
  expect(screen.queryByTestId("tab-bar")).not.toBeInTheDocument();
  expect(screen.queryByTestId("year-in-review-launch")).not.toBeInTheDocument();
  expect(screen.queryByTestId("feedback-fab")).not.toBeInTheDocument();
  expect(
    screen.queryByTestId("add-to-home-screen-hint"),
  ).not.toBeInTheDocument();
  expect(screen.queryByTestId("mode-dock")).not.toBeInTheDocument();
});

it("restores app chrome on other routes", () => {
  location.pathname = "/settings";
  render(<AppShell>Page</AppShell>);
  expect(screen.getByTestId("tab-bar")).toBeInTheDocument();
  expect(screen.getByTestId("year-in-review-launch")).toBeInTheDocument();
  expect(screen.getByTestId("feedback-fab")).toBeInTheDocument();
  expect(screen.getByTestId("add-to-home-screen-hint")).toBeInTheDocument();
  expect(screen.getByTestId("mode-dock")).toBeInTheDocument();
});
