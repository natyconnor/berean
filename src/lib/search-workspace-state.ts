import { readStorageItem, writeStorageItem } from "@/lib/browser-storage";

export interface SearchWorkspaceStoredParams {
  q?: string;
  tags?: string;
  mode?: "any" | "all";
  noteId?: string;
}

export interface SearchWorkspaceStoredState {
  params: SearchWorkspaceStoredParams;
  scrollTop: number;
}

const SEARCH_WORKSPACE_STORAGE_KEY = "search_workspace_state_v1";

const DEFAULT_STATE: SearchWorkspaceStoredState = {
  params: {},
  scrollTop: 0,
};

function parseStoredJson(value: string): unknown {
  return JSON.parse(value) as unknown;
}

function normalizeParams(raw: unknown): SearchWorkspaceStoredParams {
  if (!raw || typeof raw !== "object") return {};
  const value = raw as Record<string, unknown>;

  const q =
    typeof value.q === "string" && value.q.trim().length > 0
      ? value.q
      : undefined;
  const tags =
    typeof value.tags === "string" && value.tags.trim().length > 0
      ? value.tags
      : undefined;
  const mode =
    value.mode === "all" ? "all" : value.mode === "any" ? "any" : undefined;
  const noteId =
    typeof value.noteId === "string" && value.noteId.trim().length > 0
      ? value.noteId
      : undefined;

  return { q, tags, mode, noteId };
}

function normalizeState(raw: unknown): SearchWorkspaceStoredState {
  if (!raw || typeof raw !== "object") return DEFAULT_STATE;
  const value = raw as Record<string, unknown>;
  const scrollTop =
    typeof value.scrollTop === "number" &&
    Number.isFinite(value.scrollTop) &&
    value.scrollTop > 0
      ? value.scrollTop
      : 0;
  return {
    params: normalizeParams(value.params),
    scrollTop,
  };
}

export function readSearchWorkspaceState(): SearchWorkspaceStoredState {
  const saved = readStorageItem("local", SEARCH_WORKSPACE_STORAGE_KEY);
  if (!saved) return DEFAULT_STATE;
  try {
    return normalizeState(parseStoredJson(saved));
  } catch {
    return DEFAULT_STATE;
  }
}

function writeState(next: SearchWorkspaceStoredState): void {
  writeStorageItem("local", SEARCH_WORKSPACE_STORAGE_KEY, JSON.stringify(next));
}

/** A scroll position belongs to its search, so a different search drops it. */
export function writeSearchWorkspaceParams(
  params: SearchWorkspaceStoredParams,
) {
  const saved = readSearchWorkspaceState();
  const next = normalizeParams(params);
  const isSameSearch =
    next.q === saved.params.q &&
    next.tags === saved.params.tags &&
    next.mode === saved.params.mode;
  writeState({
    params: next,
    scrollTop: isSameSearch ? saved.scrollTop : 0,
  });
}

export function writeSearchWorkspaceScroll(scrollTop: number) {
  writeState({
    ...readSearchWorkspaceState(),
    scrollTop: Number.isFinite(scrollTop) && scrollTop > 0 ? scrollTop : 0,
  });
}
