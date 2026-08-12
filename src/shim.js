import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.MD_MCP_PORT || 4141);
const BASE = `http://127.0.0.1:${PORT}`;
const sessionId = crypto.randomUUID();

async function daemonHealthy() {
  try {
    const res = await fetch(`${BASE}/health`);
    return (await res.text()) === 'md-mcp';
  } catch {
    return false;
  }
}

async function ensureDaemon() {
  if (await daemonHealthy()) return;
  const child = spawn(process.execPath, [path.join(__dirname, 'daemon.js')], {
    detached: true,
    stdio: 'ignore',
  });
  child.unref();
  for (let i = 0; i < 15; i++) {
    await new Promise((r) => setTimeout(r, 200));
    if (await daemonHealthy()) return;
  }
  throw new Error(
    `md-mcp daemon is not reachable on ${BASE} and could not be started. ` +
    `Port ${PORT} may be blocked by another process.`
  );
}

const server = new McpServer({ name: 'md-mcp', version: '0.1.0' });

server.registerTool(
  'publish',
  {
    title: 'Publish markdown to the local viewer',
    description:
      'Publish markdown as a page in the local md-mcp browser viewer at ' +
      BASE + '. Each call appends a new page to this session. Pass the same ' +
      '"key" to update an existing page in place instead of appending. ' +
      'Supports GFM tables, task lists, syntax-highlighted code fences, and ' +
      'mermaid diagrams in ```mermaid fences.',
    inputSchema: {
      markdown: z.string().describe('The markdown content to display'),
      title: z.string().optional().describe('Sidebar label; defaults to the first # heading'),
      key: z.string().optional().describe('Stable key to update a previously published page in place'),
    },
  },
  async ({ markdown, title, key }) => {
    try {
      await ensureDaemon();
      const res = await fetch(`${BASE}/publish`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          sessionId,
          cwd: process.cwd(),
          pid: process.pid,
          markdown,
          title,
          key,
        }),
      });
      if (!res.ok) {
        return {
          content: [{ type: 'text', text: `publish failed: ${res.status} ${await res.text()}` }],
          isError: true,
        };
      }
      const { pageIndex } = await res.json();
      return {
        content: [{ type: 'text', text: `Published page ${pageIndex + 1}. View at ${BASE}` }],
      };
    } catch (err) {
      return { content: [{ type: 'text', text: String(err.message || err) }], isError: true };
    }
  }
);

await server.connect(new StdioServerTransport());
