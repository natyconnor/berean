import { act, renderHook } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

import { TabProvider } from "./tab-context";
import { STORAGE_KEY } from "./tab-context-internal";
import { useTabs } from "./use-tabs";

const { navigate } = vi.hoisted(() => ({ navigate: vi.fn() }));

vi.mock("@tanstack/react-router", () => ({
  useLocation: () => ({ pathname: "/passage/Luke-1" }),
  useNavigate: () => navigate,
}));

beforeEach(() => {
  navigate.mockReset();
  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify([
      { id: "a", passageId: "John-1", label: "John 1" },
      { id: "b", passageId: "Mark-1", label: "Mark 1" },
      { id: "c", passageId: "Luke-1", label: "Luke 1" },
    ]),
  );
});

it("goes to the remaining tab after closing an inactive tab, then the active one", () => {
  const { result } = renderHook(() => useTabs(), { wrapper: TabProvider });
  expect(result.current.activeTabId).toBe("c");

  act(() => result.current.closeTab("a"));
  expect(navigate).not.toHaveBeenCalled();

  act(() => result.current.closeTab("c"));
  expect(navigate).toHaveBeenCalledWith(
    expect.objectContaining({ params: { passageId: "Mark-1" } }),
  );
});
