import type { ConsoleLevel, Push } from '../types';
import { formatArgs } from '../utils';

const LEVELS: ConsoleLevel[] = ['log', 'info', 'warn', 'error', 'debug'];

/** Wraps console methods so every call is recorded and still printed as normal. */
export function captureConsole(push: Push): () => void {
  const originals = new Map<ConsoleLevel, (...args: unknown[]) => void>();

  for (const level of LEVELS) {
    const original = console[level];
    originals.set(level, original);
    console[level] = (...args: unknown[]) => {
      try {
        push({ kind: 'console', level, message: formatArgs(args) });
      } catch {
        // Recording must never break the host app's logging.
      }
      original.apply(console, args);
    };
  }

  return () => {
    for (const [level, original] of originals) console[level] = original;
  };
}
