export type ConsoleLevel = 'log' | 'info' | 'warn' | 'error' | 'debug';
export type Severity = 'low' | 'medium' | 'high' | 'critical';

interface EventMeta {
  id: string;
  /** Epoch milliseconds when the event was recorded. */
  t: number;
}

export interface ConsoleEvent extends EventMeta {
  kind: 'console';
  level: ConsoleLevel;
  message: string;
}

export interface NetworkEvent extends EventMeta {
  kind: 'network';
  transport: 'fetch' | 'xhr' | 'document' | 'resource';
  method: string;
  url: string;
  /** null when the request never got a response (offline, CORS, aborted). */
  status: number | null;
  ok: boolean;
  durationMs: number;
  error?: string;
}

export interface ClickEvent extends EventMeta {
  kind: 'click';
  selector: string;
  text: string;
}

export interface UserInputEvent extends EventMeta {
  kind: 'input';
  selector: string;
  /** Free-text values are never stored, only their length. */
  valueLength: number;
  /** Stored only for non-sensitive controls: select, checkbox, radio. */
  value?: string;
}

export interface NavigationEvent extends EventMeta {
  kind: 'navigation';
  url: string;
}

export interface RuntimeErrorEvent extends EventMeta {
  kind: 'error';
  source: 'error' | 'unhandledrejection';
  message: string;
  stack?: string;
}

export type BugCastEvent =
  | ConsoleEvent
  | NetworkEvent
  | ClickEvent
  | UserInputEvent
  | NavigationEvent
  | RuntimeErrorEvent;

export type EventKind = BugCastEvent['kind'];

type WithoutMeta<T> = T extends unknown ? Omit<T, keyof EventMeta> : never;
/** An event as produced by a capturer, before the client stamps id and time. */
export type NewEvent = WithoutMeta<BugCastEvent>;
export type Push = (event: NewEvent) => void;

export interface EnvironmentInfo {
  url: string;
  userAgent: string;
  language: string;
  platform: string;
  timezone: string;
  online: boolean;
  viewport: { width: number; height: number };
  screen: { width: number; height: number };
  devicePixelRatio: number;
}

export type FindingCategory =
  | 'javascript'
  | 'network'
  | 'accessibility'
  | 'images'
  | 'layout'
  | 'performance'
  | 'ux'
  | 'seo';

/** A problem the site scanner detected on its own (no user report involved). */
export interface Finding {
  id: string;
  severity: Severity;
  category: FindingCategory;
  title: string;
  detail?: string;
  pageUrl: string;
  /** How many times or elements it occurred, when more than one. */
  count?: number;
}

export interface BugReport {
  id: string;
  /** 'widget' when a person filed it, 'scan' when the site scanner produced it. */
  source?: 'widget' | 'scan';
  findings?: Finding[];
  /** Steps of the scripted user journey the scanner walked. */
  flow?: FlowStep[];
  /** Pages the scanner visited, in order. */
  pagesVisited?: string[];
  title: string;
  description: string;
  severity: Severity;
  createdAt: number;
  sessionStartedAt: number;
  /** JPEG data URL of the page at report time. */
  screenshot?: string;
  environment: EnvironmentInfo;
  events: BugCastEvent[];
}

export interface FlowStep {
  name: string;
  /** inconclusive: the agent couldn't find something; may be a real problem or an unusual design. */
  status: 'passed' | 'failed' | 'inconclusive' | 'skipped';
  detail?: string;
  url?: string;
  durationMs: number;
  /** JPEG data URL of the page after the step. */
  screenshot?: string;
}
