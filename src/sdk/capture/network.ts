import type { Push } from '../types';
import { isUntracked } from '../untracked';
import { absoluteUrl } from '../utils';

function requestUrl(input: RequestInfo | URL): string {
  if (typeof input === 'string') return input;
  if (input instanceof URL) return input.href;
  return input.url;
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/** Records every fetch and XMLHttpRequest: method, URL, status and timing. Bodies are not stored. */
export function captureNetwork(push: Push): () => void {
  const originalFetch = window.fetch;

  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    if (isUntracked()) return originalFetch(input, init);
    const start = performance.now();
    const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase();
    const url = absoluteUrl(requestUrl(input));
    const base = { kind: 'network', transport: 'fetch', method, url } as const;

    try {
      const res = await originalFetch(input, init);
      push({ ...base, status: res.status, ok: res.ok, durationMs: Math.round(performance.now() - start) });
      return res;
    } catch (err) {
      push({ ...base, status: null, ok: false, durationMs: Math.round(performance.now() - start), error: errorMessage(err) });
      throw err;
    }
  };

  const proto = XMLHttpRequest.prototype;
  const originalOpen = proto.open;
  const originalSend = proto.send;
  const meta = new WeakMap<XMLHttpRequest, { method: string; url: string }>();

  proto.open = function (this: XMLHttpRequest, method: string, url: string | URL, ...rest: unknown[]) {
    meta.set(this, { method: method.toUpperCase(), url: absoluteUrl(String(url)) });
    return (originalOpen as (...args: unknown[]) => void).call(this, method, url, ...rest);
  } as typeof proto.open;

  proto.send = function (this: XMLHttpRequest, body?: Document | XMLHttpRequestBodyInit | null) {
    const info = meta.get(this);
    if (info && !isUntracked()) {
      const start = performance.now();
      this.addEventListener(
        'loadend',
        () => {
          const status = this.status || null;
          push({
            kind: 'network',
            transport: 'xhr',
            ...info,
            status,
            ok: status !== null && status >= 200 && status < 400,
            durationMs: Math.round(performance.now() - start),
            error: status === null ? 'Request failed (network error or aborted)' : undefined,
          });
        },
        { once: true },
      );
    }
    return originalSend.call(this, body);
  };

  return () => {
    window.fetch = originalFetch;
    proto.open = originalOpen;
    proto.send = originalSend;
  };
}
