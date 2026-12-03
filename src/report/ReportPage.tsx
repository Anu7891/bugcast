import { useEffect, useState, type ReactNode } from 'react';
import { getReport, type BugCastEvent, type BugReport } from '../sdk';
import { FindingsList, FlowView } from './ScanSections';
import { summarize } from '../widget/summary';
import { SCAN_SEVERITY_LABEL, SEVERITY_CLASS, SEVERITY_LABEL, offset, shortUrl, timeAgo } from './format';
import { Shell } from './Shell';

type Tab = 'findings' | 'flow' | 'steps' | 'console' | 'network' | 'environment';

export function ReportPage({ id }: { id: string }) {
  const [report, setReport] = useState<BugReport | null | undefined>(undefined);
  const [tab, setTab] = useState<Tab>('steps');

  useEffect(() => {
    getReport(id).then(
      (r) => {
        setReport(r ?? null);
        setTab(r?.source === 'scan' ? 'findings' : 'steps');
      },
      () => setReport(null),
    );
  }, [id]);

  if (report === undefined) return <Shell><p className="text-sm text-ink-faint">Loading report…</p></Shell>;
  if (report === null)
    return (
      <Shell>
        <div className="rounded-md border border-dashed border-line px-6 py-14 text-center">
          <p className="font-medium">Report not found</p>
          <p className="mt-1 text-sm text-ink-soft">Reports are stored in the browser that created them. <a href="#/reports" className="text-primary underline underline-offset-4">See saved reports</a></p>
        </div>
      </Shell>
    );

  const s = summarize(report.events);
  const consoleEvents = report.events.filter((e) => e.kind === 'console' || e.kind === 'error');
  const networkEvents = report.events.filter((e) => e.kind === 'network');
  const isScan = report.source === 'scan';
  const findings = report.findings ?? [];
  const flowFailed = report.flow?.some((f) => f.status === 'failed') ?? false;
  const tabs: { id: Tab; label: string; count?: number; alert?: boolean }[] = [
    ...(isScan
      ? [
          { id: 'findings' as const, label: 'Findings', count: findings.length, alert: findings.some((f) => f.severity === 'high' || f.severity === 'critical') },
          { id: 'flow' as const, label: 'Flow', count: report.flow?.length ?? 0, alert: flowFailed },
        ]
      : []),
    { id: 'steps', label: isScan ? 'Activity' : 'Steps', count: report.events.length },
    { id: 'console', label: 'Console', count: consoleEvents.length, alert: s.errors > 0 },
    { id: 'network', label: 'Network', count: networkEvents.length, alert: s.failedRequests > 0 },
    { id: 'environment', label: 'Environment' },
  ];

  return (
    <Shell>
      <a href="#/reports" className="text-sm text-ink-soft hover:text-ink">← All reports</a>

      <header className="mt-4 mb-8">
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <span className={`rounded px-2 py-0.5 font-medium ${SEVERITY_CLASS[report.severity]}`}>
            {isScan ? `Worst: ${SCAN_SEVERITY_LABEL[report.severity]}` : SEVERITY_LABEL[report.severity]}
          </span>
          {isScan && <span className="rounded border border-line px-2 py-0.5 font-medium text-ink-soft">Automated scan</span>}
          <span className="text-ink-faint">{isScan ? 'Scanned' : 'Reported'} {timeAgo(report.createdAt)}</span>
          <span className="font-mono text-ink-faint">#{report.id.slice(0, 8)}</span>
        </div>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight">{report.title}</h1>
        {report.description && <p className="mt-3 max-w-2xl whitespace-pre-line text-ink-soft">{report.description}</p>}
        <p className="mt-3 font-mono text-xs text-ink-faint">{report.environment.url}</p>
      </header>

      <div className="grid gap-8 lg:grid-cols-[1fr_18rem]">
        <section>
          <div role="tablist" aria-label="Report details" className="flex gap-1 border-b border-line">
            {tabs.map((t) => (
              <button
                key={t.id}
                role="tab"
                id={`tab-${t.id}`}
                aria-selected={tab === t.id}
                aria-controls={`panel-${t.id}`}
                onClick={() => setTab(t.id)}
                className={`-mb-px flex items-center gap-2 border-b-2 px-3 py-2 text-sm transition-colors ${tab === t.id ? 'border-primary font-medium text-ink' : 'border-transparent text-ink-soft hover:text-ink'}`}
              >
                {t.label}
                {t.count !== undefined && (
                  <span className={`font-mono text-xs ${t.alert ? 'text-signal' : 'text-ink-faint'}`}>{t.count}</span>
                )}
              </button>
            ))}
          </div>

          <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`} className="pt-4">
            {tab === 'findings' && <FindingsList findings={findings} />}
            {tab === 'flow' && <FlowView steps={report.flow ?? []} />}
            {tab === 'steps' && <EventList events={report.events} reportedAt={report.createdAt} />}
            {tab === 'console' && <EventList events={consoleEvents} reportedAt={report.createdAt} empty="Nothing was logged." />}
            {tab === 'network' && <EventList events={networkEvents} reportedAt={report.createdAt} empty="No requests were made." />}
            {tab === 'environment' && <Environment report={report} />}
          </div>
        </section>

        <aside className="space-y-4">
          {report.screenshot ? (
            <figure>
              <img src={report.screenshot} alt={`Screenshot of ${shortUrl(report.environment.url)} when the bug was reported`} className="w-full rounded-md border border-line" />
              <figcaption className="mt-1.5 text-xs text-ink-faint">{isScan ? 'Start page, as the scanner saw it' : 'Page at the moment of reporting'}</figcaption>
            </figure>
          ) : (
            <p className="rounded-md border border-dashed border-line p-4 text-xs text-ink-faint">No screenshot attached.</p>
          )}
          {report.pagesVisited && report.pagesVisited.length > 0 && (
            <section>
              <h2 className="mb-2 text-xs font-medium tracking-wide text-ink-faint uppercase">Pages visited</h2>
              <ol className="space-y-1 font-mono text-xs text-ink-soft">
                {report.pagesVisited.map((p) => (
                  <li key={p} className="truncate" title={p}>
                    {shortUrl(p)}
                  </li>
                ))}
              </ol>
            </section>
          )}
          <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-md border border-line bg-line text-sm">
            <Stat label="Errors" value={s.errors} alert={s.errors > 0} />
            <Stat label="Failed requests" value={s.failedRequests} alert={s.failedRequests > 0} />
            <Stat label="Clicks" value={s.clicks} />
            <Stat label="Warnings" value={s.warnings} />
          </dl>
        </aside>
      </div>
    </Shell>
  );
}

function Stat({ label, value, alert }: { label: string; value: number; alert?: boolean }) {
  return (
    <div className="bg-white px-3 py-2.5">
      <dt className="text-xs text-ink-faint">{label}</dt>
      <dd className={`font-mono text-lg ${alert ? 'text-signal' : ''}`}>{value}</dd>
    </div>
  );
}

function EventList({ events, reportedAt, empty = 'Nothing captured.' }: { events: BugCastEvent[]; reportedAt: number; empty?: string }) {
  if (events.length === 0) return <p className="py-6 text-sm text-ink-faint">{empty}</p>;
  return (
    <ol className="divide-y divide-line/70 font-mono text-[13px]">
      {events.map((e) => (
        <EventRow key={e.id} event={e} reportedAt={reportedAt} />
      ))}
    </ol>
  );
}

function EventRow({ event: e, reportedAt }: { event: BugCastEvent; reportedAt: number }) {
  let tag: string;
  let tone = 'text-ink-soft';
  let body: ReactNode;
  let detail: string | undefined;
  let rowTone = '';

  switch (e.kind) {
    case 'console':
      tag = e.level;
      if (e.level === 'error') { tone = 'text-signal'; rowTone = 'bg-signal-wash/50'; }
      else if (e.level === 'warn') { tone = 'text-warn'; rowTone = 'bg-warn-wash/50'; }
      body = <span className="break-all whitespace-pre-wrap">{e.message}</span>;
      break;
    case 'error':
      tag = e.source === 'unhandledrejection' ? 'promise' : 'error';
      tone = 'text-signal';
      rowTone = 'bg-signal-wash/50';
      body = <span className="break-all">{e.message}</span>;
      detail = e.stack;
      break;
    case 'network':
      tag = e.method;
      if (!e.ok) { tone = 'text-signal'; rowTone = 'bg-signal-wash/50'; }
      body = (
        <span className="flex min-w-0 gap-3">
          <span className="min-w-0 flex-1 truncate" title={e.url}>{shortUrl(e.url)}</span>
          <span className={e.ok ? 'text-ok' : 'text-signal'}>{e.status ?? 'failed'}</span>
          <span className="w-14 text-right text-ink-faint">{e.durationMs} ms</span>
        </span>
      );
      detail = e.error;
      break;
    case 'click':
      tag = 'click';
      tone = 'text-ink';
      body = (
        <span className="font-sans">
          Clicked <b className="font-medium">{e.text ? `“${e.text}”` : 'element'}</b> <span className="font-mono text-xs text-ink-faint">{e.selector}</span>
        </span>
      );
      break;
    case 'input':
      tag = 'input';
      body = (
        <span className="font-sans">
          {e.value !== undefined ? <>Set to <b className="font-medium">{e.value}</b></> : <>Typed {e.valueLength} characters</>}{' '}
          <span className="font-mono text-xs text-ink-faint">{e.selector}</span>
        </span>
      );
      break;
    case 'navigation':
      tag = 'nav';
      body = <span className="font-sans">Opened <span className="font-mono text-xs">{shortUrl(e.url)}</span></span>;
      break;
  }

  return (
    <li className={`grid grid-cols-[4rem_4.5rem_1fr] items-baseline gap-2 px-2 py-2 ${rowTone}`}>
      <span className="text-xs text-ink-faint tabular-nums" title={new Date(e.t).toLocaleTimeString()}>{offset(e.t, reportedAt)}</span>
      <span className={`text-xs uppercase ${tone}`}>{tag}</span>
      <span className="min-w-0">
        {body}
        {detail && (
          <details className="mt-1">
            <summary className="cursor-pointer text-xs text-ink-faint">Details</summary>
            <pre className="mt-1 overflow-x-auto text-xs whitespace-pre-wrap text-ink-soft">{detail}</pre>
          </details>
        )}
      </span>
    </li>
  );
}

function Environment({ report }: { report: BugReport }) {
  const env = report.environment;
  const rows: [string, string][] = [
    ['Page', env.url],
    ['Browser', env.userAgent],
    ['Platform', env.platform],
    ['Viewport', `${env.viewport.width} × ${env.viewport.height}`],
    ['Screen', `${env.screen.width} × ${env.screen.height} @${env.devicePixelRatio}x`],
    ['Language', env.language],
    ['Time zone', env.timezone],
    ['Online', env.online ? 'Yes' : 'No'],
    ['Session length', `${Math.round((report.createdAt - report.sessionStartedAt) / 1000)} s before reporting`],
  ];
  return (
    <dl className="divide-y divide-line/70 text-sm">
      {rows.map(([k, v]) => (
        <div key={k} className="grid grid-cols-[9rem_1fr] gap-4 py-2.5">
          <dt className="text-ink-faint">{k}</dt>
          <dd className="font-mono text-[13px] break-all">{v}</dd>
        </div>
      ))}
    </dl>
  );
}
