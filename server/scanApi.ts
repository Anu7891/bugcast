import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Plugin } from 'vite';

let running = false;

/**
 * POST /api/scan  { url }  →  NDJSON stream:
 *   {"type":"progress","message":"…"}  (repeated)
 *   {"type":"done","report":{…}}  or  {"type":"error","message":"…"}
 */
async function handleScan(req: IncomingMessage, res: ServerResponse) {
  if (req.method !== 'POST') {
    res.statusCode = 405;
    res.end();
    return;
  }

  const send = (payload: unknown) => res.write(`${JSON.stringify(payload)}\n`);
  let body = '';
  for await (const chunk of req) body += chunk;

  let url: string;
  try {
    url = new URL(String(JSON.parse(body).url)).href;
  } catch {
    res.statusCode = 400;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ type: 'error', message: 'That doesn’t look like a web address.' }));
    return;
  }

  if (running) {
    res.statusCode = 429;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ type: 'error', message: 'Another scan is running. Try again when it finishes.' }));
    return;
  }

  running = true;
  res.setHeader('Content-Type', 'application/x-ndjson');
  res.setHeader('Cache-Control', 'no-cache');
  try {
    const { scanSite } = await import('./scanner.mjs');
    const report = await scanSite(url, { onProgress: (message) => send({ type: 'progress', message }) });
    send({ type: 'done', report });
  } catch (err) {
    send({ type: 'error', message: err instanceof Error ? err.message : String(err) });
  } finally {
    running = false;
    res.end();
  }
}

/** Serves the scanner from the Vite dev and preview servers, so one command runs everything locally. */
export function scanApi(): Plugin {
  return {
    name: 'bugcast-scan-api',
    configureServer(server) {
      server.middlewares.use('/api/scan', (req, res) => void handleScan(req, res));
    },
    configurePreviewServer(server) {
      server.middlewares.use('/api/scan', (req, res) => void handleScan(req, res));
    },
  };
}
