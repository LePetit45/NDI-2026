// Loads the museum data (museum.json + one file per room): schema check, coherence check,
// then resolved data and lookups.
// No browser or Node API: the site, the server and the MCP tools all go through loadMuseum().

import { bearing } from './geometry.ts';
import {
  MuseumIndexSchema,
  MuseumSchema,
  RoomFileSchema,
  type Item,
  type LinkData,
  type MarkerData,
  type MuseumData,
  type NodeData,
  type RoomData,
} from './schema.ts';
import { checkMuseum, type CheckOptions, type Issue } from './validate.ts';

export type { Item } from './schema.ts';
export type Room = RoomData;
/** A link whose yaw is always known (computed from the plan when omitted in museum.json). */
export type Link = LinkData & { yaw: number };
export type MuseumNode = Omit<NodeData, 'links'> & { links: Link[] };
export type Marker = MarkerData;
export type ItemLocation = { room: Room; node: MuseumNode; marker: Marker };

export type Museum = {
  meta: { title: string; subtitle: string; startNode: string };
  rooms: readonly Room[];
  nodes: readonly MuseumNode[];
  items: readonly Item[];
  /** Non-blocking issues found while loading (shown in dev and by `npm run check:data`). */
  warnings: readonly Issue[];
  getRoom(id: string): Room | undefined;
  getNode(id: string): MuseumNode | undefined;
  getItem(id: string): Item | undefined;
  /** Nodes of a room, in the order of its file. */
  nodesIn(roomId: string): MuseumNode[];
  /** Items exhibited in a room, in visiting order (node order, then marker order). */
  itemsIn(roomId: string): Item[];
  /** Where an item is exhibited. */
  locate(itemId: string): ItemLocation | undefined;
  /** Showcases seen from a node: its own markers, then those of other nodes of its room that are visible from it. */
  seenFrom(nodeId: string): Marker[];
};

export class MuseumDataError extends Error {
  readonly issues: Issue[];
  readonly warnings: Issue[];
  constructor(issues: Issue[], warnings: Issue[] = []) {
    super(`museum data is invalid (${issues.length} error(s)):\n${formatIssues(issues)}`);
    this.name = 'MuseumDataError';
    this.issues = issues;
    this.warnings = warnings;
  }
}

export function formatIssues(issues: readonly Issue[]): string {
  return issues.map((i) => `  - ${i.path}: ${i.message}`).join('\n');
}

/**
 * Validates the raw content of museum.json and of the room files, then builds the museum.
 * `roomFiles` maps a room id (the file name without `.json`) to the content of src/data/rooms/<id>.json.
 * Throws MuseumDataError if anything is invalid.
 */
export function loadMuseum(index: unknown, roomFiles: Readonly<Record<string, unknown>>, options: CheckOptions = {}): Museum {
  const issues: Issue[] = [];

  const parsedIndex = MuseumIndexSchema.safeParse(index);
  if (!parsedIndex.success) issues.push(...schemaIssues('museum.json', index, parsedIndex.error.issues));

  const listed = parsedIndex.success ? parsedIndex.data.rooms : [];
  const seen = new Set<string>();
  listed.forEach((id, i) => {
    if (seen.has(id)) issues.push({ path: `museum.json: rooms[${i}]`, message: `room "${id}" listed twice` });
    else if (!(id in roomFiles)) issues.push({ path: `museum.json: rooms[${i}]`, message: `no file src/data/rooms/${id}.json` });
    seen.add(id);
  });
  if (parsedIndex.success)
    for (const name of Object.keys(roomFiles))
      if (!seen.has(name)) issues.push({ path: `rooms/${name}.json`, message: 'room not listed in museum.json "rooms"' });

  const rooms: MuseumData['rooms'] = [];
  const nodes: MuseumData['nodes'] = [];
  const items: MuseumData['items'] = [];
  for (const name of listed.filter((id, i) => listed.indexOf(id) === i && id in roomFiles)) {
    const file = `rooms/${name}.json`;
    const raw = roomFiles[name];
    const parsed = RoomFileSchema.safeParse(raw);
    if (!parsed.success) {
      issues.push(...schemaIssues(file, raw, parsed.error.issues));
      continue;
    }
    const { $schema: _, nodes: roomNodes, items: roomItems, ...room } = parsed.data;
    if (room.id !== name) issues.push({ path: `${file}: id`, message: `expected "${name}" (the file name)` });
    rooms.push(room);
    nodes.push(...roomNodes.map((node) => ({ ...node, room: room.id })));
    items.push(...roomItems);
  }

  if (issues.length > 0 || !parsedIndex.success) throw new MuseumDataError(issues);
  return buildMuseum({ meta: parsedIndex.data.meta, rooms, nodes, items }, options);
}

