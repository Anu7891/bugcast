import type { Severity } from '../sdk';

export const SEVERITY_LABEL: Record<Severity, string> = {
  low: 'Cosmetic',
  medium: 'Annoying',
  high: 'Blocks user',
  critical: 'Urgent',
};

export const SCAN_SEVERITY_LABEL: Record<Severity, string> = {
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  critical: 'Critical',
};

export const SEVERITY_CLASS: Record<Severity, string> = {
  low: 'bg-paper-dim text-ink-soft',
  medium: 'bg-[#f6ecd2] text-warn',
  high: 'bg-signal-wash text-signal-dark',
  critical: 'bg-signal text-white',
};

export function timeAgo(ts: number, now = Date.now()): string {
  const s = Math.round((now - ts) / 1000);
  if (s < 45) return 'just now';
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  return new Date(ts).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

/** Offset from a reference time, e.g. `-0:42` for 42 s before the report. */
export function offset(ts: number, ref: number): string {
  const total = Math.round((ts - ref) / 1000);
  const sign = total < 0 ? '−' : '+';
  const abs = Math.abs(total);
  return `${sign}${Math.floor(abs / 60)}:${String(abs % 60).padStart(2, '0')}`;
}

export function shortUrl(url: string): string {
  try {
    const u = new URL(url);
    return u.origin === window.location.origin ? `${u.pathname}${u.search}` : `${u.host}${u.pathname}${u.search}`;
  } catch {
    return url;
  }
}
