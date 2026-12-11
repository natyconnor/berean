import { describe, expect, it } from "vitest";

import { createFreshPressGate } from "./fresh-press-gate";

const enterDown = { key: "Enter", repeat: false };
const enterRepeat = { key: "Enter", repeat: true };
const enterUp = { key: "Enter" };
const spaceDown = { key: " ", repeat: false };
const spaceUp = { key: " " };

describe("createFreshPressGate", () => {
  it("swallows a held Enter through activate, then allows after keyup (F2, F4)", () => {
    const gate = createFreshPressGate();
    gate.onKeyDown(enterDown);
    gate.setActive(true);
    expect(gate.shouldSwallowKey(enterRepeat)).toBe(true);
    expect(gate.allowClick({ detail: 0 })).toBe(false);

    gate.onKeyUp(enterUp);
    gate.onKeyDown(enterDown);
    expect(gate.shouldSwallowKey(enterDown)).toBe(false);
    expect(gate.allowClick({ detail: 0 })).toBe(true);
  });

  it("allows a new Enter when keyup happened before the result (F3)", () => {
    const gate = createFreshPressGate();
    gate.onKeyDown(enterDown);
    gate.onKeyUp(enterUp);
    gate.setActive(true);
    gate.onKeyDown(enterDown);
    expect(gate.shouldSwallowKey(enterDown)).toBe(false);
    expect(gate.allowClick({ detail: 0 })).toBe(true);
  });

  it("allows Enter when none was down as the result appeared (F4)", () => {
    const gate = createFreshPressGate();
    gate.setActive(true);
    gate.onKeyDown(enterDown);
    expect(gate.shouldSwallowKey(enterDown)).toBe(false);
    expect(gate.allowClick({ detail: 0 })).toBe(true);
  });

  it("rejects a multi-click and allows a single click (F6, F7)", () => {
    const gate = createFreshPressGate();
    gate.setActive(true);
    expect(gate.allowClick({ detail: 2, pointerId: 1 })).toBe(false);
    expect(gate.allowClick({ detail: 1, pointerId: 1 })).toBe(true);
  });

  it("rejects a click whose pointer was down when the result appeared", () => {
    const gate = createFreshPressGate();
    gate.onPointerDown({ pointerId: 7, detail: 1 });
    gate.setActive(true);
    expect(gate.allowClick({ detail: 1, pointerId: 7 })).toBe(false);
    gate.onPointerUp({ pointerId: 7 });
    gate.onPointerDown({ pointerId: 7, detail: 1 });
    expect(gate.allowClick({ detail: 1, pointerId: 7 })).toBe(true);
  });

  it("allows a programmatic click with no key held", () => {
    const gate = createFreshPressGate();
    gate.setActive(true);
    expect(gate.allowClick({ detail: 0 })).toBe(true);
  });

  it("allows a Space click after a fresh Space keyup", () => {
    const gate = createFreshPressGate();
    gate.setActive(true);
    gate.onKeyDown(spaceDown);
    expect(gate.shouldSwallowKey(spaceDown)).toBe(false);
    gate.onKeyUp(spaceUp);
    expect(gate.allowClick({ detail: 0 })).toBe(true);
  });

  it("blocks a Space held through activate, including the click after keyup", () => {
    const gate = createFreshPressGate();
    gate.onKeyDown(spaceDown);
    gate.setActive(true);
    expect(gate.shouldSwallowKey(spaceDown)).toBe(true);
    expect(gate.allowClick({ detail: 0 })).toBe(false);
    expect(gate.shouldSwallowKey({ key: " ", repeat: false })).toBe(true);
    gate.onKeyUp(spaceUp);
    expect(gate.allowClick({ detail: 0 })).toBe(false);
  });
});
