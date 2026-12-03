// BugCast site scanner: drives the locally installed Chrome with Playwright, crawls a few pages,
// checks the mobile layout and walks a shopping flow. Read-only by design: it never submits
// forms other than search, never enters personal or payment details and never places an order.
import axe from 'axe-core';
import { randomUUID } from 'node:crypto';
import { chromium } from 'playwright-core';

const SEVERITY_RANK = { low: 0, medium: 1, high: 2, critical: 3 };
const DESKTOP = { width: 1366, height: 800 };
const NAV_TIMEOUT = 45_000;
// Analytics, ads and tracking: failures here don't affect what shoppers see.
const TRACKER = /(analytics|umami|klaviyo|applovin|tiktok|pixel|doubleclick|googletagmanager|google-analytics|facebook|hotjar|segment|clarity|track)/i;
// Production React only prints a code; these are the ones that mean "server HTML != client render".
const REACT_HYDRATION = /Minified React error #(418|419|421|422|423|425)\b/;
const SKIP_PATH = /(account|login|logout|register|signin|sign-in|password|cart|checkout|policies|privacy|terms|\.(pdf|jpe?g|png|webp|gif|svg|zip|xml)$)/i;

class SkipStep extends Error {}

/**
 * @param {string} startUrl
 * @param {{ maxPages?: number, onProgress?: (message: string) => void }} [options]
 */
export async function scanSite(startUrl, { maxPages = 4, onProgress = () => {} } = {}) {
  const start = new URL(startUrl);
  if (!/^https?:$/.test(start.protocol)) throw new Error('Only http and https addresses can be scanned.');

  const startedAt = Date.now();
  const events = [];
  const findings = new Map();
  const flow = [];
  const pagesVisited = [];
  const push = (event) => events.push({ id: randomUUID(), t: Date.now(), ...event });
  const addFinding = (f) => {
    const key = `${f.category}|${f.title}|${f.detail ?? ''}`;
    const existing = findings.get(key);
    if (existing) existing.count = (existing.count ?? 1) + (f.count ?? 1);
    else findings.set(key, { id: randomUUID(), ...f });
  };
  const ctx = { push, addFinding, origin: start.origin };

  let browser;
  try {
    browser = await chromium.launch({ channel: 'chrome', headless: true });
  } catch (err) {
    throw new Error(`Could not start Chrome. Is Google Chrome installed? (${err.message})`);
  }

  let screenshot;
  let browserVersion = '';
  try {
    browserVersion = browser.version();
    const context = await browser.newContext({ viewport: DESKTOP, locale: 'en-US' });

    // 1. Shopping flow first: it's the most important check, so it runs on a fresh connection.
    await walkFlow(context, start.href, ctx, flow, onProgress);

    // 2. Crawl the start page and a few linked pages.
    const queue = [start.href];
    const seen = new Set();
    while (queue.length && pagesVisited.length < maxPages) {
      const url = queue.shift();
      const key = normalise(url);
      if (seen.has(key)) continue;
      seen.add(key);
      onProgress(`Checking ${shortPath(url)}`);
      const result = await inspectPage(context, url, ctx, { screenshot: !screenshot });
      if (!result) continue;
      pagesVisited.push(url);
      screenshot ??= result.screenshot;
      if (pagesVisited.length === 1) queue.push(...pickLinks(result.links, start.origin, maxPages - 1));
    }

    // 3. Mobile layout.
    onProgress('Checking the layout on a phone-sized screen');
    await checkMobile(browser, start.href, ctx);
    await context.close();
  } finally {
    await browser.close();
  }

  const sortedFindings = [...findings.values()].sort(
    (a, b) => SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity] || a.category.localeCompare(b.category),
  );
  const worst = sortedFindings[0]?.severity ?? 'low';
  const failedStep = flow.find((s) => s.status === 'failed');

  return {
    id: randomUUID(),
    source: 'scan',
    title: `Site scan: ${start.host}`,
    description:
      `Visited ${pagesVisited.length} ${pagesVisited.length === 1 ? 'page' : 'pages'}, checked the phone layout and walked the shopping flow. ` +
      `${sortedFindings.length} ${sortedFindings.length === 1 ? 'problem' : 'problems'} found` +
      (failedStep ? `; the flow broke at “${failedStep.name}”.` : '.'),
    severity: worst,
    createdAt: Date.now(),
    sessionStartedAt: startedAt,
    screenshot,
    environment: {
      url: start.href,
      userAgent: `Chrome ${browserVersion} (headless, BugCast scanner)`,
      language: 'en-US',
      platform: process.platform,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      online: true,
      viewport: DESKTOP,
      screen: DESKTOP,
      devicePixelRatio: 1,
    },
    events: events.sort((a, b) => a.t - b.t),
    findings: sortedFindings,
    flow,
    pagesVisited,
  };
}

