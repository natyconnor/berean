/**
 * A result action is allowed only if the press that produced it started
 * after the result was showing. No timers; eligibility is the current
 * event plus which keys/pointers were already down when `setActive(true)`.
 */

const ACTIVATION_KEYS = new Set(["Enter", " "]);

export interface FreshPressKeyEvent {
  key: string;
  repeat: boolean;
}

export interface FreshPressPointerEvent {
  pointerId: number;
  detail: number;
}

export interface FreshPressClickEvent {
  detail: number;
  pointerId?: number;
}

export function createFreshPressGate() {
  let active = false;
  const heldKeys = new Set<string>();
  const blockedKeys = new Set<string>();
  const heldPointers = new Set<number>();
  const blockedPointers = new Set<number>();
  // Space activates on keyup, after this gate has already dropped the key.
  // A leftover Space (held when the result appeared) still owes one refused
  // detail-0 click; a fresh Space does not.
  let leftoverSpaceClick = false;

  return {
    isActive(): boolean {
      return active;
    },

    setActive(next: boolean) {
      if (next && !active) {
        blockedKeys.clear();
        for (const key of heldKeys) blockedKeys.add(key);
        blockedPointers.clear();
        for (const id of heldPointers) blockedPointers.add(id);
        leftoverSpaceClick = false;
      } else if (!next && active) {
        blockedKeys.clear();
        blockedPointers.clear();
        leftoverSpaceClick = false;
      }
      active = next;
    },

    onKeyDown(event: FreshPressKeyEvent) {
      leftoverSpaceClick = false;
      heldKeys.add(event.key);
    },

    onKeyUp(event: Pick<FreshPressKeyEvent, "key">) {
      if (active && event.key === " " && blockedKeys.has(" ")) {
        leftoverSpaceClick = true;
      }
      heldKeys.delete(event.key);
      blockedKeys.delete(event.key);
    },

    shouldSwallowKey(event: FreshPressKeyEvent): boolean {
      if (!active || !ACTIVATION_KEYS.has(event.key)) return false;
      return event.repeat || blockedKeys.has(event.key);
    },

    onPointerDown(event: FreshPressPointerEvent) {
      leftoverSpaceClick = false;
      heldPointers.add(event.pointerId);
      if (!active) return;
      if (event.detail > 1) blockedPointers.add(event.pointerId);
      else blockedPointers.delete(event.pointerId);
    },

    onPointerUp(event: Pick<FreshPressPointerEvent, "pointerId">) {
      heldPointers.delete(event.pointerId);
    },

    allowClick(event: FreshPressClickEvent): boolean {
      if (!active) return true;
      if (event.detail > 1) return false;
      if (event.detail === 0) {
        // Leftover Enter/Space still down (native Enter click, hook click).
        if (blockedKeys.has("Enter") || blockedKeys.has(" ")) return false;
        // Leftover Space click, which fires after keyup cleared blockedKeys.
        if (leftoverSpaceClick) {
          leftoverSpaceClick = false;
          return false;
        }
        // Fresh Space (click after keyup), HTMLElement.click(), assistive tech.
        return true;
      }
      leftoverSpaceClick = false;
      if (event.pointerId !== undefined) {
        return !blockedPointers.has(event.pointerId);
      }
      return blockedPointers.size === 0;
    },
  };
}

export type FreshPressGate = ReturnType<typeof createFreshPressGate>;
