import { useAction } from "convex/react";
import { useCallback, useEffect, useRef } from "react";

import { prefetchPassage } from "@/lib/esv-passage-prefetch";
import { api } from "../../../convex/_generated/api";
import { toEsvQuery } from "../../../shared/esv-query";

/**
 * Handlers for a button that opens `destination`: they fetch its text when the
 * pointer or focus reaches the button, so the chapter is there on click.
 *
 * Clicking "next" leaves the pointer on the button while its destination moves
 * on a chapter, with no new pointer event, so that prefetches too.
 */
export function usePrefetchChapter(
  destination: { book: string; chapter: number } | null,
) {
  const fetchPassage = useAction(api.esv.getPassage);
  const isPointedAtRef = useRef(false);
  const query = destination
    ? toEsvQuery(destination.book, destination.chapter)
    : null;

  const prefetch = useCallback(() => {
    if (query) prefetchPassage(query, fetchPassage);
  }, [fetchPassage, query]);

  useEffect(() => {
    if (isPointedAtRef.current) prefetch();
  }, [prefetch]);

  const handleArrive = () => {
    isPointedAtRef.current = true;
    prefetch();
  };
  const handleLeave = () => {
    isPointedAtRef.current = false;
  };

  return {
    onPointerEnter: handleArrive,
    onPointerLeave: handleLeave,
    onFocus: handleArrive,
    onBlur: handleLeave,
  };
}
