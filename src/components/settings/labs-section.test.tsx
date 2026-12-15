import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Load fresh modules with the build-time flag off, so a developer's
// `.env.local` doesn't change what these tests see.
async function load() {
  vi.resetModules();
  vi.stubEnv("VITE_FEATURE_YEAR_IN_REVIEW", "");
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
    const hidden = render(<LabsSection />);
    expect(screen.queryByTestId("labs-section")).toBeNull();
    hidden.unmount();

    window.history.replaceState(null, "", "/settings?labs=1");
    render(<LabsSection />);
    expect(screen.getByTestId("labs-section")).toBeInTheDocument();
  });

  it("turns a flag on for this browser and keeps Labs visible while it's on", async () => {
    window.history.replaceState(null, "", "/settings?labs=1");
    const { flags, LabsSection } = await load();
    render(<LabsSection />);
    window.history.replaceState(null, "", "/settings");

    expect(flags.isFeatureEnabled("yearInReview")).toBe(false);
    fireEvent.click(screen.getByRole("switch", { name: "Year in review" }));
    expect(flags.isFeatureEnabled("yearInReview")).toBe(true);
    // Hide Labs only shows when nothing is on, so a flag can't be stranded.
    expect(screen.queryByRole("button", { name: "Hide Labs" })).toBeNull();

    fireEvent.click(screen.getByRole("switch", { name: "Year in review" }));
    expect(flags.isFeatureEnabled("yearInReview")).toBe(false);
    act(() => {
      fireEvent.click(screen.getByRole("button", { name: "Hide Labs" }));
    });
    expect(screen.queryByTestId("labs-section")).toBeNull();
  });

  it("never turns on a flag that isn't offered in Labs", async () => {
    const { flags } = await load();
    localStorage.setItem("berean:labs:study", "1");
    expect(flags.isFeatureEnabled("study")).toBe(false);
  });
});
