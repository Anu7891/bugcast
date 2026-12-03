import type { ReactNode } from 'react';

/** Chrome for BugCast's own pages (report list and report view). */
export function Shell({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen bg-paper">
      <header className="border-b border-line">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-5 py-4">
          <a href="#/reports" className="flex items-center gap-2 text-[15px] font-semibold tracking-tight">
            <span className="grid size-6 place-items-center rounded bg-primary font-mono text-xs font-semibold text-white">bc</span>
            BugCast
          </a>
          <nav className="flex gap-5 text-sm text-ink-soft">
            <a href="#/scan" className="hover:text-ink">Scan a site</a>
            <a href="#/reports" className="hover:text-ink">Reports</a>
            <a href="#/" className="hover:text-ink">Demo shop</a>
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-5 py-8">{children}</main>
    </div>
  );
}