// ---------------------------------------------------------------------------
// Event collection

function bump(map, key) {
  map.set(key, (map.get(key) ?? 0) + 1);
}

/** Records console, runtime errors and network activity for one page; returns per-page tallies. */
function attachCollectors(page, push) {
  const tally = { consoleErrors: new Map(), pageErrors: new Map(), failed: new Map() };

  page.on('console', (msg) => {
    const type = msg.type();
    if (type !== 'error' && type !== 'warning') return;
    const text = msg.text().slice(0, 2000);
    push({ kind: 'console', level: type === 'warning' ? 'warn' : 'error', message: text });
    // "Failed to load resource" duplicates the network failure, which is reported on its own.
    if (type === 'error' && !text.startsWith('Failed to load resource')) bump(tally.consoleErrors, text.slice(0, 300));
  });

  page.on('pageerror', (err) => {
    const message = `${err.name}: ${err.message}`;
    push({ kind: 'error', source: 'error', message, stack: err.stack });
    bump(tally.pageErrors, message.slice(0, 300));
  });

  page.on('response', (res) => {
    const req = res.request();
    const type = req.resourceType();
    const status = res.status();
    const ok = status < 400;
    const important = type === 'document' || type === 'xhr' || type === 'fetch';
    if (!ok || important) {
      const timing = req.timing();
      push({
        kind: 'network',
        transport: type === 'document' ? 'document' : type === 'xhr' ? 'xhr' : type === 'fetch' ? 'fetch' : 'resource',
        method: req.method(),
        url: res.url(),
        status,
        ok,
        durationMs: Math.max(0, Math.round(timing.responseStart)),
      });
    }
    if (!ok) bump(tally.failed, JSON.stringify({ status, method: req.method(), url: stripQuery(res.url()) }));
  });

  page.on('requestfailed', (req) => {
    const error = req.failure()?.errorText ?? 'Request failed';
    // Aborts happen on every navigation and when ad blockers act; they aren't site bugs.
    if (/ERR_ABORTED|ERR_BLOCKED_BY_CLIENT|ERR_BLOCKED_BY_ORB/.test(error)) return;
    push({ kind: 'network', transport: 'resource', method: req.method(), url: req.url(), status: null, ok: false, durationMs: 0, error });
    // A page that can't be reached at all is handled by the navigation retry, not counted as a site bug.
    if (req.resourceType() === 'document' && TRANSIENT.test(error)) return;
    bump(tally.failed, JSON.stringify({ status: error, method: req.method(), url: stripQuery(req.url()) }));
  });

  return tally;
}

function reportTally(tally, pageUrl, { addFinding, origin }) {
  for (const [message, count] of tally.pageErrors) {
    const hydration = REACT_HYDRATION.exec(message);
    if (hydration) {
      addFinding({
        severity: 'high',
        category: 'javascript',
        title: 'React hydration mismatch',
        detail: `React error #${hydration[1]}: the HTML sent by the server doesn't match what React renders in the browser, so React throws it away and re-renders. Common causes: dates/times, Math.random(), reading window or localStorage during render, invalid HTML nesting.`,
        pageUrl,
        count,
      });
    } else {
      addFinding({ severity: 'high', category: 'javascript', title: 'Uncaught JavaScript error', detail: message, pageUrl, count });
    }
  }
  for (const [message, count] of tally.consoleErrors) {
    addFinding({ severity: TRACKER.test(message) ? 'low' : 'medium', category: 'javascript', title: 'Error logged to the console', detail: message, pageUrl, count });
  }
  for (const [key, count] of tally.failed) {
    const { status, method, url } = JSON.parse(key);
    const firstParty = sameSite(url, origin);
    const serverError = typeof status === 'number' ? status >= 500 : true;
    const tracker = TRACKER.test(url);
    const severity = tracker ? 'low' : firstParty ? (serverError ? 'high' : 'medium') : serverError ? 'medium' : 'low';
    addFinding({
      severity,
      category: 'network',
      title: `${tracker ? 'Analytics/tracking request' : firstParty ? 'Request' : 'Third-party request'} failed (${status})`,
      detail: `${method} ${url}`,
      pageUrl,
      count,
    });
  }
}

