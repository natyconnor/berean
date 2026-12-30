import { StrictMode } from "react";
import { act, render } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { clearServerClockGap } from "@/lib/server-clock";
import {
  convexMock,
  useConvexAuth,
  useConvexConnectionState,
} from "@/test/convex-mock";

import { api } from "../../../convex/_generated/api";
import { ServerClockCheckIn } from "./server-clock-check-in";

const checkInMock = convexMock.mutation(api.serverClock.checkIn);

vi.mock("convex/react", () => import("@/test/convex-mock"));

vi.mock("@/lib/viewer-timezone", () => ({
  getViewerTimeZone: () => "America/Los_Angeles",
}));

vi.mock("@/lib/server-clock", () => ({
  getDeviceId: () => "device-test",
  setServerClockGap: vi.fn(),
  clearServerClockGap: vi.fn(),
}));

function setConnection(
  isWebSocketConnected: boolean,
  hasInflightRequests = false,
) {
  useConvexConnectionState.mockReturnValue({
    isWebSocketConnected,
    hasInflightRequests,
  });
}

describe("ServerClockCheckIn", () => {
  beforeEach(() => {
    checkInMock.mockResolvedValue({ serverNow: 1_000 });
    vi.mocked(clearServerClockGap).mockClear();
    setConnection(false);
  });

  it("does not send a check-in while disconnected", () => {
    render(<ServerClockCheckIn />);
    expect(checkInMock).not.toHaveBeenCalled();
  });

  it("sends a check-in on open once connected with nothing in flight", () => {
    setConnection(true);
    render(<ServerClockCheckIn />);
    expect(checkInMock).toHaveBeenCalledWith({
      deviceId: "device-test",
      timeZone: "America/Los_Angeles",
    });
  });

  it("waits for in-flight mutations after reconnect before checking in", async () => {
    setConnection(true);
    const { rerender } = render(<ServerClockCheckIn />);
    expect(checkInMock).toHaveBeenCalledTimes(1);
    await act(() => Promise.resolve());

    setConnection(false);
    rerender(<ServerClockCheckIn />);
    expect(checkInMock).toHaveBeenCalledTimes(1);

    setConnection(true, true);
    rerender(<ServerClockCheckIn />);
    expect(checkInMock).toHaveBeenCalledTimes(1);

    setConnection(true);
    await act(() => {
      rerender(<ServerClockCheckIn />);
      return Promise.resolve();
    });
    expect(checkInMock).toHaveBeenCalledTimes(2);
  });

  it("clears the gap when auth drops", () => {
    const { rerender } = render(<ServerClockCheckIn />);
    expect(clearServerClockGap).not.toHaveBeenCalled();
    useConvexAuth.mockReturnValue({ isAuthenticated: false, isLoading: false });
    rerender(<ServerClockCheckIn />);
    expect(clearServerClockGap).toHaveBeenCalled();
  });

  it("clears the gap on unmount", () => {
    const { unmount } = render(<ServerClockCheckIn />);
    unmount();
    expect(clearServerClockGap).toHaveBeenCalled();
  });

  it("re-sends check-in after a StrictMode remount", () => {
    setConnection(true);
    render(
      <StrictMode>
        <ServerClockCheckIn />
      </StrictMode>,
    );
    expect(checkInMock).toHaveBeenCalledTimes(2);
  });
});
