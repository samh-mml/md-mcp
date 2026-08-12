import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../src/store.js';

const base = { sessionId: 's1', cwd: '/home/u/portal-core', pid: 42 };

test('appends a new page per publish when no key is given', () => {
  const store = createStore();
  store.publish({ ...base, markdown: 'one', html: '<p>one</p>' });
  store.publish({ ...base, markdown: 'two', html: '<p>two</p>' });
  const [session] = store.getState().sessions;
  assert.equal(session.pages.length, 2);
  assert.equal(session.pages[0].markdown, 'one');
  assert.equal(session.pages[1].markdown, 'two');
});

test('replaces a page in place when key matches, preserving position', () => {
  const store = createStore();
  store.publish({ ...base, markdown: 'a', html: '<p>a</p>', key: 'status' });
  store.publish({ ...base, markdown: 'b', html: '<p>b</p>' });
  const r = store.publish({ ...base, markdown: 'a2', html: '<p>a2</p>', key: 'status' });
  const [session] = store.getState().sessions;
  assert.equal(session.pages.length, 2);
  assert.equal(session.pages[0].markdown, 'a2');
  assert.equal(r.updated, true);
  assert.equal(r.pageIndex, 0);
});

test('groups pages by session and labels sessions from cwd basename', () => {
  const store = createStore();
  store.publish({ ...base, markdown: 'x', html: '<p>x</p>' });
  const r2 = store.publish({ sessionId: 's2', cwd: '/home/u/md-mcp', pid: 43, markdown: 'y', html: '<p>y</p>' });
  const { sessions } = store.getState();
  assert.equal(sessions.length, 2);
  assert.equal(sessions[0].pages.length, 1);
  assert.equal(sessions[1].pages.length, 1);
  assert.match(sessions[1].label, /^md-mcp - \d{2}:\d{2}$/);
  assert.equal(r2.sessionCreated, true);
});

test('derives title from first # heading, else falls back to Page N', () => {
  const store = createStore();
  const r1 = store.publish({ ...base, markdown: '# Audit results\n\nbody', html: '' });
  const r2 = store.publish({ ...base, markdown: 'no heading here', html: '' });
  const r3 = store.publish({ ...base, markdown: 'still none', html: '', title: 'Custom' });
  assert.equal(r1.page.title, 'Audit results');
  assert.equal(r2.page.title, 'Page 2');
  assert.equal(r3.page.title, 'Custom');
});
