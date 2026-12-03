import { useSyncExternalStore } from 'react';
import { getBugCast, type BugCastEvent } from '../sdk';

export function useBugCastEvents(): BugCastEvent[] {
  const client = getBugCast();
  return useSyncExternalStore(client.subscribe, client.getEvents);
}
