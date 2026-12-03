import { useState } from 'react';
import type { Finding, FindingCategory, FlowStep } from '../sdk';
import { SCAN_SEVERITY_LABEL, SEVERITY_CLASS, shortUrl } from './format';

const CATEGORY_LABEL: Record<FindingCategory, string> = {
  javascript: 'JavaScript',
  network: 'Network',
  accessibility: 'Accessibility',
  images: 'Images',
  layout: 'Layout',
  performance: 'Performance',
  ux: 'User experience',
  seo: 'SEO',
};

export function FindingsList({ findings }: { findings: Finding[] }) {
  const categories = [...new Set(findings.map((f) => f.category))];
  const [filter, setFilter] = useState<FindingCategory | 'all'>('all');
  const shown = filter === 'all' ? findings : findings.filter((f) => f.category === filter);

  if (findings.length === 0) return <p className="py-6 text-sm text-ink-faint">No problems found. Nice.</p>;

  return (
    <div>
      <div className="mb-3 flex flex-wrap gap-1.5" role="group" aria-label="Filter by category">
        {(['all', ...categories] as const).map((c) => (
          <button
            key={c}
            type="button"
            aria-pressed={filter === c}
            onClick={() => setFilter(c)}
            className={`rounded border px-2.5 py-1 text-xs transition-colors ${filter === c ? 'border-primary bg-primary text-white' : 'border-line text-ink-soft hover:border-ink-faint hover:text-ink'}`}
          >
            {c === 'all' ? `All ${findings.length}` : `${CATEGORY_LABEL[c]} ${findings.filter((f) => f.category === c).length}`}
          </button>
        ))}
      </div>

      <ul className="divide-y divide-line/70">
        {shown.map((f) => (
          <li key={f.id} className="grid grid-cols-[4.5rem_1fr] gap-3 py-3">
            <span className={`h-fit rounded px-1.5 py-0.5 text-center text-xs font-medium ${SEVERITY_CLASS[f.severity]}`}>{SCAN_SEVERITY_LABEL[f.severity]}</span>
            <div className="min-w-0">
              <p className="font-medium">
                {f.title}
                {f.count && f.count > 1 && <span className="ml-2 font-mono text-xs font-normal text-ink-faint">×{f.count}</span>}
              </p>
              {f.detail && <p className="mt-1 font-mono text-xs break-words whitespace-pre-line text-ink-soft">{f.detail}</p>}
              <p className="mt-1.5 text-xs text-ink-faint">
                {CATEGORY_LABEL[f.category]} · {f.pageUrl.startsWith('http') ? shortUrl(f.pageUrl) : f.pageUrl}
              </p>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

const STATUS = {
  passed: { mark: '✓', className: 'border-ok text-ok', label: 'Passed' },
  failed: { mark: '✕', className: 'border-signal bg-signal text-white', label: 'Failed' },
  inconclusive: { mark: '?', className: 'border-warn text-warn', label: 'Inconclusive' },
  skipped: { mark: '–', className: 'border-line text-ink-faint', label: 'Skipped' },
} as const;

export function FlowView({ steps }: { steps: FlowStep[] }) {
  if (steps.length === 0) return <p className="py-6 text-sm text-ink-faint">No flow was run.</p>;
  return (
    <ol className="relative">
      {steps.map((s, i) => {
        const st = STATUS[s.status];
        return (
          <li key={s.name} className="relative grid grid-cols-[2rem_1fr] gap-3 pb-6 last:pb-0">
            {i < steps.length - 1 && <span aria-hidden className="absolute top-8 bottom-0 left-[0.95rem] w-px bg-line" />}
            <span aria-label={st.label} className={`z-10 grid size-8 place-items-center rounded-full border-2 bg-paper text-sm font-semibold ${st.className}`}>
              {st.mark}
            </span>
            <div className="min-w-0 pt-1">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className={`font-medium ${s.status === 'skipped' ? 'text-ink-faint' : ''}`}>{s.name}</p>
                {s.durationMs > 0 && <span className="font-mono text-xs text-ink-faint">{(s.durationMs / 1000).toFixed(1)} s</span>}
              </div>
              {s.detail && <p className={`mt-0.5 text-sm ${s.status === 'failed' ? 'text-signal-dark' : 'text-ink-soft'}`}>{s.detail}</p>}
              {s.url && s.status !== 'skipped' && <p className="mt-0.5 truncate font-mono text-xs text-ink-faint">{shortUrl(s.url)}</p>}
              {s.screenshot && (
                <details className="mt-2">
                  <summary className="cursor-pointer text-xs text-ink-soft hover:text-ink">Screenshot</summary>
                  <img src={s.screenshot} alt={`Page after “${s.name}”`} className="mt-2 w-full max-w-lg rounded border border-line" loading="lazy" />
                </details>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
