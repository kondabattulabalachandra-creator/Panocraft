import { loadConfig, loadDotEnv } from './config.js';
import { createApp } from './app.js';

loadDotEnv();
const config = loadConfig();
const instance = createApp(config);

const server = instance.app.listen(config.port, config.host, () => {
  const shownHost = config.host === '0.0.0.0' ? 'localhost' : config.host;
  console.log(`Panocraft API v0.2.0 listening on http://${shownHost}:${config.port}`);
  console.log(`SQLite database: ${config.dbFile}`);
  if (config.webDir) console.log(`Web app (built): http://${shownHost}:${config.port}/Panocraft/`);
  else console.log('Web app: run "npm run dev" in the repository root (Vite proxies /api and /t to this server).');
  console.log(`Hosted tours: http://${shownHost}:${config.port}/t/<slug>`);
});

server.on('error', (error: NodeJS.ErrnoException) => {
  if (error.code === 'EADDRINUSE') console.error(`Port ${config.port} is already in use. Set PORT to a free port and retry.`);
  else console.error(error);
  process.exit(1);
});

let closing = false;
function shutdown(signal: string): void {
  if (closing) return;
  closing = true;
  console.log(`\n${signal} received, shutting down...`);
  server.close(() => { instance.close(); process.exit(0); });
  setTimeout(() => { instance.close(); process.exit(1); }, 4000).unref();
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