/** The scanner couldn't reach the site at all (DNS, dropped connection). Not evidence of a site bug. */
class Unreachable extends Error {}

const TRANSIENT = /ERR_NAME_NOT_RESOLVED|ERR_CONNECTION|ERR_NETWORK_CHANGED|ERR_INTERNET_DISCONNECTED|ERR_TIMED_OUT|ERR_ADDRESS_UNREACHABLE/;

/**
 * Navigates with up to 3 attempts. Connection-level failures that persist become `Unreachable`;
 * a site that answers but is too slow still surfaces as a normal (reportable) timeout error.
 */
async function gotoWithRetry(page, url) {
  const waits = [3000, 8000];
  for (let attempt = 0; ; attempt++) {
    try {
      return await page.goto(url, { waitUntil: 'domcontentloaded', timeout: NAV_TIMEOUT });
    } catch (err) {
      const transient = TRANSIENT.test(err.message);
      const retryable = transient || /Timeout/.test(err.message);
      if (!retryable || attempt >= waits.length) {
        const reason = firstLine(err.message).replace(/^page\.goto: /, '');
        if (transient) throw new Unreachable(`Couldn’t reach ${shortPath(url)} after ${attempt + 1} tries (${reason}). This is a network problem between the scanner and the site, not necessarily a site bug.`);
        if (retryable) throw new Error(`${shortPath(url)} didn’t load within ${NAV_TIMEOUT / 1000} s, ${attempt + 1} times in a row.`);
        throw err;
      }
      await page.waitForTimeout(waits[attempt]);
    }
  }
}

// ---------------------------------------------------------------------------
// Page checks

async function inspectPage(context, url, ctx, { screenshot: wantScreenshot }) {
  const { push, addFinding } = ctx;
  const page = await context.newPage();
  const tally = attachCollectors(page, push);
  try {
    const t0 = Date.now();
    let res;
    try {
      res = await gotoWithRetry(page, url);
    } catch (err) {
      if (!(err instanceof Unreachable)) {
        addFinding({ severity: 'high', category: 'network', title: 'Page failed to load', detail: firstLine(err.message), pageUrl: url });
      }
      return null;
    }
    push({ kind: 'navigation', url: page.url() });
    if (res && res.status() >= 400) {
      addFinding({ severity: 'high', category: 'network', title: `Page responds with ${res.status()}`, pageUrl: url });
    }

    const loaded = await page.waitForLoadState('load', { timeout: 20_000 }).then(() => true, () => false);
    const loadMs = Date.now() - t0;
    if (!loaded) {
      addFinding({ severity: 'medium', category: 'performance', title: 'Page never finished loading', detail: 'Still loading after 20 s', pageUrl: url });
    } else if (loadMs > 6000) {
      addFinding({ severity: 'medium', category: 'performance', title: 'Slow page load', detail: `Took ${(loadMs / 1000).toFixed(1)} s to finish loading`, pageUrl: url });
    }

    await autoScroll(page);
    await page.waitForTimeout(1500);

    const overlay = await findBlockingOverlay(page);
    if (overlay) {
      addFinding({
        severity: 'medium',
        category: 'ux',
        title: `Popup covers ${Math.round(overlay.cover * 100)}% of the screen`,
        detail: `${overlay.desc}${overlay.text ? ` — “${overlay.text}”` : ''}`,
        pageUrl: url,
      });
    }

    const shot = wantScreenshot ? await snap(page, 70) : undefined;

    const info = await page.evaluate(() => {
      const images = [...document.images];
      const broken = images.filter((i) => i.complete && i.naturalWidth === 0 && (i.currentSrc || i.src)).map((i) => i.currentSrc || i.src);
      const nav = performance.getEntriesByType('navigation')[0];
      const bytes = performance.getEntriesByType('resource').reduce((n, r) => n + (r.transferSize || 0), nav?.transferSize || 0);
      return {
        broken: [...new Set(broken)],
        title: document.title.trim(),
        description: document.querySelector('meta[name="description"]')?.getAttribute('content')?.trim() ?? '',
        h1: document.querySelectorAll('h1').length,
        links: [...document.querySelectorAll('a[href]')].map((a) => a.href),
        bytes,
      };
    });

    if (info.broken.length) {
      addFinding({
        severity: 'medium',
        category: 'images',
        title: 'Images that fail to load',
        detail: info.broken.slice(0, 3).join('\n') + (info.broken.length > 3 ? `\n…and ${info.broken.length - 3} more` : ''),
        pageUrl: url,
        count: info.broken.length,
      });
    }
    if (!info.title) addFinding({ severity: 'low', category: 'seo', title: 'Page has no <title>', pageUrl: url });
    if (!info.description) addFinding({ severity: 'low', category: 'seo', title: 'Missing meta description', pageUrl: url });
    if (info.h1 === 0) addFinding({ severity: 'low', category: 'seo', title: 'No H1 heading on the page', pageUrl: url });
    if (info.bytes > 8 * 1024 * 1024) {
      addFinding({ severity: 'medium', category: 'performance', title: 'Very heavy page', detail: `${(info.bytes / 1024 / 1024).toFixed(1)} MB transferred`, pageUrl: url });
    }

    await runAxe(page, url, addFinding);
    reportTally(tally, url, ctx);
    return { screenshot: shot, links: info.links };
  } finally {
    await page.close();
  }
}

