import type { BugReport } from '../src/sdk/types';

export function scanSite(
  startUrl: string,
  options?: { maxPages?: number; onProgress?: (message: string) => void },
): Promise<BugReport>;
