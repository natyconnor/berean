import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createCloseHandshake,
  DRAFT_FLUSH_TIMEOUT_MS,
  settleWithTimeout,
} from "../../electron/close-flush";

describe("settleWithTimeout", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("resolves flushed when work finishes first", async () => {
    await expect(settleWithTimeout(() => Promise.resolve(), 50)).resolves.toBe(
      "flushed",
    );
  });

  it("resolves flushed when work rejects, so a failing save never blocks close", async () => {
    await expect(
      settleWithTimeout(() => Promise.reject(new Error("offline")), 50),
    ).resolves.toBe("flushed");
  });

  it("lets the timeout win over a hanging flush", async () => {
    vi.useFakeTimers();
    const result = settleWithTimeout(() => new Promise(() => undefined), 40);
    await vi.advanceTimersByTimeAsync(40);
    await expect(result).resolves.toBe("timeout");
  });
});

describe("createCloseHandshake", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("blocks the first close, then releases once", async () => {
    const handshake = createCloseHandshake();
    const close = vi.fn();
    let finishFlush: () => void = () => undefined;
    const flush = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finishFlush = resolve;
        }),
    );

    expect(handshake.phase()).toBe("idle");
    expect(handshake.hold(flush, close, 1_000)).toBe(true);
    expect(handshake.phase()).toBe("in-flight");
    expect(flush).toHaveBeenCalledOnce();
    expect(handshake.hold(flush, close, 1_000)).toBe(true);
    expect(flush).toHaveBeenCalledOnce();

    finishFlush();
    await Promise.resolve();
    await Promise.resolve();
    expect(close).toHaveBeenCalledOnce();
    expect(handshake.phase()).toBe("released");
    expect(handshake.hold(flush, close, 1_000)).toBe(false);
    expect(close).toHaveBeenCalledOnce();
  });

  it("releases on timeout even if flush never answers", async () => {
    vi.useFakeTimers();
    const handshake = createCloseHandshake();
    const close = vi.fn();
    expect(
      handshake.hold(
        () => new Promise(() => undefined),
        close,
        DRAFT_FLUSH_TIMEOUT_MS,
      ),
    ).toBe(true);
    await vi.advanceTimersByTimeAsync(DRAFT_FLUSH_TIMEOUT_MS);
    expect(close).toHaveBeenCalledOnce();
    expect(handshake.hold(() => Promise.resolve(), close)).toBe(false);
  });

  it("does not close twice when a late flush and the timeout both finish", async () => {
    vi.useFakeTimers();
    const handshake = createCloseHandshake();
    const close = vi.fn();
    let finishFlush: () => void = () => undefined;
    handshake.hold(
      () =>
        new Promise<void>((resolve) => {
          finishFlush = resolve;
        }),
      close,
      20,
    );
    await vi.advanceTimersByTimeAsync(20);
    expect(close).toHaveBeenCalledOnce();
    finishFlush();
    await Promise.resolve();
    expect(close).toHaveBeenCalledOnce();
  });
});
