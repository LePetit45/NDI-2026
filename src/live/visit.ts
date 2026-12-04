// Live visit (spec § 5.4): the browser side of the visit API (docs/server.md).
// Keeps a visit code, holds the real-time channel (SSE) that brings the orders of an AI,
// and reports what the visitor sees so that the AI can comment on it.

/** What the visitor sees, as reported to the server. */
export type View = { node: string; item: string | null; yaw: number | null };

export type Angle = { yaw: number; pitch: number };

/** Orders sent by the server (MCP tools, AI guide). Same shape as `Command` in `server/visits.ts`. */
export type Command =
  | { type: 'move'; node: string; lookAt: Angle | null }
  | { type: 'open'; item: string; node: string; lookAt: Angle }
  | { type: 'slot'; node: string; lookAt: Angle; room: string };

/** `connecting`: no usable visit yet. `live`: the channel is open, an AI can drive the visit. `offline`: retrying. */
export type LiveStatus = 'connecting' | 'live' | 'offline';

export type LiveVisitOptions = {
  /** What the visitor sees now. */
  view: () => View;
  /** An order to carry out at once, with the usual transitions. */
  onCommand: (command: Command) => void;
  /** The visit code is known, or changed (expired visit, server restart). */
  onCode: (code: string) => void;
  onStatus?: (status: LiveStatus) => void;
};

export type LiveVisit = ReturnType<typeof createLiveVisit>;

const STORAGE_KEY = 'musee.visit';
/** Visit code format, as made by the server (`server/visits.ts`): MUSE-XXXX-XXXX over this alphabet. */
const CODE_PREFIX = 'MUSE';
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const CODE_FORMAT = /^MUSE-[A-HJKMNP-Z2-9]{4}-[A-HJKMNP-Z2-9]{4}$/;
/** Wait after the last change before reporting the view (ms). */
const REPORT_DELAY_MS = 400;
/** Retry delays after a failure: doubled each time, up to the maximum (ms). */
const RETRY_MIN_MS = 2_000;
const RETRY_MAX_MS = 30_000;

/** Thrown when the server does not know the visit (expired, or server restarted). */
class VisitLost extends Error {}

export function createLiveVisit({ view, onCommand, onCode, onStatus }: LiveVisitOptions) {
  let code: string | null = null;
  let events: EventSource | null = null;
  let retryMs = RETRY_MIN_MS;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let reportTimer: ReturnType<typeof setTimeout> | undefined;
  /** Last view the server has, to skip identical reports. */
  let reported = '';
  let status: LiveStatus | null = null;
  /** Running connect(), so that concurrent failures start a single one. */
  let connecting: Promise<void> | null = null;

  function setStatus(next: LiveStatus) {
    if (next === status) return;
    status = next;
    onStatus?.(next);
  }

  /** Reuses the visit saved in the browser if the server still has it, else creates one. */
  function connect(): Promise<void> {
    connecting ??= open().finally(() => (connecting = null));
    return connecting;
  }

  async function open() {
    clearTimeout(retryTimer);
    events?.close();
    events = null;
    try {
      const saved = readSaved();
      const next = (saved && (await exists(saved)) ? saved : null) ?? (await create());
      if (next !== code) {
        code = next;
        save(next);
        onCode(next);
      }
      reported = '';
      listen(next);
    } catch (error) {
      console.warn('live visit:', error);
      retry();
    }
  }

  function retry() {
    setStatus('offline');
    clearTimeout(retryTimer);
    retryTimer = setTimeout(() => void connect(), retryMs);
    retryMs = Math.min(retryMs * 2, RETRY_MAX_MS);
  }

  function listen(visitCode: string) {
    const source = new EventSource(`/api/visits/${encodeURIComponent(visitCode)}/events`);
    events = source;
    source.addEventListener('ready', () => {
      retryMs = RETRY_MIN_MS;
      setStatus('live');
      report({ now: true });
    });
    source.addEventListener('command', (event) => {
      const command = parseCommand((event as MessageEvent<string>).data);
      if (command) onCommand(command);
    });
    source.addEventListener('error', () => {
      if (events !== source) return;
      // CONNECTING: the browser reconnects by itself (network drop).
      // CLOSED: refused (unknown visit after a restart, too many tabs…): check the visit again, later.
      if (source.readyState === EventSource.CLOSED) {
        source.close();
        events = null;
        retry();
      } else setStatus('offline');
    });
  }

  /** Reports the view to the server, after a short delay so that a drag or a series of moves sends one request. */
  function report({ now = false } = {}) {
    clearTimeout(reportTimer);
    if (now) void send();
    else reportTimer = setTimeout(() => void send(), REPORT_DELAY_MS);
  }

  async function send() {
    if (!code || status !== 'live') return;
    const body = JSON.stringify(view());
    if (body === reported) return;
    try {
      const response = await fetch(`/api/visits/${encodeURIComponent(code)}/view`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body,
      });
      if (response.status === 404) throw new VisitLost();
      if (response.ok) reported = body;
    } catch (error) {
      if (error instanceof VisitLost) void connect();
    }
  }

  void connect();

  return {
    report,
    /** Current visit code, or null until the server gave one. */
    code: () => code,
  };
}

