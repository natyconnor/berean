import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { convexMock } from "@/test/convex-mock";
import { packRow } from "@/test/fixtures";

import { api } from "../../convex/_generated/api";
import { useMemoryExit } from "./use-memory-back";

const navigate = vi.fn();
const getPack = convexMock.query(api.packs.get);

vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => navigate,
}));

vi.mock("convex/react", () => import("@/test/convex-mock"));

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
    back.mockReset();
    back.mockImplementation(() => {});
  });

  it("navigates with replace instead of history.back and uses loaded pack name", async () => {
    getPack.mockReturnValue(packRow("merced", { name: "Merced Team" }));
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
    getPack.mockReturnValue(null);
    render(<ExitButton returnTo="/memory/deletedpack" />);

    await userEvent.click(
      screen.getByRole("button", { name: "Back to Memory" }),
    );

    expect(navigate).toHaveBeenCalledWith({ href: "/memory", replace: true });
    expect(back).not.toHaveBeenCalled();
  });
});
