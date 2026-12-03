import { useEffect, useState } from 'react';
import { listReports, type BugReport } from '../sdk';
import { summarize } from '../widget/summary';
import { SCAN_SEVERITY_LABEL, SEVERITY_CLASS, SEVERITY_LABEL, timeAgo } from './format';
import { Shell } from './Shell';

export function ReportsList() {
  const [reports, setReports] = useState<BugReport[] | null>(null);

  useEffect(() => {
    listReports().then(setReports, () => setReports([]));
  }, []);

  return (
    <Shell>
      <div className="mb-6 flex items-end justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Reports</h1>
          <p className="mt-1 text-sm text-ink-soft">Saved in this browser. Newest first.</p>
        </div>
      </div>

      {reports === null ? (
        <p className="text-sm text-ink-faint">Loading…</p>
      ) : reports.length === 0 ? (
        <div className="rounded-md border border-dashed border-line px-6 py-14 text-center">
          <p className="font-medium">No reports yet</p>
          <p className="mt-1 text-sm text-ink-soft">
            <a href="#/scan" className="text-signal-dark underline underline-offset-4">Scan a website</a>, or open the <a href="#/" className="text-signal-dark underline underline-offset-4">demo shop</a>, break something and press Report bug.
          </p>
        </div>
      ) : (
        <ul className="divide-y divide-line overflow-hidden rounded-md border border-line bg-white">
          {reports.map((r) => {
            const s = summarize(r.events);
            return (
              <li key={r.id}>
                <a href={`#/report/${r.id}`} className="flex items-center gap-4 px-4 py-3.5 hover:bg-paper">
                  <span className={`w-24 shrink-0 rounded px-2 py-0.5 text-center text-xs font-medium ${SEVERITY_CLASS[r.severity]}`}>
                    {r.source === 'scan' ? SCAN_SEVERITY_LABEL[r.severity] : SEVERITY_LABEL[r.severity]}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">
                      {r.source === 'scan' && <span className="mr-2 rounded border border-line px-1.5 py-px align-middle text-[11px] font-normal text-ink-soft">Scan</span>}
                      {r.title}
                    </span>
                    <span className="block truncate font-mono text-xs text-ink-faint">{r.environment.url}</span>
                  </span>
                  <span className="hidden shrink-0 font-mono text-xs text-ink-soft sm:block">
                    {s.errors > 0 && <span className="text-signal-dark">{s.errors} err · </span>}
                    {s.failedRequests > 0 && <span className="text-signal-dark">{s.failedRequests} failed · </span>}
                    {r.source === 'scan' ? `${r.findings?.length ?? 0} findings` : `${r.events.length} events`}
                  </span>
                  <span className="w-20 shrink-0 text-right text-xs text-ink-faint">{timeAgo(r.createdAt)}</span>
                </a>
              </li>
            );
          })}
        </ul>
      )}
    </Shell>
  );
}
