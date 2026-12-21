import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { usePassageKeyboardShortcuts } from "./use-passage-keyboard-shortcuts";

function dispatchKey(init: KeyboardEventInit) {
  document.dispatchEvent(
    new KeyboardEvent("keydown", { bubbles: true, ...init }),
  );
}

describe("usePassageKeyboardShortcuts", () => {
  it.each([
    ["event.code", { code: "KeyH", key: "Unidentified" }],
    ["event.key", { code: "", key: "h" }],
  ])("toggles section headers on H via %s", (_label, keyInit) => {
    const onToggleSectionHeaders = vi.fn();

    renderHook(() =>
      usePassageKeyboardShortcuts({
        previous: null,
        next: null,
        navigateActiveTab: vi.fn(),
        onToggleSectionHeaders,
      }),
    );

    act(() => {
      dispatchKey(keyInit);
    });

    expect(onToggleSectionHeaders).toHaveBeenCalledTimes(1);
  });

  it("does not toggle headers while typing in an input", () => {
    const onToggleSectionHeaders = vi.fn();
    const input = document.createElement("input");
    document.body.appendChild(input);

    renderHook(() =>
      usePassageKeyboardShortcuts({
        previous: null,
        next: null,
        navigateActiveTab: vi.fn(),
        onToggleSectionHeaders,
      }),
    );

    act(() => {
      input.dispatchEvent(
        new KeyboardEvent("keydown", {
          bubbles: true,
          code: "KeyH",
          key: "h",
        }),
      );
    });

    expect(onToggleSectionHeaders).not.toHaveBeenCalled();
    input.remove();
  });

  it("still handles h, f, and e when a contenteditable is on the page but not focused", () => {
    const onToggleSectionHeaders = vi.fn();
    const onToggleFocusMode = vi.fn();
    const onToggleExpandAllNotes = vi.fn();
    const editor = document.createElement("div");
    editor.contentEditable = "true";
    editor.setAttribute("role", "textbox");
    document.body.appendChild(editor);

    renderHook(() =>
      usePassageKeyboardShortcuts({
        previous: null,
        next: null,
        navigateActiveTab: vi.fn(),
        onToggleExpandAllNotes,
        onToggleFocusMode,
        onToggleSectionHeaders,
      }),
    );

    act(() => {
      dispatchKey({ code: "KeyH", key: "h" });
      dispatchKey({ code: "KeyF", key: "f" });
      dispatchKey({ code: "KeyE", key: "e" });
    });

    expect(onToggleSectionHeaders).toHaveBeenCalledTimes(1);
    expect(onToggleFocusMode).toHaveBeenCalledTimes(1);
    expect(onToggleExpandAllNotes).toHaveBeenCalledTimes(1);
    editor.remove();
  });

  it("no longer treats C or R as shortcuts", () => {
    const onToggleExpandAllNotes = vi.fn();
    renderHook(() =>
      usePassageKeyboardShortcuts({
        previous: null,
        next: null,
        navigateActiveTab: vi.fn(),
        onToggleExpandAllNotes,
      }),
    );

    const events = [
      new KeyboardEvent("keydown", { bubbles: true, code: "KeyC", key: "c" }),
      new KeyboardEvent("keydown", { bubbles: true, code: "KeyR", key: "r" }),
    ];
    act(() => {
      for (const event of events) document.dispatchEvent(event);
    });

    expect(onToggleExpandAllNotes).not.toHaveBeenCalled();
    expect(events.every((event) => !event.defaultPrevented)).toBe(true);
  });
});