async function runAxe(page, url, addFinding) {
  try {
    await page.evaluate(axe.source);
    const violations = await page.evaluate(async () => {
      const result = await window.axe.run(document, { resultTypes: ['violations'] });
      return result.violations
        .filter((v) => v.impact === 'serious' || v.impact === 'critical')
        .map((v) => ({ impact: v.impact, help: v.help, nodes: v.nodes.length, sample: v.nodes.slice(0, 2).map((n) => n.target.join(' ')) }));
    });
    for (const v of violations) {
      addFinding({
        severity: v.impact === 'critical' ? 'high' : 'medium',
        category: 'accessibility',
        title: v.help,
        detail: `${v.nodes} ${v.nodes === 1 ? 'element' : 'elements'}, e.g. ${v.sample.join(', ')}`,
        pageUrl: url,
        count: v.nodes,
      });
    }
  } catch {
    // A strict page can refuse the audit script; the other checks still stand.
  }
}

async function checkMobile(browser, url, ctx) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 2,
    userAgent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
  });
  const page = await context.newPage();
  try {
    await gotoWithRetry(page, url);
    await page.waitForLoadState('load', { timeout: 20_000 }).catch(() => {});
    await page.waitForTimeout(2000);

    const overflow = await page.evaluate(() => {
      const doc = document.documentElement;
      const clipped = ['hidden', 'clip'].includes(getComputedStyle(doc).overflowX) || ['hidden', 'clip'].includes(getComputedStyle(document.body).overflowX);
      const vw = doc.clientWidth;
      if (clipped || doc.scrollWidth <= vw + 2) return null;
      const offenders = [];
      for (const el of document.querySelectorAll('body *')) {
        const r = el.getBoundingClientRect();
        if (r.width > 0 && r.right > vw + 2 && getComputedStyle(el).position !== 'fixed') {
          const cls = typeof el.className === 'string' ? el.className.trim().split(/\s+/).slice(0, 2).join('.') : '';
          offenders.push(el.tagName.toLowerCase() + (el.id ? `#${el.id}` : cls ? `.${cls}` : ''));
          if (offenders.length >= 3) break;
        }
      }
      return { vw, sw: doc.scrollWidth, offenders };
    });
    if (overflow) {
      ctx.addFinding({
        severity: 'medium',
        category: 'layout',
        title: 'Page scrolls sideways on phones',
        detail: `Content is ${overflow.sw}px wide on a ${overflow.vw}px screen. Widest elements: ${overflow.offenders.join(', ') || 'unknown'}`,
        pageUrl: url,
      });
    }

    const overlay = await findBlockingOverlay(page);
    if (overlay) {
      ctx.addFinding({
        severity: overlay.cover > 0.6 ? 'high' : 'medium',
        category: 'ux',
        title: `On phones, a popup covers ${Math.round(overlay.cover * 100)}% of the screen`,
        detail: `${overlay.desc}${overlay.text ? ` — “${overlay.text}”` : ''}`,
        pageUrl: url,
      });
    }
  } catch (err) {
    if (err instanceof Unreachable) return;
    ctx.addFinding({ severity: 'medium', category: 'layout', title: 'Could not load the page on a phone-sized screen', detail: firstLine(err.message), pageUrl: url });
  } finally {
    await context.close();
  }
}

