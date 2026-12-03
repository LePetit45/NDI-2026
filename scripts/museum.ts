// museum.json tooling.
//   npm run check:data   validate museum.json (schema, coherence, files) and check museum.schema.json is up to date
//   npm run data:schema  regenerate museum.schema.json (editor autocompletion) after changing src/data/schema.ts

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { z } from 'zod';
import { createMuseum, formatIssues, MuseumDataError } from '../src/data/museum.ts';
import { MuseumSchema } from '../src/data/schema.ts';

const root = new URL('../', import.meta.url);
const dataFile = new URL('src/data/museum.json', root);
const schemaFile = new URL('src/data/museum.schema.json', root);

function jsonSchema(): string {
  const schema = z.toJSONSchema(MuseumSchema, { io: 'input', target: 'draft-2020-12' });
  return JSON.stringify({ title: 'museum.json', ...schema }, null, 2) + '\n';
}

function check(): boolean {
  let ok = true;
  try {
    const raw: unknown = JSON.parse(readFileSync(dataFile, 'utf8'));
    const museum = createMuseum(raw, { fileExists: (path) => existsSync(new URL(`public${path}`, root)) });
    console.log(
      `museum.json OK: ${museum.rooms.length} rooms, ${museum.nodes.length} nodes, ${museum.items.length} items`,
    );
    if (museum.warnings.length > 0) console.warn(`${museum.warnings.length} warning(s):\n${formatIssues(museum.warnings)}`);
  } catch (e) {
    ok = false;
    console.error(e instanceof MuseumDataError || e instanceof SyntaxError ? e.message : e);
    if (e instanceof MuseumDataError && e.warnings.length > 0)
      console.warn(`${e.warnings.length} warning(s):\n${formatIssues(e.warnings)}`);
  }

  if (!existsSync(schemaFile) || readFileSync(schemaFile, 'utf8') !== jsonSchema()) {
    ok = false;
    console.error('src/data/museum.schema.json is out of date: run `npm run data:schema`');
  }
  return ok;
}

const command = process.argv[2];
if (command === 'check') {
  if (!check()) process.exitCode = 1;
} else if (command === 'schema') {
  writeFileSync(schemaFile, jsonSchema());
  console.log('src/data/museum.schema.json written');
} else {
  console.error('usage: node scripts/museum.ts <check|schema>');
  process.exitCode = 2;
}
