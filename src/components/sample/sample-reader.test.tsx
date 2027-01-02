import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ConvexProvider, type ConvexReactClient } from "convex/react";
import type { ComponentProps, ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { PassageView } from "@/components/passage/passage-view";
import { useTabs } from "@/lib/use-tabs";
import { SampleReader } from "./sample-reader";
import { changeSampleWork } from "./sample-work";

const mocks = vi.hoisted(() => ({ navigate: vi.fn(), passageView: vi.fn() }));

vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => mocks.navigate,
}));
vi.mock("@convex-dev/auth/react", () => ({
  useAuthActions: () => ({ signIn: vi.fn() }),
}));
vi.mock("@/components/layout/app-surface", () => ({
  AppSurface: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("./sample-bar", () => ({ SampleBar: () => null }));
vi.mock("@/components/passage/passage-view", () => ({
  PassageView: (props: ComponentProps<typeof PassageView>) => {
    mocks.passageView(props);
    const { navigateActiveTab } = useTabs();
    return (
      <>
        <button onClick={() => navigateActiveTab("John-2", "John 2")}>
          Next chapter
        </button>
        <button
          onClick={() =>
            navigateActiveTab("John-1", "John 1", {
              startVerse: 45,
              endVerse: 45,
            })
          }
        >
          Verse 45
        </button>
      </>
    );
  },
}));

function renderSample() {
  return render(
    <ConvexProvider client={{} as ConvexReactClient}>
      <SampleReader focusRange={null} />
    </ConvexProvider>,
  );
}

beforeEach(() => {
  localStorage.clear();
  mocks.navigate.mockReset();
  mocks.passageView.mockReset();
});

afterEach(() => localStorage.clear());

describe("SampleReader", () => {
  it("opens the example note without tinting its verse", () => {
    renderSample();
    expect(mocks.passageView).toHaveBeenLastCalledWith(
      expect.objectContaining({
        focusRange: null,
        openNotesInRange: { startVerse: 1, endVerse: 1 },
      }),
    );
  });

  it("opens nothing once the visitor has work of their own", () => {
    changeSampleWork((work) => ({
      ...work,
      hearts: [{ id: "s1", startVerse: 14, endVerse: 14, createdAt: 1 }],
    }));
    renderSample();
    expect(mocks.passageView).toHaveBeenLastCalledWith(
      expect.objectContaining({ focusRange: null, openNotesInRange: null }),
    );
  });

  it("asks for an account instead of opening another chapter", async () => {
    renderSample();
    await userEvent.click(screen.getByRole("button", { name: "Next chapter" }));
    expect(
      screen.getByRole("dialog", { name: "John 2 needs a free account" }),
    ).toHaveTextContent(
      "Everything you’ve written here will be loaded into your account.",
    );
    expect(mocks.navigate).not.toHaveBeenCalled();
  });

  it("goes to another verse of John 1 without asking", async () => {
    renderSample();
    await userEvent.click(screen.getByRole("button", { name: "Verse 45" }));
    expect(mocks.navigate).toHaveBeenCalledWith({
      to: "/sample",
      search: { startVerse: 45, endVerse: 45 },
    });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
