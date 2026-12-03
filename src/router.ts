import { useSyncExternalStore } from 'react';

export type Route = { name: 'shop' } | { name: 'scan' } | { name: 'reports' } | { name: 'report'; id: string };

function parse(hash: string): Route {
  const path = hash.replace(/^#\/?/, '');
  const [first, second] = path.split('/');
  if (first === 'reports') return { name: 'reports' };
  if (first === 'scan') return { name: 'scan' };
  if (first === 'report' && second) return { name: 'report', id: decodeURIComponent(second) };
  return { name: 'shop' };
}

const subscribe = (fn: () => void) => {
  window.addEventListener('hashchange', fn);
  return () => window.removeEventListener('hashchange', fn);
};

/** Hash routing keeps report links working on any static host without rewrites. */
export function useRoute(): Route {
  const hash = useSyncExternalStore(subscribe, () => window.location.hash);
  return parse(hash);
}
