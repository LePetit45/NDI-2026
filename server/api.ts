// HTTP API used by the site: museum content, visit creation, view reports, the real-time channel (SSE)
// and the anonymous audience counters.

import { Router, type Request, type Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { Id } from '../src/data/schema.ts';
import { ServiceError } from './errors.ts';
import { museumPayload } from './museum.ts';
import type { StatsStore } from './stats.ts';
import { getVisitState, type Context } from './tour.ts';
import type { Stream } from './visits.ts';

export type ApiOptions = { maxStreamsPerIp: number; newVisitsPerMinute: number; stats: StatsStore };

/** SSE comment sent regularly so that proxies keep the connection open. */
const KEEPALIVE_MS = 25_000;

const ViewReport = z.strictObject({
  node: Id,
  item: Id.nullable().default(null),
  yaw: z.number().min(-180).max(180).nullable().default(null),
});

/** A position reached in the tour; `entry` for the first one of a page load. Nothing else is sent. */
const Hit = z.strictObject({ node: Id, entry: z.boolean().default(false) });

export const clientIp = (req: Request): string => req.ip ?? req.socket.remoteAddress ?? 'unknown';

export function apiRouter(ctx: Context, options: ApiOptions): Router {
  const { museum, visits } = ctx;
  const router = Router();
  const payload = museumPayload(museum);
  const streamsPerIp = new Map<string, number>();

  router.get('/health', (_req, res) => {
    res.json({ ok: true, visits: visits.size });
  });

  router.get('/museum', (_req, res) => {
    res.set('Cache-Control', 'no-cache').json(payload);
  });

  // Audience measurement (no cookie, no identifier, no IP kept): see server/stats.ts.
  router.post('/stats/hits', (req, res) => {
    const hit = Hit.parse(req.body ?? {});
    if (!museum.getNode(hit.node)) throw new ServiceError('invalid_input', `Position inconnue : "${hit.node}".`);
    options.stats.record(hit.node, hit.entry);
    res.status(204).end();
  });

  router.get('/stats', (_req, res) => {
    const summary = options.stats.summary();
    const names = Object.fromEntries(
      museum.nodes.map((n) => [n.id, { room: museum.getRoom(n.room)!.name, name: n.name }]),
    );
    res.set('Cache-Control', 'no-store').json({ ...summary, positions: names });
  });

  router.post(
    '/visits',
    rateLimit({ windowMs: 60_000, limit: options.newVisitsPerMinute, standardHeaders: 'draft-8', legacyHeaders: false, handler: tooManyRequests }),
    (req, res) => {
      const visit = visits.create(clientIp(req), museum.meta.startNode);
      res.status(201).json({ code: visit.code, ttlMinutes: visits.ttlMinutes, view: visit.view });
    },
  );

  router.get('/visits/:code', (req, res) => {
    res.json(getVisitState(ctx, req.params.code));
  });

  router.put('/visits/:code/view', (req, res) => {
    const visit = visits.get(req.params.code);
    const view = ViewReport.parse(req.body ?? {});
    const node = museum.getNode(view.node);
    if (!node) throw new ServiceError('invalid_input', `Position inconnue : "${view.node}".`);
    if (view.item && !museum.seenFrom(node.id).some((m) => m.item === view.item))
      throw new ServiceError('invalid_input', `L'exposition "${view.item}" n'est pas visible depuis la position "${node.id}".`);
    visits.report(visit, view);
    res.status(204).end();
  });

  router.get('/visits/:code/events', (req, res) => {
    const visit = visits.get(req.params.code);
    const ip = clientIp(req);
    const open = streamsPerIp.get(ip) ?? 0;
    if (open >= options.maxStreamsPerIp)
      throw new ServiceError('too_many_streams', 'Trop de connexions temps réel ouvertes depuis cette adresse.');

    const stream: Stream = {
      send: (event, data) => res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`),
      close: () => res.end(),
    };
    const detach = visits.attach(visit, stream);
    streamsPerIp.set(ip, open + 1);

    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    stream.send('ready', { code: visit.code, ttlMinutes: visits.ttlMinutes });
    const keepalive = setInterval(() => res.write(': keepalive\n\n'), KEEPALIVE_MS);

    req.on('close', () => {
      clearInterval(keepalive);
      detach();
      const left = (streamsPerIp.get(ip) ?? 1) - 1;
      if (left > 0) streamsPerIp.set(ip, left);
      else streamsPerIp.delete(ip);
    });
  });

  return router;
}

export function tooManyRequests(_req: Request, res: Response): void {
  res.status(429).json({ error: 'rate_limited', message: 'Trop de requêtes. Patiente un instant avant de réessayer.' });
}
