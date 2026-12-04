// Showcases seen from another node of their room (`visible`): data checks and lookups.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createMuseum, MuseumDataError } from '../src/data/museum.ts';

const item = (id: string) => ({
  id,
  title: `Titre ${id}`,
  year: 2010,
  authors: 'Équipe de test',
  summary: 'Résumé de test.',
  anecdote: 'Anecdote de test.',
  source: 'reel',
});

/** Two rooms: "a" with two nodes, "b" with one. `visible` is set on node a1. */
const museumWith = (visible: unknown[]) =>
  createMuseum({
    meta: { title: 'Musée de test', subtitle: '2006 — 2046', startNode: 'a1' },
    rooms: [
      { id: 'a', kind: 'theme', name: 'A', tagline: 'Salle A', color: '#d39b2a', entryNode: 'a1' },
      { id: 'b', kind: 'theme', name: 'B', tagline: 'Salle B', color: '#3f6f9f', entryNode: 'b1' },
    ],
    nodes: [
      {
        id: 'a1', room: 'a', name: 'A1', panorama: null, plan: { x: 10, y: 10 },
        links: [{ to: 'a2' }], markers: [{ item: 'one', yaw: 0, pitch: 0 }], visible,
      },
      {
        id: 'a2', room: 'a', name: 'A2', panorama: null, plan: { x: 20, y: 10 },
        links: [{ to: 'a1' }, { to: 'b1' }], markers: [{ item: 'two', yaw: 90, pitch: 0 }],
      },
      {
        id: 'b1', room: 'b', name: 'B1', panorama: null, plan: { x: 30, y: 10 },
        links: [{ to: 'a2' }], markers: [{ item: 'three', yaw: 0, pitch: 0 }],
      },
    ],
    items: [item('one'), item('two'), item('three')],
  });

const issues = (visible: unknown[]) => {
  try {
    museumWith(visible);
    return [];
  } catch (e) {
    assert.ok(e instanceof MuseumDataError);
    return e.issues.map((i) => i.message);
  }
};

test('a node sees its own showcases, then the visible ones of its room', () => {
  const museum = museumWith([{ item: 'two', yaw: 45, pitch: -2 }]);
  assert.deepEqual(museum.seenFrom('a1').map((m) => m.item), ['one', 'two']);
  assert.deepEqual(museum.seenFrom('a2').map((m) => m.item), ['two']);
  // The item is still exhibited once, at its own node.
  assert.equal(museum.locate('two')?.node.id, 'a2');
  assert.deepEqual(museum.itemsIn('a').map((i) => i.id), ['one', 'two']);
});

test('a visible showcase must belong to another node of the same room', () => {
  assert.deepEqual(issues([{ item: 'three', yaw: 0, pitch: 0 }]), ['item "three" is exhibited in room "b", not in this room']);
  assert.deepEqual(issues([{ item: 'one', yaw: 0, pitch: 0 }]), ['item "one" shown twice in this node']);
  assert.deepEqual(
    issues([
      { item: 'two', yaw: 0, pitch: 0 },
      { item: 'two', yaw: 10, pitch: 0 },
    ]),
    ['item "two" shown twice in this node'],
  );
  assert.deepEqual(issues([{ item: 'nope', yaw: 0, pitch: 0 }]), ['unknown item "nope"']);
});
