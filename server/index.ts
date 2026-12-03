// Entry point: loads the configuration and the museum, then serves the site, the API and the MCP endpoint.
//   npm start            production (serves dist/, run `npm run build` first)
//   npm run dev:server   development, restarts on change (the site itself is served by `npm run dev`)

import { createApp } from './app.ts';
import { loadConfig } from './config.ts';
import { loadMuseum } from './museum.ts';
import { VisitStore } from './visits.ts';

const root = new URL('../', import.meta.url);
const config = loadConfig();
const museum = loadMuseum(root);
const visits = new VisitStore(config.visits);

const app = createApp({ museum, visits }, { ...config, siteDir: new URL('dist/', root) });
const server = app.listen(config.port, config.host, () => {
  const url = config.publicUrl ?? `http://localhost:${config.port}`;
  console.log(`Museum server ready: ${url} (MCP: ${url}/mcp)`);
  console.log(`  ${museum.rooms.length} rooms, ${museum.nodes.length} positions, ${museum.items.length} exhibits`);
});

const sweeper = setInterval(() => visits.sweep(), 60_000);
sweeper.unref();

function shutdown(signal: string): void {
  console.log(`${signal} received, closing`);
  clearInterval(sweeper);
  visits.closeAll();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 5_000).unref();
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