/** The largest visible fixed-position element with content that covers > 30% of the viewport. */
function findBlockingOverlay(page) {
  return page.evaluate(() => {
    const vw = innerWidth;
    const vh = innerHeight;
    let best = null;
    for (const el of document.querySelectorAll('body *')) {
      const s = getComputedStyle(el);
      if (s.position !== 'fixed' || s.display === 'none' || s.visibility === 'hidden' || Number(s.opacity) === 0 || s.pointerEvents === 'none') continue;
      const r = el.getBoundingClientRect();
      const w = Math.max(0, Math.min(r.right, vw) - Math.max(r.left, 0));
      const h = Math.max(0, Math.min(r.bottom, vh) - Math.max(r.top, 0));
      const cover = (w * h) / (vw * vh);
      const text = (el.innerText || '').trim().replace(/\s+/g, ' ');
      if (cover > 0.3 && text && (!best || cover > best.cover)) {
        const cls = typeof el.className === 'string' ? el.className.trim().split(/\s+/).slice(0, 2).join('.') : '';
        best = { cover, desc: el.tagName.toLowerCase() + (el.id ? `#${el.id}` : cls ? `.${cls}` : ''), text: text.slice(0, 70) };
      }
    }
    return best;
  });
}

// ---------------------------------------------------------------------------
// Shopping flow ("agent"): finds its way like a shopper would, using visual cues
// (cards with an image and a price, buttons labelled "Add to cart") rather than one platform's URLs.

/**
 * The agent couldn't find what it needed (search results, a product, a button). That may be a real
 * problem or an unusual page design, so it's reported as inconclusive, not as a confirmed site bug.
 */
class NotFound extends Error {}

const ADD_TO_CART = [
  'button[name="add"]',
  'form[action*="/cart/add"] [type="submit"]',
  'button:has-text("Add to cart")',
  'button:has-text("Add to bag")',
  'button:has-text("Add to basket")',
  '[role="button"]:has-text("Add to cart")',
];

