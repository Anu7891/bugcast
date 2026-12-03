import { useCallback, useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from 'react';
import { getBugCast, type BugReport, type Severity } from '../sdk';
import { captureScreenshot } from '../sdk/screenshot';
import { summarize, type EventSummary } from './summary';
import { useBugCastEvents } from './useBugCastEvents';

type Stage =
  | { name: 'idle' }
  | { name: 'capturing' }
  | { name: 'form'; screenshot?: string }
  | { name: 'sent'; report: BugReport };

/** Severity in the reporter's words, not the triager's. */
const SEVERITIES: { value: Severity; label: string; hint: string }[] = [
  { value: 'low', label: 'Cosmetic', hint: 'Looks off, works fine' },
  { value: 'medium', label: 'Annoying', hint: 'Works, but gets in the way' },
  { value: 'high', label: 'Blocks me', hint: "Can't finish what I was doing" },
  { value: 'critical', label: 'Urgent', hint: 'Data loss, payments or security' },
];

export function BugCastWidget() {
  const events = useBugCastEvents();
  const summary = summarize(events);
  const [stage, setStage] = useState<Stage>({ name: 'idle' });

  const open = useCallback(async () => {
    setStage({ name: 'capturing' });
    // Let "Capturing…" paint before html-to-image takes over the main thread.
    await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
    const screenshot = await captureScreenshot();
    setStage({ name: 'form', screenshot });
  }, []);

  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.altKey && e.key.toLowerCase() === 'b' && stage.name === 'idle') {
        e.preventDefault();
        void open();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, stage.name]);

  return (
    <div data-bugcast-ignore className="fixed right-4 bottom-4 z-[2147483000] font-sans sm:right-6 sm:bottom-6">
      {(stage.name === 'idle' || stage.name === 'capturing') && (
        <button
          type="button"
          onClick={open}
          disabled={stage.name === 'capturing'}
          title="Report a bug (Alt + B)"
          className="group flex items-center gap-3 rounded-md border border-ink bg-ink py-2.5 pr-3 pl-3.5 text-sm text-paper shadow-[0_6px_20px_-6px_rgb(28_26_23/0.5)] transition-transform hover:-translate-y-0.5 disabled:translate-y-0 disabled:cursor-progress"
        >
          <BugGlyph />
          <span className="font-medium">{stage.name === 'capturing' ? 'Capturing page…' : 'Report bug'}</span>
          {stage.name === 'idle' &&
            (summary.errors > 0 ? (
              <span className="flex items-center gap-1.5 border-l border-paper/20 pl-3 font-mono text-xs text-[#ff9b7a]">
                <span className="size-1.5 rounded-full bg-signal" aria-hidden />
                {summary.errors} {summary.errors === 1 ? 'error' : 'errors'}
              </span>
            ) : (
              <kbd className="border-l border-paper/20 pl-3 font-mono text-xs text-paper/50">Alt B</kbd>
            ))}
        </button>
      )}

      {(stage.name === 'form' || stage.name === 'sent') && (
        <ReportDialog
          stage={stage}
          summary={summary}
          onClose={() => setStage({ name: 'idle' })}
          onSent={(report) => setStage({ name: 'sent', report })}
        />
      )}
    </div>
  );
}

interface DialogProps {
  stage: Extract<Stage, { name: 'form' } | { name: 'sent' }>;
  summary: EventSummary;
  onClose: () => void;
  onSent: (report: BugReport) => void;
}

