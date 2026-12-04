// Museum data tooling (src/data/museum.json + src/data/rooms/<id>.json).
//   npm run check:data   validate the data (schema, coherence, files) and check the JSON schemas are up to date
//   npm run data:schema  regenerate museum.schema.json and room.schema.json (editor autocompletion)
//                        after changing src/data/schema.ts

import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { z } from 'zod';
import { formatIssues, loadMuseum, MuseumDataError } from '../src/data/museum.ts';
import { MuseumIndexSchema, RoomFileSchema } from '../src/data/schema.ts';

const root = new URL('../', import.meta.url);
const dataDir = new URL('src/data/', root);
const indexFile = new URL('museum.json', dataDir);
const roomsDir = new URL('rooms/', dataDir);

const schemas = [
  { file: new URL('museum.schema.json', dataDir), title: 'museum.json', schema: MuseumIndexSchema },
  { file: new URL('room.schema.json', dataDir), title: 'rooms/<id>.json', schema: RoomFileSchema },
];

function jsonSchema(title: string, schema: z.ZodType): string {
  return JSON.stringify({ title, ...z.toJSONSchema(schema, { io: 'input', target: 'draft-2020-12' }) }, null, 2) + '\n';
}

/** Parses a JSON file, reporting syntax errors with the file name. */
function readJson(file: URL, label: string): unknown {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch (e) {
    throw new SyntaxError(`${label}: ${e instanceof Error ? e.message : e}`);
  }
}

function check(): boolean {
  let ok = true;
  try {
    const index = readJson(indexFile, 'museum.json');
    const roomFiles = Object.fromEntries(
      readdirSync(roomsDir)
        .filter((name) => name.endsWith('.json'))
        .map((name) => [name.slice(0, -'.json'.length), readJson(new URL(name, roomsDir), `rooms/${name}`)]),
    );
    const museum = loadMuseum(index, roomFiles, {
      fileExists: (path) => existsSync(new URL(`public${path}`, root)),
    });
    console.log(
      `museum data OK: ${museum.rooms.length} rooms, ${museum.nodes.length} nodes, ${museum.items.length} items`,
    );
    if (museum.warnings.length > 0) console.warn(`${museum.warnings.length} warning(s):\n${formatIssues(museum.warnings)}`);
  } catch (e) {
    ok = false;
    console.error(e instanceof MuseumDataError || e instanceof SyntaxError ? e.message : e);
    if (e instanceof MuseumDataError && e.warnings.length > 0)
      console.warn(`${e.warnings.length} warning(s):\n${formatIssues(e.warnings)}`);
  }

  for (const { file, title, schema } of schemas) {
    if (!existsSync(file) || readFileSync(file, 'utf8') !== jsonSchema(title, schema)) {
      ok = false;
      console.error(`src/data/${file.pathname.split('/').pop()} is out of date: run \`npm run data:schema\``);
    }
  }
  return ok;
}

const command = process.argv[2];
if (command === 'check') {
  if (!check()) process.exitCode = 1;
} else if (command === 'schema') {
  for (const { file, title, schema } of schemas) {
    writeFileSync(file, jsonSchema(title, schema));
    console.log(`src/data/${file.pathname.split('/').pop()} written`);
  }
} else {
  console.error('usage: node scripts/museum.ts <check|schema>');
  process.exitCode = 2;
}
