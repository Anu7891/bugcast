let depth = 0;

/** True while BugCast is doing its own work (e.g. fetching fonts for a screenshot). */
export function isUntracked(): boolean {
  return depth > 0;
}

/**
 * Runs BugCast's own async work without recording its network requests.
 * Trade-off: requests the host app starts during this window are skipped too; it lasts ~1 s.
 */
export async function untracked<T>(fn: () => Promise<T>): Promise<T> {
  depth++;
  try {
    return await fn();
  } finally {
    depth--;
  }
}
