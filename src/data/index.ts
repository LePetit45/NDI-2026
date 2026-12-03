// Museum data for the site. The JSON files are bundled for now; they will come from `/api/museum` once the server exists.

import index from './museum.json';
import { formatIssues, loadMuseum } from './museum.ts';

/** Content of src/data/rooms/<id>.json, keyed by room id. */
const roomFiles = Object.fromEntries(
  Object.entries(import.meta.glob<unknown>('./rooms/*.json', { eager: true, import: 'default' })).map(([path, room]) => [
    path.slice('./rooms/'.length, -'.json'.length),
    room,
  ]),
);

export const museum = loadMuseum(index, roomFiles);

if (import.meta.env.DEV && museum.warnings.length > 0)
  console.warn(`museum data: ${museum.warnings.length} warning(s)\n${formatIssues(museum.warnings)}`);
