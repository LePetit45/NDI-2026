// Loads museum.json from disk through the data layer (same validation as the site and the CI).

import { existsSync, readFileSync } from 'node:fs';
import { createMuseum, formatIssues, type Museum } from '../src/data/museum.ts';

export function loadMuseum(root: URL): Museum {
  const raw: unknown = JSON.parse(readFileSync(new URL('src/data/museum.json', root), 'utf8'));
  const museum = createMuseum(raw, { fileExists: (path) => existsSync(new URL(`public${path}`, root)) });
  if (museum.warnings.length > 0)
    console.warn(`museum.json: ${museum.warnings.length} warning(s)\n${formatIssues(museum.warnings)}`);
  return museum;
}

/** Museum content as served to the site by /api/museum (links with their computed yaw). */
export function museumPayload(museum: Museum) {
  return { meta: museum.meta, rooms: museum.rooms, nodes: museum.nodes, items: museum.items };
}
