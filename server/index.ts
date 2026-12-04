// Entry point: loads the configuration and the museum, then serves the site, the API and the MCP endpoint.
//   npm start            production (serves dist/, run `npm run build` first)
//   npm run dev:server   development, restarts on change (the site itself is served by `npm run dev`)

import { createApp } from './app.ts';
import { loadConfig } from './config.ts';
import { connectGuideTools } from './guide-tools.ts';
import { loadMuseum } from './museum.ts';
import { openRouterModel } from './openrouter.ts';
import { StatsStore } from './stats.ts';
import { VisitStore } from './visits.ts';

const root = new URL('../', import.meta.url);
const config = loadConfig();
const museum = loadMuseum(root);
const visits = new VisitStore(config.visits);
const stats = new StatsStore({ file: config.statsFile });

const ctx = { museum, visits };

// AI guide: enabled by an OpenRouter key. It uses the museum's MCP tools, connected in process.
const { apiKey, model: modelName, maxTokens } = config.guide;
const guide = apiKey
  ? {
      model: openRouterModel({ apiKey, model: modelName, referer: config.publicUrl }),
      tools: await connectGuideTools(ctx),
      maxTokens,
      rateLimits: { perIp: config.rateLimits.guide, perVisit: config.rateLimits.guideVisit },
    }
  : undefined;

const app = createApp(ctx, { ...config, stats, siteDir: new URL('dist/', root), guide });
const server = app.listen(config.port, config.host, () => {
  const url = config.publicUrl ?? `http://localhost:${config.port}`;
  console.log(`Museum server ready: ${url} (MCP: ${url}/mcp)`);
  console.log(`  ${museum.rooms.length} rooms, ${museum.nodes.length} positions, ${museum.items.length} exhibits`);
  console.log(guide ? `  AI guide: ${modelName}` : '  AI guide: disabled (no OPENROUTER_API_KEY)');
  console.log(`  Statistics: ${config.statsFile ?? 'in memory (STATS_FILE not set)'}`);
});

const sweeper = setInterval(() => visits.sweep(), 60_000);
sweeper.unref();

function shutdown(signal: string): void {
  console.log(`${signal} received, closing`);
  clearInterval(sweeper);
  visits.closeAll();
  stats.flush();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 5_000).unref();
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
