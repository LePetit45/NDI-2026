import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { RECENT_SIZE, StatsStore } from './stats.ts';

const at = (iso: string) => () => new Date(iso);

test('a page load counts a visit, every position reached counts a view', () => {
  const stats = new StatsStore({ now: at('2026-12-04T14:32:10Z') });
  stats.record('hall', true);
  stats.record('historique-entree', false);
  stats.record('hall', false);

  const s = stats.summary();
  assert.deepEqual(s.totals, { visits: 1, views: 3 });
  assert.deepEqual(s.days, [{ date: '2026-12-04', visits: 1, views: 3 }]);
  assert.deepEqual(s.nodes, { hall: 2, 'historique-entree': 1 });
  // Most recent first, to the minute, in Paris time (UTC+1 in December).
  assert.deepEqual(s.recent[0], { at: '2026-12-04 15:32', node: 'hall' });
});

test('days follow Paris time, not UTC', () => {
  const stats = new StatsStore({ now: at('2026-12-04T23:30:00Z') });
  stats.record('hall', true);
  assert.equal(stats.summary().days[0]!.date, '2026-12-05');
});

test('only the last views are listed', () => {
  const stats = new StatsStore();
  for (let i = 0; i < RECENT_SIZE + 5; i++) stats.record('hall', false);
  assert.equal(stats.summary().recent.length, RECENT_SIZE);
});

test('days older than the retention period are dropped', () => {
  const clock = { now: new Date('2024-01-10T12:00:00Z') };
  const stats = new StatsStore({ now: () => clock.now });
  stats.record('hall', true);
  clock.now = new Date('2026-03-10T12:00:00Z'); // 26 months later
  stats.record('ia-entree', true);

  const s = stats.summary();
  assert.deepEqual(
    s.days.map((d) => d.date),
    ['2026-03-10'],
  );
  assert.deepEqual(s.nodes, { 'ia-entree': 1 });
});

test('counters are saved to the file and read back', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ndi-stats-'));
  try {
    const file = join(dir, 'data', 'stats.json');
    const first = new StatsStore({ file, now: at('2026-12-04T10:00:00Z') });
    first.record('hall', true);
    first.flush();
    assert.ok(existsSync(file));
    assert.ok(!readFileSync(file, 'utf8').includes('ip'), 'nothing about the visitor');

    const second = new StatsStore({ file, now: at('2026-12-04T11:00:00Z') });
    second.record('hall', true);
    assert.deepEqual(second.summary().totals, { visits: 2, views: 2 });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('the API counts known positions only and serves the counters', async () => {
  const { createApp } = await import('./app.ts');
  const { testMuseum } = await import('./test-fixture.ts');
  const { VisitStore } = await import('./visits.ts');
  const visits = new VisitStore({ ttlMs: 60_000, maxVisits: 10, maxVisitsPerIp: 10, maxStreamsPerVisit: 1 });
  const app = createApp(
    { museum: testMuseum(), visits },
    { trustProxy: 0, maxStreamsPerIp: 1, rateLimits: { site: 100, api: 100, mcp: 100, newVisits: 100 }, bodyLimit: '32kb' },
  );
  const server = app.listen(0);
  try {
    const { port } = server.address() as import('node:net').AddressInfo;
    const hit = (body: unknown) =>
      fetch(`http://localhost:${port}/api/stats/hits`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });

    assert.equal((await hit({ node: 'hall', entry: true })).status, 204);
    assert.equal((await hit({ node: 'energie-entree' })).status, 204);
    assert.equal((await hit({ node: 'nowhere' })).status, 400);
    assert.equal((await hit({ node: 'hall', ua: 'x' })).status, 400, 'nothing else is accepted');

    const res = await fetch(`http://localhost:${port}/api/stats`);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    const stats = (await res.json()) as { totals: unknown; positions: Record<string, unknown> };
    assert.deepEqual(stats.totals, { visits: 1, views: 2 });
    assert.deepEqual(stats.positions['energie-entree'], { room: 'Énergie', name: 'Entrée Énergie' });
  } finally {
    server.closeAllConnections();
    server.close();
  }
});
