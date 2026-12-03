const MAX_DEPTH = 3;
const MAX_KEYS = 50;
const MAX_LENGTH = 2000;

export const IGNORE_ATTR = 'data-bugcast-ignore';

export function uid(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

/** Converts any value into something JSON-safe: handles cycles, depth, DOM nodes and errors. */
function toSafe(value: unknown, depth: number, seen: WeakSet<object>): unknown {
  if (value === undefined) return 'undefined';
  if (typeof value === 'function') return `ƒ ${value.name || 'anonymous'}()`;
  if (typeof value === 'bigint') return `${value}n`;
  if (typeof value === 'symbol') return value.toString();
  if (value === null || typeof value !== 'object') return value;

  if (value instanceof Error) return `${value.name}: ${value.message}`;
  if (typeof Element !== 'undefined' && value instanceof Element) return `<${value.tagName.toLowerCase()}>`;
  if (seen.has(value)) return '[Circular]';
  if (depth >= MAX_DEPTH) return Array.isArray(value) ? `[Array(${value.length})]` : '[Object]';

  seen.add(value);
  if (Array.isArray(value)) return value.slice(0, MAX_KEYS).map((v) => toSafe(v, depth + 1, seen));

  const out: Record<string, unknown> = {};
  for (const key of Object.keys(value).slice(0, MAX_KEYS)) {
    out[key] = toSafe((value as Record<string, unknown>)[key], depth + 1, seen);
  }
  return out;
}

export function stringify(value: unknown): string {
  if (typeof value === 'string') return value;
  try {
    const safe = toSafe(value, 0, new WeakSet());
    return typeof safe === 'string' ? safe : JSON.stringify(safe);
  } catch {
    return String(value);
  }
}

export function formatArgs(args: unknown[]): string {
  const text = args.map(stringify).join(' ');
  return text.length > MAX_LENGTH ? `${text.slice(0, MAX_LENGTH)}… (truncated)` : text;
}

export function isIgnored(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest(`[${IGNORE_ATTR}]`) !== null;
}

/** A short, human-readable selector such as `main > div.cart > button#checkout`. */
export function describeElement(el: Element): string {
  const parts: string[] = [];
  let node: Element | null = el;
  while (node && node !== document.body && parts.length < 3) {
    let part = node.tagName.toLowerCase();
    const testId = node.getAttribute('data-testid');
    if (node.id) part += `#${node.id}`;
    else if (testId) part += `[data-testid="${testId}"]`;
    else {
      const classes = Array.from(node.classList).slice(0, 2);
      if (classes.length) part += `.${classes.join('.')}`;
    }
    parts.unshift(part);
    if (node.id) break;
    node = node.parentElement;
  }
  return parts.join(' > ');
}

export function visibleText(el: Element): string {
  const text = (el instanceof HTMLElement ? el.innerText : el.textContent) ?? '';
  const clean = text.replace(/\s+/g, ' ').trim();
  return clean.length > 60 ? `${clean.slice(0, 60)}…` : clean;
}

export function absoluteUrl(url: string): string {
  try {
    return new URL(url, window.location.href).href;
  } catch {
    return url;
  }
}
