import { StrictMode } from "react";
import { act, render } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { clearServerClockGap } from "@/lib/server-clock";

import { ServerClockCheckIn } from "./server-clock-check-in";

const checkInMock = vi.fn(() => Promise.resolve({ serverNow: 1_000 }));
const connection = {
  isWebSocketConnected: false,
  hasInflightRequests: false,
};
const auth = { isAuthenticated: true };

vi.mock("convex/react", () => ({
  useConvexAuth: () => auth,
  useConvexConnectionState: () => connection,
  useMutation: () => checkInMock,
}));

vi.mock("../../../convex/_generated/api", () => ({
  api: { serverClock: { checkIn: "serverClock.checkIn" } },
}));

vi.mock("@/lib/viewer-timezone", () => ({
  getViewerTimeZone: () => "America/Los_Angeles",
}));

vi.mock("@/lib/server-clock", () => ({
  getDeviceId: () => "device-test",
  setServerClockGap: vi.fn(),
  clearServerClockGap: vi.fn(),
}));

describe("ServerClockCheckIn", () => {
  beforeEach(() => {
    checkInMock.mockClear();
    vi.mocked(clearServerClockGap).mockClear();
    auth.isAuthenticated = true;
    connection.isWebSocketConnected = false;
    connection.hasInflightRequests = false;
  });

  it("does not send a check-in while disconnected", () => {
    render(<ServerClockCheckIn />);
    expect(checkInMock).not.toHaveBeenCalled();
  });

  it("sends a check-in on open once connected with nothing in flight", () => {
    connection.isWebSocketConnected = true;
    render(<ServerClockCheckIn />);
    expect(checkInMock).toHaveBeenCalledWith({
      deviceId: "device-test",
      timeZone: "America/Los_Angeles",
    });
  });

  it("waits for in-flight mutations after reconnect before checking in", async () => {
    connection.isWebSocketConnected = true;
    const { rerender } = render(<ServerClockCheckIn />);
    expect(checkInMock).toHaveBeenCalledTimes(1);
    await act(() => Promise.resolve());

    connection.isWebSocketConnected = false;
    rerender(<ServerClockCheckIn />);
    expect(checkInMock).toHaveBeenCalledTimes(1);

    connection.isWebSocketConnected = true;
    connection.hasInflightRequests = true;
    rerender(<ServerClockCheckIn />);
    expect(checkInMock).toHaveBeenCalledTimes(1);

    connection.hasInflightRequests = false;
    await act(() => {
      rerender(<ServerClockCheckIn />);
      return Promise.resolve();
    });
    expect(checkInMock).toHaveBeenCalledTimes(2);
  });

  it("clears the gap when auth drops", () => {
    const { rerender } = render(<ServerClockCheckIn />);
    expect(clearServerClockGap).not.toHaveBeenCalled();
    auth.isAuthenticated = false;
    rerender(<ServerClockCheckIn />);
    expect(clearServerClockGap).toHaveBeenCalled();
  });

  it("clears the gap on unmount", () => {
    const { unmount } = render(<ServerClockCheckIn />);
    unmount();
    expect(clearServerClockGap).toHaveBeenCalled();
  });

  it("re-sends check-in after a StrictMode remount", () => {
    connection.isWebSocketConnected = true;
    render(
      <StrictMode>
        <ServerClockCheckIn />
      </StrictMode>,
    );
    expect(checkInMock).toHaveBeenCalledTimes(2);
  });
});
