import { beforeEach, describe, expect, it } from "vitest";

import {
  readSearchWorkspaceState,
  writeSearchWorkspaceParams,
  writeSearchWorkspaceScroll,
} from "./search-workspace-state";

// A `.tsx` file so it runs in jsdom, for localStorage.
describe("search workspace scroll position", () => {
  beforeEach(() => {
    localStorage.clear();
    writeSearchWorkspaceParams({ q: "grace", mode: "any" });
    writeSearchWorkspaceScroll(480);
  });

  it("is kept for the same search, whichever note is open", () => {
    writeSearchWorkspaceParams({ q: "grace", mode: "any", noteId: "note1" });
    expect(readSearchWorkspaceState().scrollTop).toBe(480);
  });

  it.each([
    ["words", { q: "mercy", mode: "any" as const }],
    ["tags", { q: "grace", tags: "hope", mode: "any" as const }],
    ["tag matching", { q: "grace", mode: "all" as const }],
  ])("is dropped when the %s change", (_name, params) => {
    writeSearchWorkspaceParams(params);
    expect(readSearchWorkspaceState().scrollTop).toBe(0);
  });
});
