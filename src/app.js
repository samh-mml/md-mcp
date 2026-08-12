import http from 'node:http';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createStore } from './store.js';
import { render } from './render.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');

const ASSETS = {
  '/assets/mermaid.js': ['node_modules/mermaid/dist/mermaid.min.js', 'text/javascript'],
  '/assets/hljs-light.css': ['node_modules/highlight.js/styles/github.min.css', 'text/css'],
  '/assets/hljs-dark.css': ['node_modules/highlight.js/styles/github-dark.min.css', 'text/css'],
};

export function createApp() {
  const store = createStore();
  const sseClients = new Set();

  function broadcast(event) {
    const frame = `data: ${JSON.stringify(event)}\n\n`;
    for (const client of sseClients) client.write(frame);
  }

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');

    if (req.method === 'POST' && url.pathname === '/publish') {
      let body = '';
      req.setEncoding('utf8');
      for await (const chunk of req) body += chunk;
      let payload;
      try {
        payload = JSON.parse(body);
      } catch {
        res.writeHead(400).end('invalid JSON body');
        return;
      }
      if (typeof payload.markdown !== 'string' || !payload.sessionId) {
        res.writeHead(400).end('markdown and sessionId are required');
        return;
      }
      const html = render(payload.markdown);
      const r = store.publish({ ...payload, html });
      broadcast({
        type: r.updated ? 'page-updated' : 'page-added',
        sessionId: r.session.id,
        sessionLabel: r.session.label,
        sessionCreated: r.sessionCreated,
        pageIndex: r.pageIndex,
        page: r.page,
      });
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ ok: true, pageIndex: r.pageIndex }));
      return;
    }

    if (url.pathname === '/api/state') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify(store.getState()));
      return;
    }

    if (url.pathname === '/health') {
      res.writeHead(200, { 'content-type': 'text/plain' });
      res.end('md-mcp');
      return;
    }

    if (url.pathname === '/events') {
      res.writeHead(200, {
        'content-type': 'text/event-stream',
        'cache-control': 'no-cache',
        connection: 'keep-alive',
      });
      res.write(': connected\n\n');
      sseClients.add(res);
      req.on('close', () => sseClients.delete(res));
      return;
    }

    if (url.pathname === '/') {
      // read per request so viewer.html edits show on refresh
      res.writeHead(200, { 'content-type': 'text/html' });
      res.end(readFileSync(path.join(__dirname, 'viewer.html')));
      return;
    }

    if (ASSETS[url.pathname]) {
      const [file, type] = ASSETS[url.pathname];
      res.writeHead(200, { 'content-type': type, 'cache-control': 'max-age=3600' });
      res.end(readFileSync(path.join(ROOT, file)));
      return;
    }

    res.writeHead(404).end('not found');
  });

  return { server, store, broadcast };
}
