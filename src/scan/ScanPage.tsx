import { useEffect, useRef, useState, type FormEvent } from 'react';
import { saveReport, type BugReport } from '../sdk';
import { Shell } from '../report/Shell';

type ScanMessage = { type: 'progress'; message: string } | { type: 'done'; report: BugReport } | { type: 'error'; message: string };

const CHECKS = [
  ['Crashes', 'Uncaught JavaScript errors, React hydration problems, console errors'],
  ['Network', 'Failed requests and pages that error or never finish loading'],
  ['Shopping flow', 'Search → product → add to cart → cart → checkout button'],
  ['Phones', 'Sideways scrolling and popups that cover the screen'],
  ['Accessibility', 'Serious issues found by axe-core: contrast, labels, ARIA'],
  ['Basics', 'Broken images, slow or heavy pages, missing titles'],
] as const;

/** Static hosts (GitHub Pages) can't run the Node + Chrome scanner. */
const SCANNER_AVAILABLE = import.meta.env.VITE_SCANNER !== 'off';
const REPO_URL = 'https://github.com/' + (import.meta.env.VITE_REPO ?? '');

function normaliseUrl(input: string): string {
  const trimmed = input.trim();
  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
}

export function ScanPage() {
  const [url, setUrl] = useState('');
  const [permitted, setPermitted] = useState(false);
  const [running, setRunning] = useState(false);
  const [steps, setSteps] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const startedAt = useRef(0);

  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => setElapsed(Math.round((Date.now() - startedAt.current) / 1000)), 1000);
    return () => clearInterval(timer);
  }, [running]);

  const scan = async (e: FormEvent) => {
    e.preventDefault();
    setRunning(true);
    setSteps([]);
    setError(null);
    setElapsed(0);
    startedAt.current = Date.now();

    try {
      const res = await fetch('/api/scan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: normaliseUrl(url) }),
      });
      if (!res.body) throw new Error('The scanner did not respond.');
      if (res.status === 404) throw new Error('The scanner isn’t running. Start BugCast with “npm run dev”.');

      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
      let buffer = '';
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += value;
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';
        for (const line of lines) {
          if (!line.trim()) continue;
          const msg = JSON.parse(line) as ScanMessage;
          if (msg.type === 'progress') setSteps((s) => [...s, msg.message]);
          else if (msg.type === 'error') throw new Error(msg.message);
          else {
            await saveReport(msg.report);
            window.location.hash = `#/report/${msg.report.id}`;
            return;
          }
        }
      }
      if (buffer.trim()) {
        const msg = JSON.parse(buffer) as ScanMessage;
        if (msg.type === 'error') throw new Error(msg.message);
      }
      throw new Error('The scan ended without a result.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The scan failed.');
    } finally {
      setRunning(false);
    }
  };

  return (
    <Shell>
      <div className="grid gap-10 lg:grid-cols-[1fr_20rem]">
        <section>
          <h1 className="text-2xl font-semibold tracking-tight">Scan a website</h1>
          <p className="mt-1 max-w-xl text-ink-soft">
            BugCast opens the site in a real Chrome browser, looks around a few pages, tries the shopping flow like a customer would, and writes up every
            problem it finds.
          </p>

          {!SCANNER_AVAILABLE && (
            <div className="mt-6 max-w-xl rounded-md border border-line bg-white p-5">
              <h2 className="font-medium">The scanner runs on your machine</h2>
              <p className="mt-1 text-sm text-ink-soft">
                It drives a real Chrome browser, which a static site like this one can’t do. Run it locally in about a minute:
              </p>
              <pre className="mt-3 overflow-x-auto rounded bg-ink px-4 py-3 font-mono text-[13px] leading-relaxed text-paper">
                {`git clone ${REPO_URL}.git\ncd bugcast\nnpm install\nnpm run dev`}
              </pre>
              <p className="mt-3 text-sm text-ink-soft">
                Then open <span className="font-mono">localhost:5173/#/scan</span>. Needs Node 20+ and Google Chrome. Meanwhile, try the{' '}
                <a href="#/" className="text-primary underline underline-offset-4">
                  demo shop
                </a>{' '}
                and its Report bug button.
              </p>
            </div>
          )}

          <form onSubmit={scan} className={`mt-6 max-w-xl space-y-4 ${SCANNER_AVAILABLE ? '' : 'hidden'}`}>
            <div>
              <label htmlFor="scan-url" className="mb-1.5 block text-sm font-medium">
                Website address
              </label>
              <div className="flex gap-2">
                <input
                  id="scan-url"
                  required
                  inputMode="url"
                  autoComplete="url"
                  disabled={running}
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  placeholder="yourstore.com"
                  className="min-w-0 flex-1 rounded-md border border-line bg-white px-3 py-2.5 font-mono text-sm outline-none focus:border-primary disabled:opacity-60"
                />
                <button
                  type="submit"
                  disabled={running || !permitted || !url.trim()}
                  className="rounded-md bg-primary px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-primary-dark disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {running ? 'Scanning…' : 'Scan site'}
                </button>
              </div>
            </div>
            <label className="flex items-start gap-2 text-sm text-ink-soft">
              <input type="checkbox" checked={permitted} disabled={running} onChange={(e) => setPermitted(e.target.checked)} className="mt-0.5 accent-primary" />
              <span>
                I understand BugCast will browse this site like a shopper: it reads a few pages, searches, and adds one item to a cart. It never places orders or
                enters personal details. Scan sites you own or are allowed to test.
              </span>
            </label>
          </form>

          {(running || steps.length > 0) && (
            <section aria-live="polite" className="mt-8 max-w-xl rounded-md border border-line bg-white p-4">
              <div className="mb-3 flex items-baseline justify-between">
                <h2 className="text-sm font-medium">{running ? 'Scanning' : 'Stopped'}</h2>
                <span className="font-mono text-xs text-ink-faint">{elapsed}s · usually 2–4 min</span>
              </div>
              <ol className="space-y-1.5 font-mono text-[13px]">
                {steps.map((s, i) => {
                  const current = running && i === steps.length - 1;
                  return (
                    <li key={i} className={`flex gap-2 ${current ? 'text-ink' : 'text-ink-faint'}`}>
                      <span aria-hidden className={current ? 'animate-pulse text-primary' : 'text-ok'}>
                        {current ? '●' : '✓'}
                      </span>
                      {s}
                    </li>
                  );
                })}
                {running && steps.length === 0 && <li className="text-ink-faint">Starting Chrome…</li>}
              </ol>
            </section>
          )}

          {error && (
            <p role="alert" className="mt-4 max-w-xl rounded-md bg-signal-wash px-3 py-2 text-sm text-signal-dark">
              {error}
            </p>
          )}
        </section>

        <aside>
          <h2 className="mb-3 text-xs font-medium tracking-wide text-ink-faint uppercase">What it checks</h2>
          <dl className="space-y-3 text-sm">
            {CHECKS.map(([name, desc]) => (
              <div key={name}>
                <dt className="font-medium">{name}</dt>
                <dd className="text-ink-soft">{desc}</dd>
              </div>
            ))}
          </dl>
        </aside>
      </div>
    </Shell>
  );
}
