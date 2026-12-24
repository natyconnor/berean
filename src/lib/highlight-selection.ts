/**
 * Reads the browser's text selection. Kept apart from `highlight-utils`, which
 * also runs on the server.
 */

/**
 * Marks an element whose text is part of the rendered verse but not of the verse
 * text itself, so it is discounted when measuring selection offsets.
 */
export const VERSE_ASIDE_ATTRIBUTE = "data-verse-aside";

const VERSE_ASIDE_SELECTOR = `[${VERSE_ASIDE_ATTRIBUTE}]`;

/**
 * Length of the heading's text that lies before `range`'s end, so headings
 * rendered inside the verse don't shift the offsets of the text after them.
 */
function asideLengthWithin(range: Range, aside: Element): number {
  const asideRange = document.createRange();
  asideRange.selectNodeContents(aside);

  if (
    range.comparePoint(asideRange.startContainer, asideRange.startOffset) > 0
  ) {
    return 0;
  }
  if (range.comparePoint(asideRange.endContainer, asideRange.endOffset) <= 0) {
    return asideRange.toString().length;
  }

  const clipped = document.createRange();
  clipped.setStart(asideRange.startContainer, asideRange.startOffset);
  clipped.setEnd(range.endContainer, range.endOffset);
  return clipped.toString().length;
}

function verseTextOffset(
  containerEl: HTMLElement,
  node: Node,
  nodeOffset: number,
): number {
  const range = document.createRange();
  range.selectNodeContents(containerEl);
  range.setEnd(node, nodeOffset);

  let length = range.toString().length;
  for (const aside of containerEl.querySelectorAll(VERSE_ASIDE_SELECTOR)) {
    length -= asideLengthWithin(range, aside);
  }
  return Math.max(0, length);
}

/**
 * Computes the character offset within a verse text element based on
 * the Selection API range. Returns null if the selection is outside the element.
 */
export function getSelectionOffsets(
  containerEl: HTMLElement,
): { start: number; end: number } | null {
  const selection = window.getSelection();
  if (!selection || selection.isCollapsed || selection.rangeCount === 0) {
    return null;
  }

  const range = selection.getRangeAt(0);
  if (
    !containerEl.contains(range.startContainer) ||
    !containerEl.contains(range.endContainer)
  ) {
    return null;
  }

  const start = verseTextOffset(
    containerEl,
    range.startContainer,
    range.startOffset,
  );
  const end = verseTextOffset(containerEl, range.endContainer, range.endOffset);

  if (start === end) return null;
  return { start: Math.min(start, end), end: Math.max(start, end) };
}