async function walkFlow(context, startUrl, ctx, flow, onProgress) {
  const page = await context.newPage();
  const tally = attachCollectors(page, ctx.push);
  let stopped = false;

  const step = async (name, fn, { optional = false } = {}) => {
    if (stopped) {
      flow.push({ name, status: 'skipped', detail: 'Not tried because an earlier step didn’t complete.', durationMs: 0 });
      return;
    }
    onProgress(`Flow: ${name}`);
    const t0 = Date.now();
    const done = async (status, detail) =>
      flow.push({ name, status, detail, url: page.url(), durationMs: Date.now() - t0, screenshot: status === 'skipped' ? undefined : await snap(page, 55) });
    try {
      await done('passed', await fn());
    } catch (err) {
      const detail = firstLine(err.message);
      if (err instanceof SkipStep) return done('skipped', detail);
      if (err instanceof Unreachable) {
        stopped = true; // can't judge a site we can't reach
        return done('skipped', detail);
      }
      if (!optional) stopped = true;
      // The agent's own element waits timing out (e.g. "locator.click: Timeout") say more about the
      // agent than about the site, so they count as inconclusive too.
      const agentTimeout = err?.name === 'TimeoutError' && /^locator\./.test(err.message);
      if (err instanceof NotFound || agentTimeout) {
        await done('inconclusive', detail);
        ctx.addFinding({
          severity: 'low',
          category: 'ux',
          title: `Automated shopper got stuck at “${name}”`,
          detail: `${detail} Check this by hand: it’s either missing for real users too, or the page uses a design the agent doesn’t recognise.`,
          pageUrl: page.url(),
        });
        return;
      }
      await done('failed', detail);
      ctx.addFinding({ severity: 'high', category: 'ux', title: `Shopping flow breaks at “${name}”`, detail, pageUrl: page.url() });
    }
  };

  try {
    await step('Open the home page', async () => {
      const res = await gotoWithRetry(page, startUrl);
      ctx.push({ kind: 'navigation', url: page.url() });
      if (res && res.status() >= 400) throw new Error(`Home page responded with ${res.status()}.`);
      await settle(page);
      await dismissPopups(page);
      return `Loaded “${(await page.title()).slice(0, 60)}”.`;
    });

    const homeProducts = stopped ? [] : await findProductLinks(page);

    await step(
      'Search for a product',
      async () => {
        const box = await firstVisible(page, [
          'input[type="search"]',
          'input[name="q"]',
          'input[name="s"]',
          'input[name="search"]',
          'input[placeholder*="search" i]',
          'input[aria-label*="search" i]',
        ]);
        if (!box) throw new SkipStep('No search box on the home page.');
        const term = await pickSearchTerm(page);
        await box.click({ timeout: 8000 });
        await page.waitForTimeout(800);
        // Many sites swap the header box for a search overlay with its own input, so type into
        // whatever has focus after the click rather than into the element we clicked.
        const focusedIsInput = await page.evaluate(() => {
          const el = document.activeElement;
          return el instanceof HTMLInputElement && !['checkbox', 'radio', 'submit', 'button'].includes(el.type);
        });
        if (!focusedIsInput) await box.focus({ timeout: 5000 });
        await page.keyboard.type(term, { delay: 40 });
        ctx.push({ kind: 'input', selector: 'search box', valueLength: term.length, value: term });
        await Promise.all([page.waitForLoadState('domcontentloaded', { timeout: 15_000 }).catch(() => {}), page.keyboard.press('Enter')]);
        await settle(page);
        ctx.push({ kind: 'navigation', url: page.url() });
        const results = (await findProductLinks(page)).length;
        if (results === 0) throw new NotFound(`Searched for “${term}”, a word from a product on the home page, and no products appeared.`);
        return `Searching “${term}” showed ${results} ${results === 1 ? 'product' : 'products'}.`;
      },
      { optional: true },
    );

    let addedName = '';
    await step('Open a product page', async () => {
      // Prefer products from the search results, then from the home page.
      const candidates = [...new Set([...(await findProductLinks(page)), ...homeProducts])].slice(0, 4);
      if (candidates.length === 0) throw new NotFound('Couldn’t find any product cards (a link with an image and a price).');
      let fallback = null;
      for (const url of candidates) {
        const res = await gotoWithRetry(page, url);
        ctx.push({ kind: 'navigation', url: page.url() });
        if (res && res.status() >= 400) throw new Error(`Product page ${shortPath(url)} responded with ${res.status()}.`);
        await settle(page);
        await dismissPopups(page);
        const heading = (await page.locator('h1').first().innerText({ timeout: 5000 }).catch(() => '')).trim();
        if (await firstVisible(page, ADD_TO_CART)) {
          addedName = heading;
          return `Opened “${(heading || shortPath(url)).slice(0, 70)}”.`;
        }
        fallback ??= { url, heading };
      }
      throw new NotFound(`Opened ${candidates.length} product-looking pages; none showed an “Add to cart” button (last: ${shortPath(fallback?.url ?? '')}).`);
    });

    await step('Add to cart', async () => {
      const button = await firstVisible(page, ADD_TO_CART);
      if (!button) throw new NotFound('The “Add to cart” button disappeared.');
      if (await button.isDisabled()) throw new NotFound('The “Add to cart” button is disabled (sold out, or an option such as size must be chosen first).');
      const cartCall = page
        .waitForResponse((r) => /cart|basket|bag/i.test(new URL(r.url()).pathname) && r.request().method() !== 'GET', { timeout: 10_000 })
        .catch(() => null);
      try {
        await button.click({ timeout: 8000 });
      } catch (err) {
        if (/intercepts pointer events/.test(err.message)) throw new Error('Something on top of the page (likely a popup) blocks clicks on “Add to cart”.');
        throw err;
      }
      ctx.push({ kind: 'click', selector: 'add to cart button', text: (await button.innerText().catch(() => 'Add to cart')).trim().slice(0, 40) });
      const res = await cartCall;
      await page.waitForTimeout(2000);
      if (res && res.status() >= 400) throw new Error(`The add-to-cart request failed with ${res.status()} (${shortPath(res.url())}).`);
      return res ? `Add-to-cart request ${shortPath(res.url())} answered ${res.status()}.` : 'Clicked “Add to cart”. No cart request was seen; checking the cart next.';
    });

    await step('View the cart', async () => {
      // Many stores open a cart drawer instead of a /cart page, so try the cart icon first.
      const icon = await firstVisible(page, ['a[href$="/cart"]', 'a[href*="/cart"]', '[aria-label*="cart" i]', 'button:has-text("Cart")']);
      if (icon) {
        await icon.click({ timeout: 8000 }).catch(() => {});
        await settle(page);
        ctx.push({ kind: 'click', selector: 'cart icon', text: 'Cart' });
      } else {
        const res = await gotoWithRetry(page, new URL('/cart', startUrl).href);
        ctx.push({ kind: 'navigation', url: page.url() });
        if (res && res.status() >= 400) throw new NotFound(`No cart icon found, and /cart responded with ${res.status()}.`);
        await settle(page);
      }
      const text = (await page.locator('body').innerText()).toLowerCase();
      const name = addedName.toLowerCase().slice(0, 25);
      if (name && text.includes(name)) return `“${addedName.slice(0, 60)}” is in the cart.`;
      if (/your (cart|bag|basket) is empty|(cart|bag|basket) is empty|no items in (your|the) (cart|bag)/.test(text)) {
        throw new Error('The cart is empty right after adding a product.');
      }
      return 'Cart opened; couldn’t confirm the product name in it.';
    });

    await step('Reach the checkout button', async () => {
      const checkout = await firstVisible(page, [
        'button[name="checkout"]',
        'a[href*="/checkout"]',
        'button:has-text("Checkout")',
        'button:has-text("Check out")',
        'a:has-text("Checkout")',
        'a:has-text("Check out")',
      ]);
      if (!checkout) throw new NotFound('No checkout button visible in the cart.');
      if (await checkout.isDisabled()) throw new Error('The checkout button is disabled with an item in the cart.');
      return 'Checkout button is present and enabled. Stopped here on purpose: BugCast never enters payment details or places orders.';
    });
  } finally {
    reportTally(tally, 'Shopping flow', ctx);
    await page.close();
  }
}