/** Validates an already assembled museum (MuseumSchema shape) and builds it. Throws MuseumDataError if it is invalid. */
export function createMuseum(raw: unknown, options: CheckOptions = {}): Museum {
  const parsed = MuseumSchema.safeParse(raw);
  if (!parsed.success) throw new MuseumDataError(schemaIssues('', raw, parsed.error.issues));
  return buildMuseum(parsed.data, options);
}

function buildMuseum(data: MuseumData, options: CheckOptions): Museum {
  const report = checkMuseum(data, options);
  if (report.errors.length > 0) throw new MuseumDataError(report.errors, report.warnings);

  const plans = new Map(data.nodes.map((n) => [n.id, n.plan]));
  const nodes: MuseumNode[] = data.nodes.map((node) => ({
    ...node,
    links: node.links.map((link) => ({ ...link, yaw: link.yaw ?? bearing(node.plan, plans.get(link.to)!) })),
  }));

  const roomsById = new Map(data.rooms.map((r) => [r.id, r]));
  const nodesById = new Map(nodes.map((n) => [n.id, n]));
  const itemsById = new Map(data.items.map((i) => [i.id, i]));
  const locations = new Map<string, ItemLocation>();
  for (const node of nodes)
    for (const marker of node.markers)
      locations.set(marker.item, { room: roomsById.get(node.room)!, node, marker });

  const nodesIn = (roomId: string) => nodes.filter((n) => n.room === roomId);

  return {
    meta: data.meta,
    rooms: data.rooms,
    nodes,
    items: data.items,
    warnings: report.warnings,
    getRoom: (id) => roomsById.get(id),
    getNode: (id) => nodesById.get(id),
    getItem: (id) => itemsById.get(id),
    nodesIn,
    itemsIn: (roomId) => nodesIn(roomId).flatMap((n) => n.markers.map((m) => itemsById.get(m.item)!)),
    locate: (itemId) => locations.get(itemId),
    seenFrom: (nodeId) => {
      const node = nodesById.get(nodeId);
      return node ? [...node.markers, ...node.visible] : [];
    },
  };
}

function schemaIssues(
  file: string,
  raw: unknown,
  issues: readonly { path: readonly PropertyKey[]; message: string }[],
): Issue[] {
  return issues.map((i) => ({ path: file ? `${file}: ${issuePath(raw, i.path)}` : issuePath(raw, i.path), message: i.message }));
}

/** Readable path of a schema issue: `nodes[energie-entree].links[0]` rather than `nodes.3.links.0`. */
function issuePath(raw: unknown, path: readonly PropertyKey[]): string {
  let out = '';
  let value: unknown = raw;
  for (const key of path) {
    const entry = (value as Record<PropertyKey, unknown> | undefined)?.[key];
    const id = (entry as { id?: unknown } | undefined)?.id;
    if (typeof key === 'number') out += typeof id === 'string' && id ? `[${id}]` : `[${key}]`;
    else out += out ? `.${String(key)}` : String(key);
    value = entry;
  }
  return out || '(root)';
}