function ReportDialog({ stage, summary, onClose, onSent }: DialogProps) {
  const headingId = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const titleRef = useRef<HTMLInputElement>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [severity, setSeverity] = useState<Severity>('medium');
  const [includeScreenshot, setIncludeScreenshot] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
    // showModal() focuses the first focusable element (the close button), so move focus explicitly.
    titleRef.current?.focus();
  }, []);

  const screenshot = stage.name === 'form' ? stage.screenshot : stage.report.screenshot;

  const submit = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!title.trim() || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const report = await getBugCast().createReport({
        title: title.trim(),
        description: description.trim(),
        severity,
        screenshot: includeScreenshot ? screenshot : undefined,
      });
      onSent(report);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the report. Try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const onFormKeyDown = (e: KeyboardEvent) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') formRef.current?.requestSubmit();
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={headingId}
      onCancel={onClose}
      className="m-auto max-h-[calc(100vh-2rem)] w-[min(34rem,calc(100vw-1.5rem))] overflow-y-auto rounded-lg border border-line bg-paper p-0 text-ink shadow-[0_24px_60px_-12px_rgb(28_26_23/0.45)]"
    >
      <header className="flex items-start justify-between gap-4 border-b border-line px-6 pt-5 pb-4">
        <div>
          <h2 id={headingId} className="text-lg font-semibold tracking-tight">
            {stage.name === 'sent' ? 'Thanks, it’s filed.' : 'What went wrong?'}
          </h2>
          <p className="mt-0.5 text-sm text-ink-soft">
            {stage.name === 'sent'
              ? 'Send this link to whoever fixes it. Everything they need is on that page.'
              : 'A sentence is enough. We’ll attach the technical details for you.'}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="-mt-1 -mr-2 rounded p-2 text-ink-faint hover:bg-paper-dim hover:text-ink"
        >
          <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden>
            <path d="M2 2l10 10M12 2L2 12" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          </svg>
        </button>
      </header>

      {stage.name === 'sent' ? (
        <SentView report={stage.report} onClose={onClose} />
      ) : (
        <form ref={formRef} onSubmit={submit} onKeyDown={onFormKeyDown} className="px-6 pt-5 pb-6">
          <div className="space-y-5">
            <Field label="Summary" htmlFor="bc-title">
              <input
                id="bc-title"
                ref={titleRef}
                required
                maxLength={120}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Checkout button does nothing"
                className={inputClass}
              />
            </Field>

            <Field label="What were you doing?" optional htmlFor="bc-desc">
              <textarea
                id="bc-desc"
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Added two plants to the cart, clicked Checkout, nothing happened."
                className={`${inputClass} resize-y`}
              />
            </Field>

            <fieldset>
              <legend className="mb-2 text-sm font-medium">How bad is it?</legend>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {SEVERITIES.map((s) => (
                  <label
                    key={s.value}
                    className="cursor-pointer rounded-md border border-line bg-white/60 px-3 py-2 transition-colors hover:border-ink-faint has-checked:border-ink has-checked:bg-ink has-checked:text-paper has-focus-visible:outline-2 has-focus-visible:outline-signal"
                  >
                    <input
                      type="radio"
                      name="severity"
                      value={s.value}
                      checked={severity === s.value}
                      onChange={() => setSeverity(s.value)}
                      className="sr-only"
                    />
                    <span className="block text-sm font-medium">{s.label}</span>
                    <span className="block text-xs leading-snug opacity-70">{s.hint}</span>
                  </label>
                ))}
              </div>
            </fieldset>

            <Attachments
              summary={summary}
              screenshot={screenshot}
              includeScreenshot={includeScreenshot}
              onToggleScreenshot={setIncludeScreenshot}
            />
          </div>

          {error && (
            <p role="alert" className="mt-4 rounded-md bg-signal-wash px-3 py-2 text-sm text-signal-dark">
              {error}
            </p>
          )}

          <div className="mt-6 flex items-center justify-between gap-3">
            <span className="hidden font-mono text-xs text-ink-faint sm:inline">Ctrl + Enter to send</span>
            <div className="ml-auto flex gap-2">
              <button type="button" onClick={onClose} className="rounded-md px-4 py-2 text-sm font-medium text-ink-soft hover:bg-paper-dim hover:text-ink">
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting || !title.trim()}
                className="rounded-md bg-signal px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-signal-dark disabled:cursor-not-allowed disabled:opacity-50"
              >
                {submitting ? 'Saving…' : 'Send report'}
              </button>
            </div>
          </div>
        </form>
      )}
    </dialog>
  );
}