async function firstVisible(page, selectors) {
  for (const selector of selectors) {
    const all = page.locator(selector);
    const n = Math.min(await all.count(), 5);
    for (let i = 0; i < n; i++) {
      const el = all.nth(i);
      if (await el.isVisible().catch(() => false)) return el;
    }
  }
  return null;
}

/** Press Escape and click obvious close buttons so popups don't block the flow. */
async function dismissPopups(page) {
  await page.keyboard.press('Escape').catch(() => {});
  const close = await firstVisible(page, ['[aria-label="Close dialog"]', '[aria-label="Close"]', '[aria-label="close"]', 'button[class*="close" i]']);
  if (close) await close.click({ timeout: 2000 }).catch(() => {});
}

async function settle(page) {
  await page.waitForLoadState('load', { timeout: 15_000 }).catch(() => {});
  await page.waitForTimeout(1500);
}

/**
 * Visible same-site links that sit in a "product card": a small container holding an image and
 * one to three prices. Works for /products/… URLs (Shopify) and for custom slugs alike.
 */
function findProductLinks(page) {
  return page.evaluate(() => {
    const PRICE = /[$€£₹]\s?\d|\d[\d.,]*\s?(?:USD|EUR|GBP|INR)\b/g;
    const NOT_PRODUCT = /^\/(cart|checkout|account|login|search|collections?|category|categories|brands?|pages?|blogs?|p)(\/|$)/i;
    const seen = new Set();
    const out = [];
    for (const a of document.querySelectorAll('a[href]')) {
      let url;
      try {
        url = new URL(a.href);
      } catch {
        continue;
      }
      if (url.origin !== location.origin || url.pathname === '/' || seen.has(url.pathname)) continue;
      const r = a.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      let card = /\/products?\//i.test(url.pathname);
      if (!card && NOT_PRODUCT.test(url.pathname)) continue;
      for (let el = a, i = 0; i < 5 && el && !card; i++, el = el.parentElement) {
        const prices = (el.innerText || '').match(PRICE) ?? [];
        if (prices.length > 3) break; // reached a grid or carousel, not a single card
        if (prices.length >= 1 && el.querySelector('img')) card = true;
      }
      if (card) {
        seen.add(url.pathname);
        out.push(url.href);
      }
    }
    return out;
  });
}

