/**
 * Browser storage (localStorage / sessionStorage) access for the app.
 *
 * Every read and write here swallows errors: storage can be blocked (private
 * mode, disabled site data), full (quota), or missing entirely (SSR, Node,
 * the Convex runtime). Callers get `null` or a no-op instead of a throw, so
 * a saved preference is always a nicety, never a crash.
 *
 * The global is looked up on every call, never cached, so tests that stub or
 * spy on `localStorage` / `sessionStorage` see their stubs.
 *
 * Key naming: name NEW keys `berean:<feature>-<thing>` (for example
 * `berean:update-dot-dismissed`). Older keys such as `bible-notes-*`,
 * `berean.*`, `bible_tabs` and `search_workspace_state_v1` predate this and
 * must keep their exact strings, or users lose what they saved.
 */

export type StorageArea = "local" | "session";

/** The storage area, or `null` when it is missing or access throws. */
export function getStorage(area: StorageArea): Storage | null {
  try {
    if (area === "local") {
      return typeof localStorage === "undefined" ? null : localStorage;
    }
    return typeof sessionStorage === "undefined" ? null : sessionStorage;
  } catch {
    return null;
  }
}

export function readStorageItem(area: StorageArea, key: string): string | null {
  try {
    return getStorage(area)?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

/** False when the write was dropped, for callers that tell the user. */
export function writeStorageItem(
  area: StorageArea,
  key: string,
  value: string,
): boolean {
  try {
    const storage = getStorage(area);
    if (!storage) return false;
    storage.setItem(key, value);
    return true;
  } catch {
    // Quota or private mode: the write is dropped.
    return false;
  }
}

export function removeStorageItem(area: StorageArea, key: string): void {
  try {
    getStorage(area)?.removeItem(key);
  } catch {
    // Storage blocked: nothing to remove.
  }
}

/**
 * A localStorage-backed debug flag. Opening the app with `?<name>=1` turns it
 * on and keeps it on across reloads; `localStorage.removeItem(storageKey)`
 * turns it off. Always false outside a browser.
 */
export function debugFlagEnabled(name: string, storageKey: string): boolean {
  if (typeof window === "undefined") return false;
  try {
    if (new URLSearchParams(window.location.search).get(name) === "1") {
      writeStorageItem("local", storageKey, "1");
    }
  } catch {
    // Unreadable location: fall back to the stored flag.
  }
  return readStorageItem("local", storageKey) === "1";
}
