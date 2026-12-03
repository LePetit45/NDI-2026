// Museum data for the site. museum.json is bundled for now; it will come from `/api/museum` once the server exists.

import raw from './museum.json';
import { createMuseum, formatIssues } from './museum.ts';

export const museum = createMuseum(raw);

if (import.meta.env.DEV && museum.warnings.length > 0)
  console.warn(`museum.json: ${museum.warnings.length} warning(s)\n${formatIssues(museum.warnings)}`);
