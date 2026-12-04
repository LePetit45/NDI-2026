# Server

Node.js + TypeScript (run directly by Node, no build step) with Express. One process serves:

| Route | Role |
|---|---|
| `/` | The built site (`dist/`), when it exists |
| `/stats` | Public statistics page (`stats.html`), in the built site |
| `/api/…` | Museum content, live visits and audience counters, for the site |
| `/mcp` | [MCP server](mcp.md) for AI assistants |
| `/api/visits/:code/guide` | [AI guide](guide.md) of the site |

```bash
npm run dev:server   # API + MCP on http://localhost:3000, restarts on change
npm run dev          # site on http://localhost:5173, proxies /api and /mcp to the server
npm test             # server tests (node:test)
npm run build && npm start   # production: site + API + MCP on one port
```

## Modules

| File | Role |
|---|---|
| `server/index.ts` | Entry point: configuration, museum, HTTP server, expiry sweep, graceful shutdown |
| `server/config.ts` | Environment variables |
| `server/museum.ts` | Loads the museum data (`museum.json` + `rooms/<id>.json`) through the data layer |
| `server/catalog.ts` | Read queries (rooms, search, sheet) |
| `server/visits.ts` | Visits in memory: codes, expiry, real-time channels |
| `server/stats.ts` | Anonymous audience counters, saved to `STATS_FILE` |
| `server/tour.ts` | Visit actions (state, move, open a sheet) |
| `server/mcp.ts` | MCP tools, thin wrappers over `catalog.ts` and `tour.ts` |
| `server/guide.ts` | AI guide: chat route, model and tool loop, limits ([guide.md](guide.md)) |
| `server/guide-tools.ts` | The guide's tools: an in-process client of the MCP server, visit code filled in by the server |
| `server/guide-prompt.txt` | System prompt of the guide (personality, facts, safety) |
| `server/openrouter.ts` | Streamed chat completions with tool calls (OpenRouter) |
| `server/api.ts` | HTTP API for the site |
| `server/app.ts` | Express app: routes, rate limits, size limits, errors |

The AI guide is a client of the MCP server, so the guide and external assistants use exactly the same tools, which call `catalog.ts` and `tour.ts`.

## API for the site

Errors are JSON: `{ "error": "<code>", "message": "<French message>" }`.

| Request | Role |
|---|---|
| `GET /api/health` | `{ ok, visits }` |
| `GET /api/museum` | Museum content (link yaws resolved) |
| `POST /api/visits` | Creates a visit: `201 { code, ttlMinutes, view }` |
| `GET /api/visits/:code` | State of a visit (same as `get_visit_state`), `404` if unknown or expired |
| `PUT /api/visits/:code/view` | Reports what the visitor sees: `{ node, item: string \| null, yaw: number \| null }` → `204` |
| `GET /api/visits/:code/events` | Real-time channel (Server-Sent Events) |
| `GET /api/guide` | `{ enabled }`: whether the AI guide is configured |
| `POST /api/visits/:code/guide` | Asks the AI guide; the answer is streamed ([guide.md](guide.md)) |
| `POST /api/stats/hits` | A position was reached: `{ node, entry: boolean }` (`entry` for the first one of a page load) → `204` |
| `GET /api/stats` | Audience counters: totals, by day, by position, last views → shown on `/stats` |

### Visit lifecycle in the browser

Implemented in `src/live/visit.ts`; the orders are carried out by `src/live/remote.ts` and the code is shown by `src/ui/visit-code.ts`.

1. On load, read the code saved in `localStorage`; check it with `GET /api/visits/:code`. If there is none or it answers `404`, create one with `POST /api/visits` and save it.
2. Open `GET /api/visits/:code/events` with `EventSource`. If the connection is refused (`404` after a server restart, `429`…), go back to step 1 after a delay (2 s, doubled up to 30 s). Network drops are retried by `EventSource` itself.
3. On `ready`, then after each move, sheet opening or closing, and when the view settles after a drag, send `PUT /api/visits/:code/view` (debounced, identical views skipped; a `404` goes back to step 1). `yaw` is the view direction in degrees, in the same frame as the marker yaws of the node, so the AI can tell what the visitor is looking at.
4. Execute every `command` event immediately, with the usual transitions, then report the new view. Orders naming an unknown position, or an exhibit not visible from the given position, are ignored; a newer order overtakes an older one still running.

