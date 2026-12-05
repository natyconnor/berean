const INTERACTIVE_SURFACE_SELECTORS = [
  "[data-note-trigger]",
  "[data-note-surface]",
  "[data-verse-number]",
  "[data-verse-nudge]",
  "[data-highlight-popover]",
  "[data-highlight-toolbar]",
] as const;

const DISMISS_EXEMPT_SELECTOR = "[data-passage-dismiss-exempt]";

export function isInsideInteractiveSurface(event: MouseEvent): boolean {
  const path = event.composedPath();
  return path.some(
    (node) =>
      node instanceof Element &&
      INTERACTIVE_SURFACE_SELECTORS.some((sel) => node.matches(sel)),
  );
}

export function isInsideDismissExemptChrome(event: MouseEvent): boolean {
  const path = event.composedPath();
  return path.some(
    (node) => node instanceof Element && node.matches(DISMISS_EXEMPT_SELECTOR),
  );
}
