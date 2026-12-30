import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import type {
  BereanDesktopBridge,
  DesktopHistoryState,
} from "@/lib/desktop-platform";
import { HistoryButtons } from "./history-buttons";

function installShell(initial: DesktopHistoryState) {
  let current: ((state: DesktopHistoryState) => void) | null = null;
  const bridge = {
    isDesktop: true,
    platform: "darwin",
    subscribeToHistory: (listener: (state: DesktopHistoryState) => void) => {
      current = listener;
      listener(initial);
      return () => {
        current = null;
      };
    },
    goBack: vi.fn(),
    goForward: vi.fn(),
  } satisfies BereanDesktopBridge;
  window.bereanDesktop = bridge;
  return {
    bridge,
    push(state: DesktopHistoryState) {
      act(() => current?.(state));
    },
  };
}

function renderButtons() {
  return render(
    <TooltipProvider>
      <HistoryButtons />
    </TooltipProvider>,
  );
}

afterEach(() => {
  delete window.bereanDesktop;
});

describe("HistoryButtons", () => {
  it("renders nothing on the website", () => {
    const { container } = renderButtons();
    expect(container).toBeEmptyDOMElement();
  });

  it("renders nothing on a shell without history support", () => {
    window.bereanDesktop = { isDesktop: true, platform: "darwin" };
    const { container } = renderButtons();
    expect(container).toBeEmptyDOMElement();
  });

  it("enables each button only when it can move", () => {
    const shell = installShell({ canGoBack: true, canGoForward: false });
    renderButtons();
    expect(screen.getByRole("button", { name: "Back" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Forward" })).toBeDisabled();

    shell.push({ canGoBack: false, canGoForward: true });
    expect(screen.getByRole("button", { name: "Back" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Forward" })).toBeEnabled();
  });

  it("asks the shell to navigate", async () => {
    const user = userEvent.setup();
    const { bridge } = installShell({ canGoBack: true, canGoForward: true });
    renderButtons();

    await user.click(screen.getByRole("button", { name: "Back" }));
    expect(bridge.goBack).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole("button", { name: "Forward" }));
    expect(bridge.goForward).toHaveBeenCalledTimes(1);
  });
});
