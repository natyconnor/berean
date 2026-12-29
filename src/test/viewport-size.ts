/**
 * Gives the page a desktop size. jsdom sizes it 0×0, so popovers with
 * `hideWhenDetached`, which clips to the viewport, would never show.
 */
export function setDesktopViewport() {
  for (const [key, value] of [
    ["clientWidth", 1024],
    ["clientHeight", 768],
  ] as const) {
    Object.defineProperty(document.documentElement, key, {
      configurable: true,
      value,
    });
  }
}