function Attachments({
  summary,
  screenshot,
  includeScreenshot,
  onToggleScreenshot,
}: {
  summary: EventSummary;
  screenshot?: string;
  includeScreenshot: boolean;
  onToggleScreenshot: (v: boolean) => void;
}) {
  const problems = [
    summary.errors && `${summary.errors} ${summary.errors === 1 ? 'error' : 'errors'}`,
    summary.failedRequests && `${summary.failedRequests} failed ${summary.failedRequests === 1 ? 'request' : 'requests'}`,
  ].filter(Boolean);

  return (
    <section className="rounded-md border border-dashed border-line p-3">
      <h3 className="mb-3 text-xs font-medium tracking-wide text-ink-faint uppercase">Attached automatically</h3>
      <div className="flex gap-3">
        {screenshot ? (
          <label className="group relative block w-28 shrink-0 cursor-pointer">
            <img
              src={screenshot}
              alt="Screenshot of the page when you clicked Report bug"
              className={`h-20 w-28 rounded border border-line object-cover object-top transition-opacity ${includeScreenshot ? '' : 'opacity-30 grayscale'}`}
            />
            <span className="mt-1.5 flex items-center gap-1.5 text-xs text-ink-soft">
              <input type="checkbox" checked={includeScreenshot} onChange={(e) => onToggleScreenshot(e.target.checked)} className="accent-ink" />
              Screenshot
            </span>
          </label>
        ) : (
          <p className="w-28 shrink-0 text-xs text-ink-faint">Screenshot unavailable on this page.</p>
        )}
        <ul className="min-w-0 space-y-1 text-sm">
          {problems.length > 0 && (
            <li className="font-medium text-signal-dark">{problems.join(', ')}</li>
          )}
          <li className="text-ink-soft">
            {summary.clicks} {summary.clicks === 1 ? 'step' : 'steps'} you took
          </li>
          <li className="text-ink-soft">
            {summary.console} console {summary.console === 1 ? 'message' : 'messages'}, {summary.network} network {summary.network === 1 ? 'request' : 'requests'}
          </li>
          <li className="text-ink-soft">Browser, screen size and page URL</li>
        </ul>
      </div>
      <p className="mt-3 border-t border-line pt-2 text-xs text-ink-faint">Anything you typed into fields on the page is never recorded, only its length.</p>
    </section>
  );
}

function SentView({ report, onClose }: { report: BugReport; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  const link = `${window.location.origin}${window.location.pathname}#/report/${report.id}`;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard can be blocked; the field stays selectable.
    }
  };

  return (
    <div className="px-6 pt-5 pb-6">
      <label htmlFor="bc-link" className="mb-1.5 block text-sm font-medium">
        Report link
      </label>
      <div className="flex gap-2">
        <input
          id="bc-link"
          readOnly
          value={link}
          onFocus={(e) => e.target.select()}
          className="min-w-0 flex-1 rounded-md border border-line bg-white px-3 py-2 font-mono text-xs text-ink-soft"
        />
        <button type="button" onClick={copy} className="w-20 rounded-md border border-ink bg-ink px-3 py-2 text-sm font-medium text-paper hover:bg-ink/85" aria-live="polite">
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <div className="mt-6 flex justify-end gap-2">
        <button type="button" onClick={onClose} className="rounded-md px-4 py-2 text-sm font-medium text-ink-soft hover:bg-paper-dim hover:text-ink">
          Back to the page
        </button>
        <a href={`#/report/${report.id}`} onClick={onClose} className="rounded-md bg-signal px-4 py-2 text-sm font-medium text-white hover:bg-signal-dark">
          Open report
        </a>
      </div>
    </div>
  );
}

const inputClass =
  'w-full rounded-md border border-line bg-white px-3 py-2 text-sm text-ink placeholder:text-ink-faint/80 outline-none transition-colors focus:border-ink';

function Field({ label, optional, htmlFor, children }: { label: string; optional?: boolean; htmlFor: string; children: ReactNode }) {
  return (
    <div>
      <label htmlFor={htmlFor} className="mb-1.5 flex items-baseline gap-2 text-sm font-medium">
        {label}
        {optional && <span className="text-xs font-normal text-ink-faint">optional</span>}
      </label>
      {children}
    </div>
  );
}

function BugGlyph() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden className="text-signal">
      <ellipse cx="8" cy="9.5" rx="3.6" ry="4.5" fill="currentColor" />
      <path d="M8 5v9" stroke="#1c1a17" strokeWidth="1" />
      <path d="M5.5 4.2L4 2.5M10.5 4.2L12 2.5M4.4 8H2M11.6 8H14M4.6 11.5l-2 1.2M11.4 11.5l2 1.2" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
    </svg>
  );
}
