import { captureConsole } from './capture/console';
import { captureErrors } from './capture/errors';
import { captureInteractions } from './capture/interactions';
import { captureNetwork } from './capture/network';
import { collectEnvironment } from './environment';
import { saveReport } from './storage';
import type { BugCastEvent, BugReport, NewEvent, Severity } from './types';
import { uid } from './utils';

export interface BugCastOptions {
  /** Oldest events are dropped once this many are held. Default 500. */
  maxEvents?: number;
}

export interface ReportInput {
  title: string;
  description: string;
  severity: Severity;
  screenshot?: string;
}

export class BugCastClient {
  readonly sessionStartedAt = Date.now();
  private readonly maxEvents: number;
  private events: BugCastEvent[] = [];
  private listeners = new Set<() => void>();
  private teardowns: Array<() => void> = [];
  private notifyQueued = false;

  constructor(options: BugCastOptions = {}) {
    this.maxEvents = options.maxEvents ?? 500;
  }

  start(): void {
    if (this.teardowns.length) return;
    this.teardowns = [
      captureConsole(this.push),
      captureNetwork(this.push),
      captureErrors(this.push),
      captureInteractions(this.push),
    ];
  }

  stop(): void {
    this.teardowns.forEach((teardown) => teardown());
    this.teardowns = [];
  }

  push = (event: NewEvent): void => {
    this.events.push({ ...event, id: uid(), t: Date.now() } as BugCastEvent);
    if (this.events.length > this.maxEvents) this.events.splice(0, this.events.length - this.maxEvents);
    this.scheduleNotify();
  };

  /** Stable snapshot for useSyncExternalStore: a new array only after a change. */
  getEvents = (): BugCastEvent[] => this.events;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  async createReport(input: ReportInput): Promise<BugReport> {
    const report: BugReport = {
      id: uid(),
      ...input,
      createdAt: Date.now(),
      sessionStartedAt: this.sessionStartedAt,
      environment: collectEnvironment(),
      events: [...this.events],
    };
    await saveReport(report);
    return report;
  }

  // Events can arrive mid-render (React logs warnings via console.error), so listeners
  // are told on a microtask instead of synchronously.
  private scheduleNotify(): void {
    if (this.notifyQueued) return;
    this.notifyQueued = true;
    queueMicrotask(() => {
      this.notifyQueued = false;
      this.events = [...this.events];
      this.listeners.forEach((listener) => listener());
    });
  }
}

let client: BugCastClient | null = null;

/** Starts capturing. Safe to call more than once: later calls return the same client. */
export function initBugCast(options?: BugCastOptions): BugCastClient {
  if (!client) {
    client = new BugCastClient(options);
    client.start();
  }
  return client;
}

export function getBugCast(): BugCastClient {
  if (!client) throw new Error('BugCast is not initialised. Call initBugCast() first.');
  return client;
}

export { deleteReport, getReport, listReports, saveReport } from './storage';
export type * from './types';
