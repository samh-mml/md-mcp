import { createApp } from './app.js';

const PORT = Number(process.env.MD_MCP_PORT || 4141);
const { server } = createApp();

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`md-mcp daemon: port ${PORT} is already in use by another process`);
    process.exit(1);
  }
  throw err;
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`md-mcp daemon listening on http://127.0.0.1:${PORT}`);
});
