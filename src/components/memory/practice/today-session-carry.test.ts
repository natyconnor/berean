import { useEffect } from "react";
import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import {
  EMPTY_TODAY_CARRY,
  mergeTodayCarry,
  readTodayCarry,
  useTodayCarry,
  useTodayWorkDay,
  writeTodayCarry,
} from "./today-session-carry";

const DAY = 20_000;

describe("today session carry", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("keeps each group's done count across a reload", () => {
    writeTodayCarry("all", DAY, {
      ...EMPTY_TODAY_CARRY,
      doneItems: 3,
      groupDone: { passage: 0, learning: 1, review: 2 },
    });
    expect(readTodayCarry("all", DAY)).toMatchObject({
      doneItems: 3,
      groupDone: { passage: 0, learning: 1, review: 2 },
    });
  });

  it("adds a later visit's group counts to the earlier ones", () => {
    const merged = mergeTodayCarry(
      {
        ...EMPTY_TODAY_CARRY,
        doneItems: 2,
        groupDone: { passage: 1, learning: 0, review: 1 },
      },
      {
        ...EMPTY_TODAY_CARRY,
        doneItems: 3,
        groupDone: { passage: 0, learning: 1, review: 2 },
      },
    );
    expect(merged.doneItems).toBe(5);
    expect(merged.groupDone).toEqual({ passage: 1, learning: 1, review: 3 });
  });

  it("re-reads the carry when the day key changes", () => {
    writeTodayCarry("all", 20_000, {
      ...EMPTY_TODAY_CARRY,
      doneItems: 3,
    });
    const { result, rerender } = renderHook(
      ({ dayKey }: { dayKey: number }) => useTodayCarry("all", dayKey),
      { initialProps: { dayKey: 20_001 } },
    );
    expect(result.current.doneItems).toBe(0);
    rerender({ dayKey: 20_000 });
    expect(result.current.doneItems).toBe(3);
  });

  it("follows the day until work is done, then stays on that day", () => {
    const { result, rerender } = renderHook(
      ({ dayKey, hasWork }: { dayKey: number; hasWork: boolean }) =>
        useTodayWorkDay(dayKey, hasWork),
      { initialProps: { dayKey: DAY, hasWork: false } },
    );
    rerender({ dayKey: DAY + 1, hasWork: false });
    expect(result.current).toBe(DAY + 1);
    rerender({ dayKey: DAY + 1, hasWork: true });
    rerender({ dayKey: DAY + 2, hasWork: true });
    expect(result.current).toBe(DAY + 1);
    // A learning verse done yesterday opens again, so it stops counting.
    rerender({ dayKey: DAY + 2, hasWork: false });
    expect(result.current).toBe(DAY + 1);
  });

  it("clears this day's carry when writing empty", () => {
    writeTodayCarry("all:review", DAY, {
      ...EMPTY_TODAY_CARRY,
      doneItems: 1,
    });
    writeTodayCarry("all:review", DAY, EMPTY_TODAY_CARRY);
    expect(readTodayCarry("all:review", DAY)).toEqual(EMPTY_TODAY_CARRY);
    expect(localStorage.getItem("berean:today-session:all:review")).toBeNull();
  });

  it("restores 1 of 10 after a pre-check-in Today mount on a shifted device day", () => {
    const checkedDay = 20_805;
    const deviceDay = 20_807;
    writeTodayCarry("all:review", checkedDay, {
      ...EMPTY_TODAY_CARRY,
      doneItems: 1,
    });

    const { result, rerender } = renderHook(
      ({ dayKey }: { dayKey: number }) => {
        const earlier = useTodayCarry("all:review", dayKey);
        useEffect(() => {
          writeTodayCarry("all:review", dayKey, earlier);
        }, [dayKey, earlier]);
        return earlier;
      },
      { initialProps: { dayKey: deviceDay } },
    );

    expect(result.current.doneItems).toBe(0);
    expect(
      JSON.parse(localStorage.getItem("berean:today-session:all:review") ?? ""),
    ).toMatchObject({ day: checkedDay, doneItems: 1 });

    rerender({ dayKey: checkedDay });
    expect(result.current.doneItems).toBe(1);
  });

  it("reads a record saved before the group counts as none per group", () => {
    localStorage.setItem(
      "berean:today-session:all",
      JSON.stringify({
        day: DAY,
        doneItems: 5,
        passages: [],
        learned: [],
        attempts: [],
      }),
    );
    expect(readTodayCarry("all", DAY)).toMatchObject({
      ...EMPTY_TODAY_CARRY,
      doneItems: 5,
    });
  });
});
