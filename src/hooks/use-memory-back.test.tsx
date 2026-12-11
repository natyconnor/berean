import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useMemoryExit } from "./use-memory-back";

const navigate = vi.fn();
const queryState = vi.hoisted(() => ({
  pack: undefined as { name: string } | null | undefined,
  verse: undefined as
    | {
        book: string;
        chapter: number;
        startVerse: number;
        endVerse: number;
      }
    | null
    | undefined,
}));

vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => navigate,
}));

vi.mock("convex/react", () => ({
  useQuery: (_query: unknown, args: unknown) => {
    if (args === "skip") return undefined;
    if (args && typeof args === "object" && "id" in args) {
      return queryState.pack;
    }
    if (args && typeof args === "object" && "verseRefId" in args) {
      return queryState.verse;
    }
    return undefined;
  },
}));

vi.mock("@/hooks/use-live-now", () => ({
  useLiveNow: () => 0,
}));

function ExitButton({
  returnTo,
  fallbackHref,
}: {
  returnTo?: string;
  fallbackHref?: string;
}) {
  const exit = useMemoryExit(returnTo, fallbackHref);
  return (
    <button type="button" onClick={exit.go}>
      {exit.label}
    </button>
  );
}

describe("useMemoryExit", () => {
  const back = vi.spyOn(window.history, "back");

  beforeEach(() => {
    navigate.mockReset();
    queryState.pack = undefined;
    queryState.verse = undefined;
    back.mockReset();
    back.mockImplementation(() => {});
  });

  it("navigates with replace instead of history.back and uses loaded pack name", async () => {
    queryState.pack = { name: "Merced Team" };
    render(<ExitButton fallbackHref="/memory/merced" />);

    await userEvent.click(
      screen.getByRole("button", { name: "Back to Merced Team" }),
    );

    expect(navigate).toHaveBeenCalledWith({
      href: "/memory/merced",
      replace: true,
    });
    expect(back).not.toHaveBeenCalled();
  });

  it("falls back to Memory when a referenced pack has been deleted", async () => {
    queryState.pack = null;
    render(<ExitButton returnTo="/memory/deletedpack" />);

    await userEvent.click(
      screen.getByRole("button", { name: "Back to Memory" }),
    );

    expect(navigate).toHaveBeenCalledWith({ href: "/memory", replace: true });
    expect(back).not.toHaveBeenCalled();
  });
});
