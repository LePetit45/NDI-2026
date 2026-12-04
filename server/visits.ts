// Visits in progress, kept in memory: one per browser, identified by a visit code (e.g. MUSE-7KQ2-X9PD).
// The code is the only key to a visit: anyone who has it can drive that visit, and only that one.

import { randomInt } from 'node:crypto';
import { ServiceError } from './errors.ts';

/** No I, L, O, 0, 1: easy to read aloud and to type. 31^8 codes ≈ 40 bits, not enumerable under rate limiting. */
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const PREFIX = 'MUSE';

/** What the visitor sees, as reported by the browser. */
export type VisitView = {
  node: string;
  /** Exhibit whose sheet is open, if any. */
  item: string | null;
  /** Direction the visitor is looking at, in degrees (0 = top of the plan), if known. */
  yaw: number | null;
};

export type Angle = { yaw: number; pitch: number };

/** Orders sent to the browser, executed with the usual transitions. */
export type Command =
  | { type: 'move'; node: string; lookAt: Angle | null }
  | { type: 'open'; item: string; node: string; lookAt: Angle }
  /** Plays the slot machine seen from `node` (in direction `lookAt`); its reels stop on `room`, drawn by the server. */
  | { type: 'slot'; node: string; lookAt: Angle; room: string };

/** An open real-time channel to a browser tab (Server-Sent Events). */
export type Stream = { send(event: string, data: unknown): void; close(): void };

export type Visit = {
  readonly code: string;
  readonly ip: string;
  readonly createdAt: number;
  lastActivity: number;
  view: VisitView;
  readonly streams: Set<Stream>;
};

export type VisitStoreOptions = {
  ttlMs: number;
  maxVisits: number;
  maxVisitsPerIp: number;
  maxStreamsPerVisit: number;
  now?: () => number;
};

export class VisitStore {
  private readonly visits = new Map<string, Visit>();
  private readonly perIp = new Map<string, number>();
  private readonly options: VisitStoreOptions;
  private readonly now: () => number;

  constructor(options: VisitStoreOptions) {
    this.options = options;
    this.now = options.now ?? Date.now;
  }

  get size(): number {
    return this.visits.size;
  }

  get ttlMinutes(): number {
    return Math.round(this.options.ttlMs / 60_000);
  }

  create(ip: string, startNode: string): Visit {
    this.sweep();
    if (this.visits.size >= this.options.maxVisits)
      throw new ServiceError('too_many_visits', 'Le musée est complet pour le moment. Réessaie dans quelques minutes.');
    if ((this.perIp.get(ip) ?? 0) >= this.options.maxVisitsPerIp)
      throw new ServiceError('too_many_visits', 'Trop de visites ouvertes depuis cette adresse.');

    let code: string;
    do code = generateCode();
    while (this.visits.has(code));

    const now = this.now();
    const visit: Visit = { code, ip, createdAt: now, lastActivity: now, view: { node: startNode, item: null, yaw: null }, streams: new Set() };
    this.visits.set(code, visit);
    this.perIp.set(ip, (this.perIp.get(ip) ?? 0) + 1);
    return visit;
  }

  /** The visit for this code, or undefined if it is unknown or expired. Accepts loosely typed codes. */
  find(code: string): Visit | undefined {
    const normalized = normalizeCode(code);
    const visit = normalized ? this.visits.get(normalized) : undefined;
    if (visit && this.isExpired(visit)) {
      this.remove(visit);
      return undefined;
    }
    return visit;
  }

  get(code: string): Visit {
    const visit = this.find(code);
    if (!visit)
      throw new ServiceError(
        'visit_not_found',
        `Code de visite inconnu ou expiré : "${code}". Le visiteur trouve son code dans le site (format ${PREFIX}-XXXX-XXXX).`,
      );
    return visit;
  }

  /** Records what the browser shows. */
  report(visit: Visit, view: VisitView): void {
    visit.view = view;
    visit.lastActivity = this.now();
  }

  /** Attaches a real-time channel. Returns the function that detaches it. */
  attach(visit: Visit, stream: Stream): () => void {
    if (visit.streams.size >= this.options.maxStreamsPerVisit)
      throw new ServiceError('too_many_streams', 'Trop d\'onglets ouverts sur cette visite.');
    visit.streams.add(stream);
    visit.lastActivity = this.now();
    return () => {
      visit.streams.delete(stream);
      visit.lastActivity = this.now();
    };
  }

  isConnected(visit: Visit): boolean {
    return visit.streams.size > 0;
  }

  /** Sends a command to every open tab of the visit. Throws if none is open. */
  dispatch(visit: Visit, command: Command): void {
    if (!this.isConnected(visit))
      throw new ServiceError(
        'visitor_offline',
        'Le visiteur n\'a pas le musée ouvert en ce moment : impossible de le guider. Demande-lui de rouvrir le site.',
      );
    for (const stream of visit.streams) stream.send('command', command);
    visit.lastActivity = this.now();
  }

  /** Removes expired visits. Returns how many were removed. */
  sweep(): number {
    let removed = 0;
    for (const visit of this.visits.values()) {
      if (this.isExpired(visit)) {
        this.remove(visit);
        removed++;
      }
    }
    return removed;
  }

  /** Closes every real-time channel (server shutdown). */
  closeAll(): void {
    for (const visit of this.visits.values()) for (const stream of visit.streams) stream.close();
  }

  /** A visit with an open tab never expires; otherwise it expires after the TTL without activity. */
  private isExpired(visit: Visit): boolean {
    return visit.streams.size === 0 && this.now() - visit.lastActivity > this.options.ttlMs;
  }

  private remove(visit: Visit): void {
    this.visits.delete(visit.code);
    const count = (this.perIp.get(visit.ip) ?? 1) - 1;
    if (count > 0) this.perIp.set(visit.ip, count);
    else this.perIp.delete(visit.ip);
  }
}

export function generateCode(): string {
  const chars = Array.from({ length: 8 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
  return `${PREFIX}-${chars.slice(0, 4)}-${chars.slice(4)}`;
}

/** "muse 7kq2 x9pd", "7KQ2-X9PD" or "MUSE-7KQ2-X9PD" → "MUSE-7KQ2-X9PD". null if it cannot be a code. */
export function normalizeCode(input: string): string | null {
  let chars = input.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (chars.length === PREFIX.length + 8 && chars.startsWith(PREFIX)) chars = chars.slice(PREFIX.length);
  if (chars.length !== 8 || [...chars].some((c) => !ALPHABET.includes(c))) return null;
  return `${PREFIX}-${chars.slice(0, 4)}-${chars.slice(4)}`;
}
