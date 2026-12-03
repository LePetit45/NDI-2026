import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ServiceError } from './errors.ts';
import { generateCode, normalizeCode, VisitStore, type Stream } from './visits.ts';

const MINUTE = 60_000;

function store(overrides: Partial<ConstructorParameters<typeof VisitStore>[0]> = {}) {
  const clock = { now: 0 };
  const visits = new VisitStore({ ttlMs: 120 * MINUTE, maxVisits: 100, maxVisitsPerIp: 3, maxStreamsPerVisit: 2, now: () => clock.now, ...overrides });
  return { visits, clock };
}

const fakeStream = (): Stream & { events: [string, unknown][] } => {
  const events: [string, unknown][] = [];
  return { events, send: (event, data) => events.push([event, data]), close: () => {} };
};

const isError = (code: string) => (e: unknown) => e instanceof ServiceError && e.code === code;

test('codes look like MUSE-XXXX-XXXX and are accepted loosely', () => {
  const code = generateCode();
  assert.match(code, /^MUSE-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  assert.equal(normalizeCode(code.toLowerCase()), code);
  assert.equal(normalizeCode(` ${code.slice(5).replace('-', ' ')} `), code);
  assert.equal(normalizeCode('MUSE-ABCD-EFG'), null);
  assert.equal(normalizeCode('MUSE-ABCD-EFG0'), null, '0 is not in the alphabet');
});

test('a visit starts at the start node and is found by its code', () => {
  const { visits } = store();
  const visit = visits.create('1.1.1.1', 'hall');
  assert.deepEqual(visit.view, { node: 'hall', item: null, yaw: null });
  assert.equal(visits.find(visit.code.toLowerCase()), visit);
  assert.throws(() => visits.get('MUSE-AAAA-AAAA'), isError('visit_not_found'));
});

test('a visit expires after the TTL without activity, never while a tab is open', () => {
  const { visits, clock } = store();
  const idle = visits.create('1.1.1.1', 'hall');
  const open = visits.create('1.1.1.1', 'hall');
  const detach = visits.attach(open, fakeStream());

  clock.now = 121 * MINUTE;
  assert.equal(visits.find(idle.code), undefined);
  assert.equal(visits.find(open.code), open);

  detach();
  clock.now += 119 * MINUTE;
  assert.equal(visits.find(open.code), open);
  clock.now += 2 * MINUTE;
  assert.equal(visits.sweep(), 1);
  assert.equal(visits.size, 0);
});

test('visits per IP and in total are limited, and freed when they expire', () => {
  const { visits, clock } = store({ maxVisits: 4 });
  for (let i = 0; i < 3; i++) visits.create('1.1.1.1', 'hall');
  assert.throws(() => visits.create('1.1.1.1', 'hall'), isError('too_many_visits'));
  visits.create('2.2.2.2', 'hall');
  assert.throws(() => visits.create('3.3.3.3', 'hall'), isError('too_many_visits'));

  clock.now = 121 * MINUTE;
  visits.create('1.1.1.1', 'hall');
  assert.equal(visits.size, 1);
});

test('commands go to every open tab, and fail when none is open', () => {
  const { visits } = store();
  const visit = visits.create('1.1.1.1', 'hall');
  assert.throws(() => visits.dispatch(visit, { type: 'move', node: 'hall', lookAt: null }), isError('visitor_offline'));

  const a = fakeStream();
  const b = fakeStream();
  visits.attach(visit, a);
  visits.attach(visit, b);
  assert.throws(() => visits.attach(visit, fakeStream()), isError('too_many_streams'));

  visits.dispatch(visit, { type: 'move', node: 'hall', lookAt: null });
  assert.deepEqual(a.events, [['command', { type: 'move', node: 'hall', lookAt: null }]]);
  assert.deepEqual(b.events, a.events);
});
