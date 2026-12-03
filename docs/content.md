# Museum content guide

How the content of the museum is organised and how to add to it. This page is the contract between whoever **writes the content** (rooms, exhibits) and whoever **builds the app** (data layer, viewer, server, MCP).

Everything lives in one file, `src/data/museum.json`, the single source of truth (see [spec §6](spec.md)). Nothing about rooms, positions or exhibits is hardcoded anywhere else. The museum text itself is in **French**; ids, field names and this guide are in English.

## 1. Rooms

The spec ([§3.1](spec.md)) fixes the layout: one **hall** that serves **six themed rooms** of equal rank. The scopes below are a starting proposal, to be confirmed by the team in review.

| Room id | Name | Scope (proposal) | Status |
|---|---|---|---|
| `hall` | Hall d'accueil | Start of the visit, one exit per room. Holds no exhibit, or a single welcome one. | to define |
| `historique` | Historique | Role still open (spec Q2). | **blocked on Q2** |
| `ville` | Ville | Cities and everyday life: mobility, housing, infrastructure. | to define |
| `energie` | Énergie | Producing, storing and sharing energy. | to define |
| `ia` | IA | Artificial intelligence, computing, robotics. | to define |
| `espace` | Espace | Space exploration, observation, living off Earth. | to define |
| `sport` | Sport | Performance, equipment, events. | to define |

Each room needs, in `rooms`:

| Field | Rule |
|---|---|
| `id` | Lowercase ASCII slug, unique, never changed once published (it ends up in URLs and in MCP calls). |
| `name` | Display name, French. |
| `tagline` | One short sentence shown when entering the room, French. |
| `color` | Accent colour (CSS). Museum look: muted, no neon (spec §4.2). One per room. |
| `kind` | `"hub"` for the hall, `"salle"` for a themed room. |

## 2. Positions (nodes)

A position is one 360° viewpoint, stored in `nodes`. On average 3 per room, ~19 in total with the hall; a room may have more or fewer.

| Field | Rule |
|---|---|
| `id` | `<room-id>-<slug>`, e.g. `energie-entree`. The hall's only position is `hall`. Unique, stable, shown in the URL (`/#energie-entree`). |
| `room` | id of an existing room. |
| `name` | Name of the viewpoint, French, shown in tooltips and on the plan. |
| `panorama` | `null` until the real image exists (a generated placeholder is shown), then `"/panoramas/<id>.webp"`. |
| `plan` | `{ "x": 0-100, "y": 0-100 }` on the plan. `x` to the right, `y` downward. |
| `links` | Doors to other positions, see below. |
| `markers` | Exhibit showcases visible from this position. |

Graph rules:

- Every link needs the **return link** in the target node.
- A node never links to itself, and links to a given target once.
- The graph is not a line: the visitor picks a path, and rooms may connect directly to each other.
- The hall's links are one per room, plus any extra the team wants.

## 3. Exhibits (items)

An exhibit is a record in `items`, shown on a card when its showcase is clicked.

| Field | Required | Rule |
|---|---|---|
| `id` | yes | Lowercase slug, unique, stable. |
| `title` | yes | Short title, French. |
| `year` | yes | Integer between 2006 and 2046. |
| `authors` | yes | People or organisation behind it. |
| `summary` | yes | 2-3 sentences. |
| `anecdote` | yes | 1-2 sentences ("Le saviez-vous ?"). |
| `image` | no | `null` until a visual exists. Path under `/images/`. |
| `source` | yes | `"reel"` or `"fiction"`. Internal, never displayed, but read by the AI guide. |

Rules:

- **Real vs fiction.** `reel` means a verified fact from **2006-2026**, reviewed by a human who checked the sources. `fiction` means an invented item from **2027-2046**. A fictional invention must never be presented as a real fact, in the exhibit or anywhere else.
- **Placement.** An exhibit sits in **one** room, at **one** showcase: exactly one marker in `nodes` points to it. An exhibit without a marker is invisible; two markers mean it is shown twice.
- Texts and visuals may be drafted with AI; facts must be proofread.

## 4. Angles

All angles are in **degrees**.

- `yaw` is the direction **on the plan**: `0` points to the top of the plan, positive values turn **clockwise** (90 = right, 180 = bottom, -90 = left). Every panorama is rendered with the same orientation, so after a move the visitor keeps looking in the direction they walked.
- `pitch` is `0` at the horizon, positive looking up. Conventional values: `-5` for links (door at the end of the room), about `4` for showcases.

A link's `yaw` can be computed from the plan coordinates of both nodes:

```
yaw = atan2(dx, -dy) in degrees,  dx = target.x - node.x,  dy = target.y - node.y
```

Example: from the hall (50, 50) to a node at (38, 66), `dx = -12`, `dy = 16`, so `yaw ≈ -143°`. Use it as a first value, then adjust once the real panorama exists.

## 5. How to add content

**An exhibit**

1. Pick the room and the position where it will be shown (add a position first if needed).
2. Add the record to `items`.
3. Add a marker `{ "item": "<id>", "yaw": …, "pitch": … }` to that node's `markers`.

**A position**

1. Add the node to `nodes` with its `room`, `plan` and `panorama: null`.
2. Add its `links` and the **return link** in each target node.
3. Add its showcases (`markers`) if any.

**A room**

1. Add it to `rooms`, then its first position (`<room-id>-entree`).
2. Link that position to the hall, and the hall back to it.

Open a PR into `dev` with a `feat(content): …` commit (e.g. `feat(content): add energie room`). The reviewer checks the rules above; once the data layer lands, the same rules are enforced automatically at startup and in CI.

## 6. Content checklist per room

To be filled by the team (spec Q1: exhibits and counts per room).

| Room | Positions | Exhibits (real / fiction) | Owner | Status |
|---|---|---|---|---|
| `hall` | 1 | n/a | | to define |
| `historique` | | | | blocked on Q2 |
| `ville` | | | | to define |
| `energie` | | | | to define |
| `ia` | | | | to define |
| `espace` | | | | to define |
| `sport` | | | | to define |

## 7. Differences with the POC

The `poc` branch holds a working sample that this guide supersedes:

- Its rooms (Énergie, Santé, Intelligences, Espace, Planète) do not match the spec's six. Its exhibits can be reused where a room fits (e.g. Énergie, Espace), and its `museum.json` is the reference for the JSON shape.
- Its `capsule-2006` entry is a "collection insolite", which is out of scope ([spec §9](spec.md)).
- Its start node is `rotonde`, the spec's is `hall`.
- Field values such as `kind: "salle"` and `source: "reel"` stay in French for now, as in the POC and in the spec's example.
