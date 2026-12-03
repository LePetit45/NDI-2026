// Loads the museum data from disk (src/data/museum.json + src/data/rooms/<id>.json)
// through the data layer: same validation as the site and the CI.

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { formatIssues, loadMuseum as buildMuseum, type Museum } from '../src/data/museum.ts';

export function loadMuseum(root: URL): Museum {
  const dataDir = new URL('src/data/', root);
  const roomsDir = new URL('rooms/', dataDir);
  const index = readJson(new URL('museum.json', dataDir));
  const roomFiles = Object.fromEntries(
    readdirSync(roomsDir)
      .filter((name) => name.endsWith('.json'))
      .map((name) => [name.slice(0, -'.json'.length), readJson(new URL(name, roomsDir))]),
  );
  const museum = buildMuseum(index, roomFiles, { fileExists: (path) => existsSync(new URL(`public${path}`, root)) });
  if (museum.warnings.length > 0)
    console.warn(`museum data: ${museum.warnings.length} warning(s)\n${formatIssues(museum.warnings)}`);
  return museum;
}

function readJson(file: URL): unknown {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch (e) {
    throw new SyntaxError(`${file.pathname}: ${e instanceof Error ? e.message : e}`);
  }
}

/** Museum content as served to the site by /api/museum (links with their computed yaw). */
export function museumPayload(museum: Museum) {
  return { meta: museum.meta, rooms: museum.rooms, nodes: museum.nodes, items: museum.items };
}
