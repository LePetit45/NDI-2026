# AI guide

The chat of the site (spec V12, § 5.3). A **Guide** button next to the visit code opens it; the guide only speaks when spoken to.

## How it works

```text
Browser (src/ui/chat.ts)
  │  POST /api/visits/:code/guide { messages }   ← whole conversation, kept in localStorage
  ▼
server/guide.ts ── OpenRouter (server/openrouter.ts), streamed, with tools
  │  tool calls
  ▼
server/guide-tools.ts ── in-process MCP client ──► server/mcp.ts (same tools as external assistants)
                                                     │ move_visitor / open_exhibit
                                                     ▼
                                          visit's SSE channel → the browser moves (src/live/remote.ts)
```

- The guide is a **client of the museum's MCP server**, connected in process: whatever the guide can do, an external assistant can do, and the other way round.
- **Visit code**: the `code` parameter is removed from the tools the model sees and filled in by the server with the visit of the chat. The model cannot act on another visit, whatever it writes.
- **Prompt**: [`server/guide-prompt.txt`](../server/guide-prompt.txt) (personality, real vs imagined exhibits, safety). Each request also gets the current state of the visit (room, position, exhibit in front of the visitor), so "what am I looking at?" needs no tool call.
- **Rounds**: the model may call tools up to 4 times per answer; the 5th call must answer in text.
- **No storage**: the server keeps no conversation. The browser keeps the last 40 messages and sends the last 20; the server keeps at most 16,000 characters of them.

## Request and answer

```http
POST /api/visits/MUSE-7KQ2-X9PD/guide
Content-Type: application/json

{ "messages": [ { "role": "user", "content": "Emmène-moi voir une réussite de l'espace" } ] }
```

`messages`: `user` (≤ 1,000 characters) and `assistant` (≤ 4,000) messages, the last one from the visitor.
Errors before the answer starts are JSON (`400`, `404` unknown visit, `409` an answer is already running for this visit, `429`, `503` guide disabled).

The answer is a Server-Sent Events stream:

```text
event: action
data: {"tool":"move_visitor"}

event: text
data: {"text":"Te voilà dans la salle Espace !"}

event: done
data: {}
```

`error` (`{ "message" }`, French, for the visitor) replaces `done` when the answer stops. Closing the request stops the model.

## Limits

| Limit | Value |
|---|---|
| Messages per minute | `RATE_LIMIT_GUIDE` per IP (10), `RATE_LIMIT_GUIDE_VISIT` per visit (6) |
| Answers at once | 1 per visit |
| Answer length | `GUIDE_MAX_TOKENS` per model call (700) |
| Answer time | 90 s |
| Tool result sent to the model | 12,000 characters |

Also set a **spending limit on the OpenRouter key** (spec § 5.5).

## Configuration

`OPENROUTER_API_KEY` enables the guide (without it, `GET /api/guide` answers `{ "enabled": false }` and the button stays hidden). `OPENROUTER_MODEL` picks the model, `anthropic/claude-haiku-5.5` by default: fast, cheap and good at tool calling. The final choice is open question Q4 of the spec.

Locally, put the key in `.env` (never committed): `npm run dev:server` reads it.

## Tests

`server/guide.test.ts` runs the guide end to end with a scripted model in place of OpenRouter (tools, visit code, streaming, limits); `server/openrouter.test.ts` checks the parsing of OpenRouter's stream.
