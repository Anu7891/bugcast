import type { BugCastEvent } from '../sdk';

export interface EventSummary {
  console: number;
  warnings: number;
  network: number;
  failedRequests: number;
  clicks: number;
  errors: number;
}

export function summarize(events: BugCastEvent[]): EventSummary {
  const s: EventSummary = { console: 0, warnings: 0, network: 0, failedRequests: 0, clicks: 0, errors: 0 };
  for (const e of events) {
    switch (e.kind) {
      case 'console':
        s.console++;
        if (e.level === 'error') s.errors++;
        if (e.level === 'warn') s.warnings++;
        break;
      case 'network':
        s.network++;
        if (!e.ok) s.failedRequests++;
        break;
      case 'click':
        s.clicks++;
        break;
      case 'error':
        s.errors++;
        break;
    }
  }
  return s;
}
