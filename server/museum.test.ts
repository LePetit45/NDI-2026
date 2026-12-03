// The server loads the real museum data from disk, and every room and exhibit is reachable through the tools.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getExhibit, listRooms, searchExhibits, SEARCH_LIMIT } from './catalog.ts';
import { loadMuseum } from './museum.ts';

const museum = loadMuseum(new URL('../', import.meta.url));

test('the real museum data loads from disk', () => {
  assert.ok(museum.rooms.length > 0);
  assert.ok(museum.getNode(museum.meta.startNode));
});

test('every exhibit of the real data is found by the tools', () => {
  const rooms = listRooms(museum).rooms;
  for (const room of rooms) {
    const found = searchExhibits(museum, { room: room.id, limit: SEARCH_LIMIT.max });
    assert.equal(found.total, room.exhibitCount, `room ${room.id}`);
  }
  assert.equal(rooms.reduce((sum, r) => sum + r.exhibitCount, 0), museum.items.length);
  for (const item of museum.items) assert.equal(getExhibit(museum, item.id).id, item.id);
});
