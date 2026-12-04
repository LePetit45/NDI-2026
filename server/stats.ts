// Home-made audience measurement: anonymous counters only, nothing about the visitor.
// No cookie, no browser storage, no IP, no user agent, no identifier: a page load adds 1 to the day's visits,
// a position reached adds 1 to the day's views of that position. The last views (minute, position) are listed,
// so that anyone can check that a visit was counted. Days older than RETENTION_MONTHS are dropped.
// Saved to a JSON file when one is configured (production volume), in memory otherwise.

import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { z } from 'zod';

/** Maximum retention recommended by the CNIL for audience measurement data. */
export const RETENTION_MONTHS = 25;
/** Last views listed on the statistics page. */
export const RECENT_SIZE = 20;
/** Days are counted in the museum's time zone. */
const TIME_ZONE = 'Europe/Paris';
/** Changes are written to the file at most this often. */
const SAVE_DELAY_MS = 5_000;

const Day = z.object({ visits: z.number().int().min(0), views: z.record(z.string(), z.number().int().min(0)) });
const Saved = z.object({
  since: z.string(),
  days: z.record(z.string(), Day),
  recent: z.array(z.object({ at: z.string(), node: z.string() })),
});
type Data = z.infer<typeof Saved>;

export type StatsOptions = {
  /** JSON file the counters are kept in. Memory only when undefined. */
  file?: string;
  now?: () => Date;
};

export class StatsStore {
  private data: Data;
  private readonly file: string | undefined;
  private readonly now: () => Date;
  private timer: NodeJS.Timeout | undefined;

  constructor(options: StatsOptions = {}) {
    this.file = options.file;
    this.now = options.now ?? (() => new Date());
    this.data = this.load() ?? { since: dayOf(this.now()), days: {}, recent: [] };
    this.prune();
  }

  /** A position was reached; `entry` when it is the first one of a page load (a visit). */
  record(node: string, entry: boolean): void {
    const now = this.now();
    const day = (this.data.days[dayOf(now)] ??= { visits: 0, views: {} });
    if (entry) day.visits++;
    day.views[node] = (day.views[node] ?? 0) + 1;
    this.data.recent = [{ at: minuteOf(now), node }, ...this.data.recent].slice(0, RECENT_SIZE);
    this.prune();
    this.scheduleSave();
  }

  /** Counters by day (most recent first), totals by position, and the last views. */
  summary() {
    const days = Object.entries(this.data.days)
      .sort(([a], [b]) => b.localeCompare(a))
      .map(([date, d]) => ({ date, visits: d.visits, views: sum(Object.values(d.views)) }));
    const byNode: Record<string, number> = {};
    for (const d of Object.values(this.data.days))
      for (const [node, n] of Object.entries(d.views)) byNode[node] = (byNode[node] ?? 0) + n;
    return {
      since: this.data.since,
      today: dayOf(this.now()),
      retentionMonths: RETENTION_MONTHS,
      totals: { visits: sum(days.map((d) => d.visits)), views: sum(days.map((d) => d.views)) },
      days,
      nodes: byNode,
      recent: this.data.recent,
    };
  }

  /** Writes pending changes now (shutdown). */
  flush(): void {
    clearTimeout(this.timer);
    this.timer = undefined;
    this.save();
  }

  private prune(): void {
    const limit = new Date(this.now());
    limit.setMonth(limit.getMonth() - RETENTION_MONTHS);
    const oldest = dayOf(limit);
    for (const date of Object.keys(this.data.days)) if (date < oldest) delete this.data.days[date];
    if (this.data.since < oldest) this.data.since = oldest;
  }

  private load(): Data | undefined {
    if (!this.file) return undefined;
    let text: string;
    try {
      text = readFileSync(this.file, 'utf8');
    } catch {
      return undefined; // No file yet: counting starts now.
    }
    const parsed = Saved.safeParse(JSON.parse(text));
    if (!parsed.success) throw new Error(`Invalid statistics file ${this.file}: ${parsed.error.message}`);
    return parsed.data;
  }

  private scheduleSave(): void {
    if (!this.file || this.timer) return;
    this.timer = setTimeout(() => {
      this.timer = undefined;
      this.save();
    }, SAVE_DELAY_MS);
    this.timer.unref();
  }

  /** Written to a temporary file first, then renamed: a crash never leaves a half-written file. */
  private save(): void {
    if (!this.file) return;
    try {
      mkdirSync(dirname(this.file), { recursive: true });
      writeFileSync(`${this.file}.tmp`, JSON.stringify(this.data));
      renameSync(`${this.file}.tmp`, this.file);
    } catch (error) {
      console.error('statistics: could not save', error);
    }
  }
}

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

/** YYYY-MM-DD in the museum's time zone. */
function dayOf(date: Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
}

/** YYYY-MM-DD HH:MM in the museum's time zone. */
function minuteOf(date: Date): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: TIME_ZONE,
    hourCycle: 'h23',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
  return `${dayOf(date)} ${parts}`;
}
