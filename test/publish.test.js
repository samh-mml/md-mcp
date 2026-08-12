import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';

async function start(t) {
  const { server } = createApp();
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => server.close());
  return `http://127.0.0.1:${server.address().port}`;
}

const SAMPLE = [
  '# Hi',
  '',
  '| a | b |',
  '|---|---|',
  '| 1 | 2 |',
  '',
  '```js',
  'const x = 1;',
  '```',
  '',
  '```mermaid',
  'graph TD; A-->B;',
  '```',
].join('\n');

test('publish renders markdown and shows up in state', async (t) => {
  const base = await start(t);
  const res = await fetch(`${base}/publish`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ sessionId: 's1', cwd: '/home/u/proj', pid: 1, markdown: SAMPLE }),
  });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.ok, true);
  assert.equal(body.pageIndex, 0);

  const { sessions } = await (await fetch(`${base}/api/state`)).json();
  assert.equal(sessions.length, 1);
  const page = sessions[0].pages[0];
  assert.equal(page.title, 'Hi');
  assert.match(page.html, /<table>/);
  assert.match(page.html, /class="hljs language-js"/);
  assert.match(page.html, /<pre class="mermaid">/);
  assert.doesNotMatch(page.html, /language-mermaid/);
});

test('publish rejects bodies without markdown or sessionId', async (t) => {
  const base = await start(t);
  const res = await fetch(`${base}/publish`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ sessionId: 's1' }),
  });
  assert.equal(res.status, 400);
});

test('health endpoint identifies the daemon', async (t) => {
  const base = await start(t);
  const res = await fetch(`${base}/health`);
  assert.equal(await res.text(), 'md-mcp');
});
