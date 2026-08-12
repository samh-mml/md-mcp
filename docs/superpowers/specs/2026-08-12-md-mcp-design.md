# md-mcp design

Date: 2026-08-12
Status: approved

## Purpose

A slim local viewer for Claude Code output. Claude publishes markdown through an
MCP tool; the user reads, screenshots, or prints it to PDF from a browser tab.
Multiple Claude Code sessions feed one shared viewer, grouped by session, held
entirely in memory.

## Architecture

Two processes, three source files, no framework.

```
Claude Code session A ── stdio ── shim.js ─┐
                                           ├─ HTTP ──> daemon.js (127.0.0.1:4141)
Claude Code session B ── stdio ── shim.js ─┘               │
                                                           ├── GET /        viewer UI
                                                           ├── GET /events  SSE
                                                           └── browser tab
```

### shim.js - stdio MCP server

Spawned by Claude Code per session (registered with `claude mcp add`). Uses
`@modelcontextprotocol/sdk`. Exposes one tool:

**`publish(markdown, title?, key?)`**

- `markdown` (required): the content to display.
- `key` (optional): omitted, a new page is appended to the session. If a page
  with the same key already exists in the session, that page is replaced in
  place (position preserved).
- `title` (optional): sidebar label. Defaults to the first `#` heading in the
  markdown, else `Page N`.

Behaviour:

- Forwards the call as `POST /publish` to `127.0.0.1:4141`, including the
  shim's `cwd` and PID so the daemon can label the session (e.g.
  `md-mcp - 19:24`).
- If the daemon is not listening, the shim spawns it detached (so it survives
  Claude Code exiting) and retries with a short backoff before failing.
- One shim process = one session in the viewer.

### daemon.js - HTTP server + state

Single Node process using `node:http` only. Fixed port 4141, bound to
127.0.0.1. All state in memory; a daemon restart wipes history (accepted: it
is a live viewer, not an archive).

State shape:

```
sessions: [
  { id, label, cwd, pid, createdAt,
    pages: [ { key?, title, markdown, html, createdAt, updatedAt } ] }
]
```

Endpoints:

- `POST /publish` - render markdown to HTML, append or key-replace the page,
  broadcast the change on SSE. Creates the session record on first publish
  from a given shim.
- `GET /` - serves the single static viewer HTML file.
- `GET /events` - SSE stream: page added/updated events plus session list
  changes.
- `GET /api/state` - full sessions + pages snapshot for initial page load.

## Rendering

Server-side in the daemon:

- `markdown-it` with GFM behaviour: tables, strikethrough, autolinks, plus the
  task-list plugin for checkboxes.
- `highlight.js` for fenced code blocks.
- ```mermaid fences are passed through as `<pre class="mermaid">` and rendered
  client-side by the mermaid library.

Dependencies are exactly: `@modelcontextprotocol/sdk`, `markdown-it`,
`markdown-it-task-lists`, `highlight.js`, `mermaid`. The mermaid bundle and the
highlight.js CSS are loaded by the viewer page from local copies served by the
daemon out of `node_modules` (no CDN, no build step).

## Viewer UI

One static HTML file, vanilla JS, no build step.

Layout (as chosen):

```
┌─────────────┬──────────────────────────┐
│ session ▾   │  # Audit results         │
│─────────────┤                          │
│ ▸ Plan      │  rendered markdown       │
│ ▸ Diff v2   │                          │
│ ▪ Audit ◀   │                          │
│ ▸ Notes     │                          │
│─────────────┤                          │
│ ◀ 3/4 ▶  ⏺  │                          │
└─────────────┴──────────────────────────┘
```

- Session dropdown at the top of the sidebar; below it the page list for the
  selected session; prev/next arrows and an `n/m` counter at the bottom.
- **Tail toggle** (⏺): when on, new or updated pages in the selected session
  display immediately and scroll to top (updated pages re-render in place).
  When off, the current page stays put and unseen pages get an unread dot in
  the sidebar.
- Keyboard: `←`/`→` previous/next page, `t` toggles tail.
- Live updates via SSE; on reconnect the viewer re-fetches `/api/state`.

## Print / PDF

`@media print` rules so Ctrl+P produces a clean document of just the current
page:

- Sidebar and all chrome hidden; content full width.
- Light theme forced: black text on white regardless of screen theme.
- Code blocks wrap instead of horizontal scroll.
- No page breaks inside code blocks or table rows.
- Mermaid SVGs scaled to fit page width.

## Error handling

- Daemon unreachable and cannot be spawned: the tool call returns an error
  telling the user port 4141 is blocked or the spawn failed.
- Port 4141 already taken by a foreign process: daemon exits with a clear
  message; the shim reports it through the tool result.
- Malformed markdown never fails; worst case it renders literally.

## Testing

TDD per user's global rules: tests are written first as a separate, explicitly
consented step; minimal high-value coverage only.

- Store logic: append vs key-replace, session creation and grouping,
  title defaulting.
- `POST /publish` endpoint behaviour end-to-end against an in-process daemon.
- No browser e2e, no viewer UI tests.

## Out of scope

- Persistence of any kind (disk, DB).
- Auth (localhost only).
- Editing or deleting pages from the UI.
- Non-markdown content types.
