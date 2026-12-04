// End to end: a real MCP client drives a visit whose browser is simulated by an SSE connection.

import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { afterAll as after, beforeAll as before, test } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { createApp } from './app.ts';
import { testMuseum } from './test-fixture.ts';
import { VisitStore } from './visits.ts';

const visits = new VisitStore({ ttlMs: 60_000, maxVisits: 100, maxVisitsPerIp: 50, maxStreamsPerVisit: 5 });
const app = createApp(
  { museum: testMuseum(), visits },
  { trustProxy: 0, maxStreamsPerIp: 10, rateLimits: { site: 1000, api: 1000, mcp: 1000, newVisits: 1000 }, bodyLimit: '32kb' },
);
const server = app.listen(0);
const base = () => `http://localhost:${(server.address() as AddressInfo).port}`;
let client: Client;

before(async () => {
  client = new Client({ name: 'test', version: '1.0.0' });
  await client.connect(new StreamableHTTPClientTransport(new URL('/mcp', base())));
});

after(async () => {
  await client.close();
  visits.closeAll();
  server.closeAllConnections();
  server.close();
});

async function call(name: string, args: Record<string, unknown> = {}) {
  const result = await client.callTool({ name, arguments: args });
  const text = (result.content as { type: string; text: string }[])[0]!.text;
  return { isError: result.isError === true, text, data: result.isError ? undefined : JSON.parse(text) };
}

async function newVisit(): Promise<string> {
  const res = await fetch(`${base()}/api/visits`, { method: 'POST' });
  assert.equal(res.status, 201);
  return ((await res.json()) as { code: string }).code;
}

/** Opens the SSE channel of a visit, like the site does, and collects its events. */
async function openBrowser(code: string) {
  const controller = new AbortController();
  const res = await fetch(`${base()}/api/visits/${code}/events`, { signal: controller.signal });
  assert.equal(res.status, 200);
  const events: { event: string; data: unknown }[] = [];
  const waiting: (() => void)[] = [];
  void (async () => {
    const decoder = new TextDecoder();
    let buffer = '';
    try {
      for await (const chunk of res.body!) {
        buffer += decoder.decode(chunk, { stream: true });
        let end: number;
        while ((end = buffer.indexOf('\n\n')) >= 0) {
          const block = buffer.slice(0, end);
          buffer = buffer.slice(end + 2);
          const event = /^event: (.*)$/m.exec(block)?.[1];
          const data = /^data: (.*)$/m.exec(block)?.[1];
          if (event && data) events.push({ event, data: JSON.parse(data) });
          waiting.splice(0).forEach((resolve) => resolve());
        }
      }
    } catch {
      // aborted
    }
  })();
  const next = async (count: number) => {
    while (events.length < count) await new Promise<void>((resolve) => waiting.push(resolve));
    return events[count - 1]!;
  };
  await next(1); // "ready"
  return { events, next, close: () => controller.abort() };
}

test('the seven tools are exposed with French descriptions', async () => {
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map((t) => t.name).sort(), [
    'get_exhibit', 'get_visit_state', 'list_rooms', 'move_visitor', 'open_exhibit', 'search_exhibits', 'spin_slot_machine',
  ]);
  for (const tool of tools) assert.match(tool.description ?? '', /[éèàù]/, `${tool.name} should be described in French`);
});

test('read tools work without a visit code', async () => {
  const rooms = await call('list_rooms');
  assert.equal(rooms.data.rooms.length, 3);
  const search = await call('search_exhibits', { room: 'Énergie', yearMin: 2030 });
  assert.deepEqual(search.data.results.map((r: { id: string }) => r.id), ['batterie']);
  const sheet = await call('get_exhibit', { id: 'perovskite' });
  assert.equal(sheet.data.source, 'reel');
});

test('invalid input is rejected', async () => {
  const unknown = await call('get_exhibit', { id: 'nope' });
  assert.ok(unknown.isError);
  const outOfRange = await call('search_exhibits', { yearMin: 1990 });
  assert.ok(outOfRange.isError);
});

test('action tools require a valid visit code', async () => {
  const result = await call('move_visitor', { code: 'MUSE-AAAA-AAAA', destination: 'hall' });
  assert.ok(result.isError);
  assert.match(result.text, /inconnu ou expiré/);
});

test('action tools fail clearly when the site is closed', async () => {
  const code = await newVisit();
  const result = await call('move_visitor', { code, destination: 'energie' });
  assert.ok(result.isError);
  assert.match(result.text, /pas le musée ouvert/);
});

test('an AI drives a live visit', async () => {
  const code = await newVisit();
  const browser = await openBrowser(code);

  const state = await call('get_visit_state', { code });
  assert.equal(state.data.connected, true);
  assert.equal(state.data.position.id, 'hall');

  // Room → its entrance.
  await call('move_visitor', { code, destination: 'energie' });
  assert.deepEqual((await browser.next(2)).data, { type: 'move', node: 'energie-entree', lookAt: null });

  // Exhibit → in front of its showcase.
  const moved = await call('move_visitor', { code, destination: 'ingenuity' });
  assert.equal(moved.data.lookingAt.id, 'ingenuity');
  assert.deepEqual((await browser.next(3)).data, { type: 'move', node: 'espace-entree', lookAt: { yaw: 120, pitch: 2 } });

  const opened = await call('open_exhibit', { code: code.toLowerCase(), id: 'fusion' });
  assert.equal(opened.data.movedToShowcase, true);
  assert.deepEqual((await browser.next(4)).data, { type: 'open', item: 'fusion', node: 'energie-fond', lookAt: { yaw: 0, pitch: 0 } });

  // The browser reports what it shows; the AI can tell what the visitor looks at.
  const report = await fetch(`${base()}/api/visits/${code}/view`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ node: 'energie-fond', item: null, yaw: 80 }),
  });
  assert.equal(report.status, 204);
  const seen = await call('get_visit_state', { code });
  assert.equal(seen.data.openExhibit, null);
  assert.equal(seen.data.facingExhibit.id, 'batterie');
  assert.deepEqual(seen.data.exhibitsHere.map((i: { id: string }) => i.id), ['fusion', 'batterie']);

  browser.close();
});

test('an AI plays the slot machine for the visitor', async () => {
  const code = await newVisit();
  const browser = await openBrowser(code);

  const played = await call('spin_slot_machine', { code });
  assert.ok(['energie', 'espace'].includes(played.data.room.id), 'a themed room, never the hall');
  assert.equal(played.data.machine.id, 'hall');
  // The browser turns to the machine and plays it; the reels stop on the room drawn by the server.
  assert.deepEqual((await browser.next(2)).data, { type: 'slot', node: 'hall', lookAt: { yaw: 56, pitch: -2 }, room: played.data.room.id });

  const state = await call('get_visit_state', { code });
  assert.equal(state.data.room.id, played.data.room.id);

  browser.close();
});

test('view reports are validated', async () => {
  const code = await newVisit();
  const put = (body: unknown) =>
    fetch(`${base()}/api/visits/${code}/view`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  assert.equal((await put({ node: 'cuisine' })).status, 400);
  assert.equal((await put({ node: 'hall', item: 'fusion' })).status, 400);
  assert.equal((await put({ node: 'hall', hack: true })).status, 400);
  assert.equal((await put({ node: 'hall', note: 'x'.repeat(40_000) })).status, 413);
});

test('unknown API routes and GET /mcp answer cleanly', async () => {
  assert.equal((await fetch(`${base()}/api/nope`)).status, 404);
  assert.equal((await fetch(`${base()}/mcp`)).status, 405);
  assert.equal((await fetch(`${base()}/api/museum`)).status, 200);
});