### SSE events

```text
event: ready
data: {"code":"MUSE-7KQ2-X9PD","ttlMinutes":120}

event: command
data: {"type":"move","node":"energie-entree","lookAt":null}

event: command
data: {"type":"move","node":"espace-fond","lookAt":{"yaw":120,"pitch":2}}

event: command
data: {"type":"open","item":"fusion-nif","node":"energie-fond","lookAt":{"yaw":0,"pitch":0}}

event: command
data: {"type":"slot","node":"hall","lookAt":{"yaw":56,"pitch":-2},"room":"espace"}
```

`lookAt` is the direction to face on arrival (the showcase of an exhibit, or the slot machine); `null` means "look in the walking direction". `slot` plays the slot machine seen from `node`: its reels stop on `room`, drawn by the server, then the visitor is taken to that room. A comment line (`: keepalive`) is sent every 25 s to keep proxies from closing the connection.

## Configuration

Environment variables only; all are optional.

| Variable | Default | Role |
|---|---|---|
| `PORT` | `3000` | HTTP port |
| `HOST` | `0.0.0.0` | Listening address |
| `PUBLIC_URL` | | Public URL, shown in logs |
| `TRUST_PROXY` | `0` | Number of reverse proxies in front of the server (to read the client IP from `X-Forwarded-For`). Set to `1` behind the production proxy. |
| `VISIT_TTL_MINUTES` | `120` | A visit with no open tab expires after this inactivity |
| `MAX_VISITS` | `5000` | Active visits, in total |
| `MAX_VISITS_PER_IP` | `20` | Active visits per IP |
| `MAX_STREAMS_PER_IP` | `10` | Open SSE connections per IP |
| `MAX_STREAMS_PER_VISIT` | `5` | Open tabs per visit |
| `RATE_LIMIT_SITE` | `600` | Requests per minute and per IP on the site |
| `RATE_LIMIT_API` | `300` | Same on `/api` |
| `RATE_LIMIT_MCP` | `120` | Same on `/mcp` |
| `RATE_LIMIT_NEW_VISITS` | `10` | Visits created per minute and per IP |
| `OPENROUTER_API_KEY` | | **Secret.** Enables the AI guide; without it the guide is disabled and its button hidden |
| `OPENROUTER_MODEL` | `qwen/qwen3.8-flash` | OpenRouter model of the guide (must support tool calling and have a provider that does not train on the messages, see [guide.md](guide.md#privacy)) |
| `GUIDE_MAX_TOKENS` | `1000` | Longest answer of the guide, per model call |
| `RATE_LIMIT_GUIDE` | `10` | Messages to the guide per minute and per IP |
| `RATE_LIMIT_GUIDE_VISIT` | `6` | Messages to the guide per minute and per visit |

`npm run dev:server` and `npm start` read a `.env` file if there is one (never committed; see `.env.example`).
| `STATS_FILE` | | JSON file of the audience counters. In memory when not set (development). `/app/data/stats.json` in `compose.yaml`, in the `stats` volume |

Visits live in memory: a restart ends them all, and the site then creates a new one.

## Audience measurement

Home-made, so that the site needs no consent banner (CNIL exemption for audience measurement):

- The browser (`src/stats/count.ts`) sends `{ node, entry }` each time a position is reached. No cookie, no browser storage, no identifier.
- The server (`server/stats.ts`) only adds 1 to anonymous counters: visits (page loads) and page views (positions reached) per day and per position, in Paris time. It keeps no IP, no user agent, nothing about the visitor. The per-IP rate limit of `/api` applies, in memory, like on every route.
- The last 20 views (minute, position) are listed on `/stats`, so that anyone can check that a visit was counted.
- Days older than 25 months are dropped.
- `/stats` is public and refreshes every 10 s.
