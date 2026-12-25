import { fireEvent, render, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";

import { AppShell } from "./app-shell";

vi.mock("@/components/feedback/feedback-fab", () => ({
  FeedbackFab: () => null,
}));
vi.mock("@/components/year-in-review/launch-modal", () => ({
  YearInReviewLaunchModal: () => null,
}));
vi.mock("./mode-dock", () => ({ ModeDock: () => null }));
vi.mock("./tab-bar", () => ({ TabBar: () => null }));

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
