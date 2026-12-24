import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  debugFlagEnabled,
  getStorage,
  readStorageItem,
  removeStorageItem,
  writeStorageItem,
} from "./browser-storage";

const KEY = "berean:test-browser-storage";

describe("browser storage", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    window.history.replaceState(null, "", "/");
  });

  it("returns the requested storage area", () => {
    expect(getStorage("local")).toBe(localStorage);
    expect(getStorage("session")).toBe(sessionStorage);
  });

  it("reads, writes and removes in the chosen area only", () => {
    writeStorageItem("session", KEY, "a");
    expect(readStorageItem("session", KEY)).toBe("a");
    expect(readStorageItem("local", KEY)).toBeNull();

    writeStorageItem("local", KEY, "b");
    removeStorageItem("session", KEY);
    expect(readStorageItem("session", KEY)).toBeNull();
    expect(readStorageItem("local", KEY)).toBe("b");
  });

  it("swallows storage errors", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("quota");
    });
    vi.spyOn(Storage.prototype, "removeItem").mockImplementation(() => {
      throw new Error("blocked");
    });

    expect(readStorageItem("local", KEY)).toBeNull();
    expect(() => writeStorageItem("local", KEY, "x")).not.toThrow();
    expect(() => removeStorageItem("session", KEY)).not.toThrow();
  });

  it("reports whether a write was kept", () => {
    expect(writeStorageItem("local", KEY, "x")).toBe(true);
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("quota");
    });
    expect(writeStorageItem("local", KEY, "y")).toBe(false);
    vi.stubGlobal("localStorage", undefined);
    expect(writeStorageItem("local", KEY, "z")).toBe(false);
  });

  it("treats a missing storage global as unavailable, read at call time", () => {
    vi.stubGlobal("localStorage", undefined);

    expect(getStorage("local")).toBeNull();
    expect(readStorageItem("local", KEY)).toBeNull();
    expect(() => writeStorageItem("local", KEY, "x")).not.toThrow();
    expect(getStorage("session")).toBe(sessionStorage);
  });

  describe("debugFlagEnabled", () => {
    it("is off until set", () => {
      expect(debugFlagEnabled("debugThing", KEY)).toBe(false);
    });

    it("reads the stored flag", () => {
      localStorage.setItem(KEY, "1");
      expect(debugFlagEnabled("debugThing", KEY)).toBe(true);
    });

    it("persists the flag from the query string", () => {
      window.history.replaceState(null, "", "/?debugThing=1");
      expect(debugFlagEnabled("debugThing", KEY)).toBe(true);
      expect(localStorage.getItem(KEY)).toBe("1");

      window.history.replaceState(null, "", "/");
      expect(debugFlagEnabled("debugThing", KEY)).toBe(true);
    });

    it("ignores other query values", () => {
      window.history.replaceState(null, "", "/?debugThing=0");
      expect(debugFlagEnabled("debugThing", KEY)).toBe(false);
      expect(localStorage.getItem(KEY)).toBeNull();
    });
  });
});
