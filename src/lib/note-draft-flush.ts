const flushers = new Set<() => Promise<void>>();

/** Lets a close or quit wait for every open editor's in-flight draft write. */
export function registerNoteDraftFlusher(
  flush: () => Promise<void>,
): () => void {
  flushers.add(flush);
  return () => {
    flushers.delete(flush);
  };
}

export async function flushOpenNoteDrafts(): Promise<void> {
  await Promise.allSettled([...flushers].map((flush) => flush()));
}
