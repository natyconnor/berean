import { describe, expect, it } from "vitest";
import {
  hasDetectedNewBuild,
  isStaleClientError,
  isValidAppVersionInfo,
} from "./app-version";

describe("app version helpers", () => {
  it("accepts a valid app version payload", () => {
    expect(
      isValidAppVersionInfo({
        appVersion: "1.4.0",
        buildId: "abc123",
      }),
    ).toBe(true);
  });

  it("rejects incomplete app version payloads", () => {
    expect(
      isValidAppVersionInfo({
        appVersion: "1.4.0",
      }),
    ).toBe(false);
  });

  it("detects when a newer build is available", () => {
    expect(hasDetectedNewBuild("build-a", "build-b")).toBe(true);
    expect(hasDetectedNewBuild("build-a", "build-a")).toBe(false);
  });

  it("flags lazy chunk failures as stale-client errors", () => {
    expect(
      isStaleClientError(
        new Error("Failed to fetch dynamically imported module"),
      ),
    ).toBe(true);

    expect(
      isStaleClientError({
        message: "Unhandled runtime error",
        cause: new Error("Importing a module script failed."),
      }),
    ).toBe(true);

    for (const message of [
      "Unable to preload CSS for /assets/year-in-review-page-a1b2.css",
      "error loading dynamically imported module: /assets/memory-c3d4.js",
    ]) {
      expect(isStaleClientError(new Error(message)), message).toBe(true);
    }

    expect(isStaleClientError(new Error("Network unavailable"))).toBe(false);
  });
});