/** Search for a word taken from a real product name on the page, so results are likely. */
async function pickSearchTerm(page) {
  const urls = await findProductLinks(page);
  const word = await page.evaluate((hrefs) => {
    const STOP = new Set(['with', 'pack', 'free', 'from', 'your', 'this', 'that', 'join', 'plus', 'save', 'back', 'reviews']);
    for (const href of hrefs) {
      const a = [...document.querySelectorAll('a[href]')].find((x) => x.href === href && (x.innerText || '').trim());
      const w = (a?.innerText || '').split(/\s+/).find((x) => /^[A-Za-z]{4,}$/.test(x) && !STOP.has(x.toLowerCase()));
      if (w) return w;
    }
    return null;
  }, urls.slice(0, 8));
  return word ?? 'gift';
}

async function autoScroll(page) {
  await page
    .evaluate(async () => {
      for (let i = 0; i < 20; i++) {
        window.scrollBy(0, innerHeight * 0.8);
        await new Promise((r) => setTimeout(r, 250));
        if (innerHeight + scrollY >= document.body.scrollHeight - 5) break;
      }
      window.scrollTo(0, 0);
    })
    .catch(() => {});
}

/** Best-effort screenshot: busy pages (endless animations, heavy scripts) can stall it. */
async function snap(page, quality) {
  try {
    const buf = await page.screenshot({ type: 'jpeg', quality, timeout: 15_000, animations: 'disabled' });
    return `data:image/jpeg;base64,${buf.toString('base64')}`;
  } catch {
    return undefined;
  }
}

/** Prefers a category page and a product page, then any other same-site pages. */
function pickLinks(links, origin, limit) {
  const byPath = new Map();
  for (const href of links) {
    try {
      const u = new URL(href);
      if (u.origin !== origin || u.pathname === '/' || SKIP_PATH.test(u.pathname)) continue;
      if (!byPath.has(u.pathname)) byPath.set(u.pathname, u.origin + u.pathname);
    } catch {
      // ignore malformed hrefs
    }
  }
  const all = [...byPath.values()];
  const picked = [];
  const take = (re) => {
    const hit = all.find((u) => re.test(u) && !picked.includes(u));
    if (hit) picked.push(hit);
  };
  take(/\/(collections?|category|categories|shop)\//i);
  take(/\/products?\//i);
  for (const u of all) if (picked.length < limit && !picked.includes(u)) picked.push(u);
  return picked.slice(0, limit);
}

function normalise(url) {
  const u = new URL(url);
  return u.origin + u.pathname.replace(/\/$/, '');
}

function shortPath(url) {
  try {
    const u = new URL(url);
    return u.pathname + (u.search.length > 30 ? `${u.search.slice(0, 30)}…` : u.search);
  } catch {
    return url;
  }
}

function stripQuery(url) {
  try {
    const u = new URL(url);
    return u.origin + u.pathname;
  } catch {
    return url;
  }
}

function sameSite(url, origin) {
  try {
    const host = new URL(url).hostname;
    const root = new URL(origin).hostname.replace(/^www\./, '');
    return host === root || host.endsWith(`.${root}`);
  } catch {
    return false;
  }
}

function firstLine(message) {
  return String(message).split('\n')[0].slice(0, 300);
}
