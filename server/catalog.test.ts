import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getExhibit, listRooms, searchExhibits } from './catalog.ts';
import { ServiceError } from './errors.ts';
import { testMuseum } from './test-fixture.ts';

const museum = testMuseum();
const ids = (r: { results: { id: string }[] }) => r.results.map((i) => i.id);

test('list_rooms gives positions and exhibit counts', () => {
  const { museum: meta, rooms } = listRooms(museum);
  assert.equal(meta.startPosition, 'hall');
  const energie = rooms.find((r) => r.id === 'energie')!;
  assert.equal(energie.exhibitCount, 3);
  assert.equal(energie.entryPosition, 'energie-entree');
  assert.deepEqual(energie.positions.map((p) => p.id), ['energie-entree', 'energie-fond']);
});

test('search without criteria lists everything by year', () => {
  assert.deepEqual(ids(searchExhibits(museum, {})), ['perovskite', 'ingenuity', 'fusion', 'batterie']);
});

test('search by room name, accents and case ignored', () => {
  assert.deepEqual(ids(searchExhibits(museum, { room: 'energie' })), ['perovskite', 'fusion', 'batterie']);
  assert.deepEqual(ids(searchExhibits(museum, { room: 'Salle Énergie' })), ['perovskite', 'fusion', 'batterie']);
});

test('search by period', () => {
  assert.deepEqual(ids(searchExhibits(museum, { room: 'energie', yearMin: 2020 })), ['fusion', 'batterie']);
  assert.deepEqual(ids(searchExhibits(museum, { yearMax: 2010 })), ['perovskite']);
});

test('search by text looks in title, authors and summary, without accents', () => {
  assert.deepEqual(ids(searchExhibits(museum, { text: 'HELICOPTERE' })), ['ingenuity']);
  assert.deepEqual(ids(searchExhibits(museum, { text: 'mars' })), ['ingenuity']);
  assert.deepEqual(ids(searchExhibits(museum, { text: 'miyasaka' })), ['perovskite']);
  assert.deepEqual(ids(searchExhibits(museum, { text: 'fusion inconnu' })), []);
});

test('search respects the limit and reports the total', () => {
  const result = searchExhibits(museum, { limit: 2 });
  assert.equal(result.total, 4);
  assert.equal(result.results.length, 2);
});

test('search rejects an unknown room and an empty period', () => {
  assert.throws(() => searchExhibits(museum, { room: 'cuisine' }), (e) => e instanceof ServiceError && e.code === 'not_found' && e.message.includes('energie'));
  assert.throws(() => searchExhibits(museum, { yearMin: 2030, yearMax: 2020 }), (e) => e instanceof ServiceError && e.code === 'invalid_input');
});

test('get_exhibit returns the sheet, its source and its showcase', () => {
  const sheet = getExhibit(museum, 'batterie');
  assert.equal(sheet.source, 'fiction');
  assert.equal(sheet.position.id, 'energie-fond');
  assert.deepEqual(sheet.showcase, { yaw: 90, pitch: 0 });
  assert.throws(() => getExhibit(museum, 'nope'), (e) => e instanceof ServiceError && e.code === 'not_found');
});
