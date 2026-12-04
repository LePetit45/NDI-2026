# MCP server

The museum exposes an [MCP](https://modelcontextprotocol.io/) server, so any AI assistant can explore it and **drive a live visit** on a visitor's screen.

- Endpoint: `https://musee.rfcorp.fr/mcp` (local: `http://localhost:3000/mcp`)
- Transport: Streamable HTTP, stateless, `POST` only
- No authentication: reading the museum is open to everyone, like the site. Acting on a visit requires its **visit code**, shown at the top left of the site (`MUSE-XXXX-XXXX`), with a copy button and a help popover that also gives the MCP URL.
- Rate limited per IP (`RATE_LIMIT_MCP`, 120 requests/minute by default).

## Connect an assistant

The examples below use the public museum, `https://musee.rfcorp.fr`. To test against a local server, use `http://localhost:3000` instead (`npm run dev:server`).

### Claude (claude.ai, desktop)

*Settings → Connectors → Add custom connector*, then paste `https://musee.rfcorp.fr/mcp`. Claude needs a public HTTPS URL: a local server is not reachable from claude.ai.

### Claude Code

```bash
claude mcp add --transport http musee https://musee.rfcorp.fr/mcp
```

### Cursor

In `~/.cursor/mcp.json` (or `.cursor/mcp.json` in a project):

```json
{
  "mcpServers": {
    "musee": { "url": "https://musee.rfcorp.fr/mcp" }
  }
}
```

### MCP Inspector

```bash
npx @modelcontextprotocol/inspector
```

Choose the *Streamable HTTP* transport and the URL `http://localhost:3000/mcp`, then *Connect*.

## Tools

Names are in English (MCP convention); descriptions and results are in French, as they are read by the AI.

| Tool | Kind | Parameters | Result |
|---|---|---|---|
| `list_rooms` | read | none | Rooms with their tagline, positions and number of exhibits |
| `search_exhibits` | read | `text`, `room` (id or name), `yearMin`, `yearMax`, `limit`: all optional | Matching exhibits (id, title, year, source, room, position) and the total count |
| `get_exhibit` | read | `id` | Full sheet: authors, summary, anecdote, source, room, position, showcase angle |
| `get_visit_state` | read | `code` | Where the visitor is, the open sheet, the exhibit in front of them, exhibits here, exits, whether the site is open |
| `move_visitor` | **action** | `code`, `destination` (room, position or exhibit id) | Moves the visitor live; an exhibit puts them in front of its showcase |
| `open_exhibit` | **action** | `code`, `id` | Opens a sheet for the visitor, taking them to its showcase first |
| `spin_slot_machine` | **action** | `code` | Plays the hall's slot machine for the visitor: the server draws a themed room at random, the visitor's screen turns to the machine, the lever is pulled, the reels stop on that room and the visitor is taken to its entrance. Returns the room drawn |

Each exhibit (one picture and a text) has a `source`: `reel` (2006-2026, facts checked by a human) or `fiction` (2027-2046, imagined). The server instructions ask the AI never to present fiction as a real fact.

Actions fail with a clear message when the code is unknown or expired, or when the visitor has no tab open on the museum.

## Try it

Open the site, copy your visit code, then ask your assistant:

- « Quelles expositions de la salle Espace datent d'après 2030 ? »
- « Emmène-moi voir la plus ancienne exposition de la salle Énergie. Mon code de visite est MUSE-XXXX-XXXX. »
- « Qu'est-ce que je regarde, là ? » (with the code)
- « Fais-moi la visite guidée, salle après salle, en ouvrant une fiche dans chacune. »

## Security

- Tools never modify the museum content: actions only affect the visit whose code is given.
- Codes are random (8 characters out of 31, about 40 bits), expire after `VISIT_TTL_MINUTES` without an open tab, and every route is rate limited per IP.
- All parameters are validated by schema, ids must exist, texts have a maximum length, request bodies are limited to 32 KB.

See [`server.md`](server.md) for the HTTP API used by the site and the configuration.
