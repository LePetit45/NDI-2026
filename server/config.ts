// Server configuration, read from environment variables only (secrets never live in the repo).

import { z } from 'zod';

const int = (fallback: number, min = 1) => z.coerce.number().int().min(min).default(fallback);

const EnvSchema = z.object({
  PORT: int(3000),
  HOST: z.string().default('0.0.0.0'),
  /** Public URL of the site, e.g. https://musee.example.org. Used in logs and docs only. */
  PUBLIC_URL: z.url().optional(),
  /** Number of reverse proxies in front of the server, to read the client IP from X-Forwarded-For. */
  TRUST_PROXY: int(0, 0),
  /** A visit with no open tab expires after this much inactivity. */
  VISIT_TTL_MINUTES: int(120),
  MAX_VISITS: int(5000),
  MAX_VISITS_PER_IP: int(20),
  MAX_STREAMS_PER_IP: int(10),
  MAX_STREAMS_PER_VISIT: int(5),
  /** Requests per minute and per IP. */
  RATE_LIMIT_SITE: int(600),
  RATE_LIMIT_API: int(300),
  RATE_LIMIT_MCP: int(120),
  /** New visits per minute and per IP. */
  RATE_LIMIT_NEW_VISITS: int(10),
});

export type Config = {
  port: number;
  host: string;
  publicUrl: string | undefined;
  trustProxy: number;
  visits: { ttlMs: number; maxVisits: number; maxVisitsPerIp: number; maxStreamsPerVisit: number };
  maxStreamsPerIp: number;
  rateLimits: { site: number; api: number; mcp: number; newVisits: number };
  /** Maximum size of a JSON request body. */
  bodyLimit: string;
};

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  // An empty variable (e.g. `PUBLIC_URL: ${PUBLIC_URL:-}` in compose.yaml) means "not set".
  const set = Object.fromEntries(Object.entries(env).filter(([, value]) => value !== ''));
  const parsed = EnvSchema.safeParse(set);
  if (!parsed.success) {
    const details = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`Invalid environment variables:\n${details}`);
  }
  const e = parsed.data;
  return {
    port: e.PORT,
    host: e.HOST,
    publicUrl: e.PUBLIC_URL,
    trustProxy: e.TRUST_PROXY,
    visits: {
      ttlMs: e.VISIT_TTL_MINUTES * 60_000,
      maxVisits: e.MAX_VISITS,
      maxVisitsPerIp: e.MAX_VISITS_PER_IP,
      maxStreamsPerVisit: e.MAX_STREAMS_PER_VISIT,
    },
    maxStreamsPerIp: e.MAX_STREAMS_PER_IP,
    rateLimits: { site: e.RATE_LIMIT_SITE, api: e.RATE_LIMIT_API, mcp: e.RATE_LIMIT_MCP, newVisits: e.RATE_LIMIT_NEW_VISITS },
    bodyLimit: '32kb',
  };
}
