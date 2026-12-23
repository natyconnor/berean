import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Load fresh modules with the build-time flag off, so a developer's
// `.env.local` doesn't change what these tests see.
async function load() {
  vi.resetModules();
  vi.stubEnv("VITE_FEATURE_STUDY", "");
  const flags = await import("@/lib/feature-flags");
  const { LabsSection } = await import("./labs-section");
  return { flags, LabsSection };
}

describe("LabsSection", () => {
  beforeEach(() => {
    localStorage.clear();
    window.history.replaceState(null, "", "/settings");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("stays hidden until the app is opened with ?labs=1", async () => {
    const { LabsSection } = await load();
    render(<LabsSection />);
    expect(screen.queryByTestId("labs-section")).toBeNull();
  });

  it("does not show an empty Labs card even with ?labs=1", async () => {
    window.history.replaceState(null, "", "/settings?labs=1");
    const { flags, LabsSection } = await load();
    render(<LabsSection />);
    expect(flags.LAB_FLAGS).toEqual([]);
    expect(screen.queryByTestId("labs-section")).toBeNull();
    expect(
      screen.queryByRole("heading", { name: "Labs" }),
    ).not.toBeInTheDocument();
  });

  it("never turns on a flag that isn't offered in Labs", async () => {
    const { flags } = await load();
    localStorage.setItem("berean:labs:study", "1");
    expect(flags.isFeatureEnabled("study")).toBe(false);
  });
});
