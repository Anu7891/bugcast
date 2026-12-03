import type { Push } from '../types';
import { stringify } from '../utils';

/** Records uncaught exceptions and unhandled promise rejections. */
export function captureErrors(push: Push): () => void {
  const onError = (e: ErrorEvent) => {
    push({
      kind: 'error',
      source: 'error',
      message: e.error instanceof Error ? `${e.error.name}: ${e.error.message}` : e.message,
      stack: e.error instanceof Error ? e.error.stack : undefined,
    });
  };

  const onRejection = (e: PromiseRejectionEvent) => {
    const reason: unknown = e.reason;
    push({
      kind: 'error',
      source: 'unhandledrejection',
      message: reason instanceof Error ? `${reason.name}: ${reason.message}` : `Unhandled rejection: ${stringify(reason)}`,
      stack: reason instanceof Error ? reason.stack : undefined,
    });
  };

  window.addEventListener('error', onError);
  window.addEventListener('unhandledrejection', onRejection);
  return () => {
    window.removeEventListener('error', onError);
    window.removeEventListener('unhandledrejection', onRejection);
  };
}