async function exists(code: string): Promise<boolean> {
  const response = await fetch(`/api/visits/${encodeURIComponent(code)}`);
  if (response.ok) return true;
  if (response.status === 404) return false;
  throw new Error(`visit check failed (${response.status})`);
}

async function create(): Promise<string> {
  const response = await fetch('/api/visits', { method: 'POST' });
  if (!response.ok) throw new Error(`visit creation failed (${response.status})`);
  const code = asVisitCode(((await response.json()) as { code?: unknown }).code);
  if (!code) throw new Error('visit creation returned an invalid code');
  return code;
}

/**
 * A well-formed visit code, else null. Codes come from the browser storage and from the server, and go into URLs
 * and the storage: only this exact format may get through. The code is rebuilt from the alphabet, so that what
 * is returned never is the untrusted string itself.
 */
function asVisitCode(value: unknown): string | null {
  if (typeof value !== 'string' || !CODE_FORMAT.test(value)) return null;
  const chars = [...value.slice(CODE_PREFIX.length + 1).replace('-', '')].map((c) => CODE_ALPHABET[CODE_ALPHABET.indexOf(c)]);
  return `${CODE_PREFIX}-${chars.slice(0, 4).join('')}-${chars.slice(4).join('')}`;
}

function readSaved(): string | null {
  try {
    return asVisitCode(localStorage.getItem(STORAGE_KEY));
  } catch {
    return null; // Storage disabled: a new visit on each load.
  }
}

function save(code: string) {
  try {
    localStorage.setItem(STORAGE_KEY, code);
  } catch {
    // Storage disabled: nothing to keep.
  }
}

const isAngle = (value: unknown): value is Angle =>
  typeof value === 'object' &&
  value !== null &&
  Number.isFinite((value as Angle).yaw) &&
  Number.isFinite((value as Angle).pitch);

/** Checks the shape of an order; ids are checked against the museum by the caller. */
function parseCommand(data: string): Command | null {
  try {
    const command = JSON.parse(data) as Partial<Command> & Record<string, unknown>;
    if (command.type === 'move' && typeof command.node === 'string' && (command.lookAt === null || isAngle(command.lookAt)))
      return { type: 'move', node: command.node, lookAt: command.lookAt };
    if (command.type === 'open' && typeof command.item === 'string' && typeof command.node === 'string' && isAngle(command.lookAt))
      return { type: 'open', item: command.item, node: command.node, lookAt: command.lookAt };
    if (command.type === 'slot' && typeof command.node === 'string' && typeof command.room === 'string' && isAngle(command.lookAt))
      return { type: 'slot', node: command.node, lookAt: command.lookAt, room: command.room };
  } catch {
    // Not JSON: ignored.
  }
  console.warn('live visit: unknown command', data);
  return null;
}
