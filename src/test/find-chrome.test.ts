import { existsSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { findChromeExecutable } from "./find-chrome";

vi.mock("node:fs", () => ({ existsSync: vi.fn() }));

describe("findChromeExecutable", () => {
  beforeEach(() => {
    vi.stubEnv("CHROME_PATH", "/opt/chrome");
    vi.mocked(existsSync).mockReturnValue(false);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("returns undefined outside CI when Chrome is missing", () => {
    vi.stubEnv("CI", "");
    expect(findChromeExecutable()).toBeUndefined();
  });

  it("throws in CI when Chrome is missing", () => {
    vi.stubEnv("CI", "true");
    expect(() => findChromeExecutable()).toThrow("Chrome is missing");
  });

  it("returns CHROME_PATH in CI when it exists", () => {
    vi.stubEnv("CI", "true");
    vi.mocked(existsSync).mockImplementation((path) => path === "/opt/chrome");
    expect(findChromeExecutable()).toBe("/opt/chrome");
  });
});
