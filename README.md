# BugCast

Bug reports that explain themselves. BugCast has two halves:

1. **A drop-in reporter.** A small SDK records what happened in the page (console output, network requests, clicks, form changes, uncaught errors) and a “Report bug” button turns that into a report with a screenshot, a step-by-step timeline and the browser’s details. The person reporting writes one sentence; the developer gets everything else.
2. **A site scanner.** Paste any URL and an automated shopper opens it in real Chrome, walks the shopping flow (search → product → add to cart → cart → checkout button), crawls a few pages, and writes up what’s broken: crashes, React hydration mismatches, failed requests, popups that cover the screen on phones, accessibility problems, slow pages.

**Live demo: [anu7891.github.io/bugcast](https://anu7891.github.io/bugcast/)**. The reporter and a demo shop with planted bugs run there. The scanner needs Node and Chrome, so it runs locally (see below).

## Try the reporter

Open the demo shop and break it. Apply a coupon, add the String of Pearls (it has no price), or check out. Then press **Report bug** (or <kbd>Alt</kbd>+<kbd>B</kbd>), write a sentence and send it. The report page shows the steps you took, console, network, environment and the screenshot.

## Run everything locally

Requires Node 20+ and Google Chrome.

```bash
npm install
npm run dev
```

- Demo shop: `http://localhost:5173/`
- Scanner: `http://localhost:5173/#/scan`
- Saved reports: `http://localhost:5173/#/reports`

The scanner uses the Chrome already installed on your machine (through `playwright-core`), so there’s no browser download.

## How it works

**Reporter SDK** (`src/sdk`)

- Wraps `console.*`, `fetch` and `XMLHttpRequest`, and listens for clicks, `change`, navigation, `error` and `unhandledrejection`. Each recorder returns a teardown function.
- Privacy first: free-text input values are never stored, only their length. Request and response bodies aren’t stored either.
- Events go into a bounded buffer. Subscribers are notified on a microtask, because events can arrive while React is rendering (React logs warnings via `console.error`). The widget reads the buffer through `useSyncExternalStore`.
- Screenshots use `html-to-image`. Its own font and image fetches run inside an `untracked()` window so they don’t pollute the network log.
- Reports are stored in IndexedDB.

**Scanner** (`server/scanner.mjs`)

- Playwright drives headless Chrome. It runs the shopping flow first, then crawls up to 4 same-site pages, then loads the start page at phone size.
- Product detection is visual, not URL-based: a link counts as a product if it sits in a small container holding an image and one to three prices. That way it works on Shopify-style `/products/…` URLs and custom slugs alike.
- It separates “the site is broken” from “the agent got stuck”. An HTTP error, an empty cart after adding, or a popup blocking clicks is reported as a **failure**. A step where the agent couldn’t find an element is **inconclusive** and gets a low-severity note to check by hand. DNS or connection drops are retried and never blamed on the site.
- React’s minified production errors #418/#423/#425 are recognised and explained as hydration mismatches.
- Accessibility checks come from [axe-core](https://github.com/dequelabs/axe-core) (serious and critical issues only). Analytics and tracking failures are rated low.
- It’s read-only by design. It never enters personal or payment details and never places an order. Only scan sites you own or are allowed to test.
- The UI talks to it over a streaming NDJSON endpoint (`POST /api/scan`), served by a small Vite plugin, so progress shows live.

## Tech

React 19, TypeScript (strict), Vite 6, Tailwind CSS 4, IndexedDB, Playwright (`playwright-core`), axe-core. No UI kit: the design (warm paper and ink palette, one signal colour, IBM Plex) is hand-built.

## Project layout

```
src/sdk/        capture SDK: recorders, storage, screenshot
src/widget/     floating Report bug button and dialog
src/report/     report list and report page (findings, flow, timeline, console, network)
src/scan/       scanner UI
src/demo/       Fernwood demo shop with planted bugs
server/         site scanner and its Vite API plugin
```

## Known limits

- Reports are stored in the browser that created them, so a report link only opens there.
- The scanner’s flow heuristics target online shops. Other kinds of sites still get the crawl, phone, accessibility and error checks.
