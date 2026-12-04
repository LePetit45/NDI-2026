// Coherence checks on museum.json, after the schema check.
// Pure function, no browser or Node API: shared by the site, the server and the CI.

import { angleGap, bearing } from './geometry.ts';
import { LAST_REAL_YEAR, type MuseumData } from './schema.ts';

export type Issue = { path: string; message: string };
export type Report = { errors: Issue[]; warnings: Issue[] };

export type CheckOptions = {
  /** Tells whether a public file (e.g. "/panoramas/hall.webp") exists. File checks are skipped without it. */
  fileExists?: (publicPath: string) => boolean;
};

/** Beyond this gap between a link's yaw and the direction of its target on the plan, warn. */
export const LINK_YAW_TOLERANCE = 20;

export function checkMuseum(m: MuseumData, options: CheckOptions = {}): Report {
  const errors: Issue[] = [];
  const warnings: Issue[] = [];
  const error = (path: string, message: string) => errors.push({ path, message });
  const warn = (path: string, message: string) => warnings.push({ path, message });

  const rooms = indexById(m.rooms, 'rooms', error);
  const nodes = indexById(m.nodes, 'nodes', error);
  const items = indexById(m.items, 'items', error);

  if (!nodes.has(m.meta.startNode)) error('meta.startNode', `unknown node "${m.meta.startNode}"`);

  for (const room of m.rooms) {
    const entry = nodes.get(room.entryNode);
    if (!entry) error(`rooms[${room.id}].entryNode`, `unknown node "${room.entryNode}"`);
    else if (entry.room !== room.id)
      error(`rooms[${room.id}].entryNode`, `node "${entry.id}" belongs to room "${entry.room}"`);
  }

  const placements = new Map<string, string[]>();

  for (const node of m.nodes) {
    const at = `nodes[${node.id}]`;
    if (!rooms.has(node.room)) error(`${at}.room`, `unknown room "${node.room}"`);

    const targets = new Set<string>();
    node.links.forEach((link, i) => {
      const path = `${at}.links[${i}]`;
      if (link.to === node.id) return error(path, 'links to itself');
      if (targets.has(link.to)) return error(path, `duplicate link to "${link.to}"`);
      targets.add(link.to);

      const target = nodes.get(link.to);
      if (!target) return error(path, `unknown node "${link.to}"`);
      if (!target.links.some((l) => l.to === node.id)) error(path, `no link back from "${link.to}"`);

      // A real panorama has its own orientation: its angles are measured on the image, not on the plan.
      if (link.yaw !== undefined && node.panorama === null) {
        const expected = bearing(node.plan, target.plan);
        if (angleGap(link.yaw, expected) > LINK_YAW_TOLERANCE)
          warn(path, `yaw ${link.yaw}° but "${link.to}" is at ${Math.round(expected)}° on the plan`);
      }
    });

    const shown = new Set<string>();
    node.markers.forEach((marker, i) => {
      const path = `${at}.markers[${i}]`;
      if (!items.has(marker.item)) return error(path, `unknown item "${marker.item}"`);
      if (shown.has(marker.item)) return error(path, `item "${marker.item}" shown twice in this node`);
      shown.add(marker.item);
      placements.set(marker.item, [...(placements.get(marker.item) ?? []), node.id]);
    });

    if (node.panorama && options.fileExists && !options.fileExists(node.panorama))
      error(`${at}.panorama`, `file not found: public${node.panorama}`);
  }

  // Showcases seen from another node: exhibited in another node of the same room, once per node.
  for (const node of m.nodes) {
    const shown = new Set(node.markers.map((marker) => marker.item));
    node.visible.forEach((sight, i) => {
      const path = `nodes[${node.id}].visible[${i}]`;
      if (!items.has(sight.item)) return error(path, `unknown item "${sight.item}"`);
      if (shown.has(sight.item)) return error(path, `item "${sight.item}" shown twice in this node`);
      shown.add(sight.item);
      const home = nodes.get(placements.get(sight.item)?.[0] ?? '');
      if (home && home.room !== node.room)
        error(path, `item "${sight.item}" is exhibited in room "${home.room}", not in this room`);
    });
  }

  for (const item of m.items) {
    const at = `items[${item.id}]`;
    const where = placements.get(item.id) ?? [];
    if (where.length === 0) error(at, 'not exhibited in any node');
    if (where.length > 1) error(at, `exhibited more than once (${where.join(', ')})`);

    const expected = item.year <= LAST_REAL_YEAR ? 'reel' : 'fiction';
    if (item.source !== expected)
      error(`${at}.source`, `year ${item.year} requires source "${expected}" (real up to ${LAST_REAL_YEAR}, fiction after)`);

    if (item.image && options.fileExists && !options.fileExists(item.image))
      error(`${at}.image`, `file not found: public${item.image}`);
  }

  if (nodes.has(m.meta.startNode)) {
    const reached = reachableFrom(m.meta.startNode, nodes);
    for (const node of m.nodes)
      if (!reached.has(node.id)) error(`nodes[${node.id}]`, `not reachable from "${m.meta.startNode}"`);
  }

  for (const room of m.rooms) {
    if (room.kind !== 'theme') continue;
    const exhibits = m.nodes.filter((n) => n.room === room.id).reduce((sum, n) => sum + n.markers.length, 0);
    if (exhibits === 0) warn(`rooms[${room.id}]`, 'no item exhibited yet');
  }

  return { errors, warnings };
}

function indexById<T extends { id: string }>(
  list: T[],
  name: string,
  error: (path: string, message: string) => void,
): Map<string, T> {
  const index = new Map<string, T>();
  for (const entry of list) {
    if (index.has(entry.id)) error(`${name}[${entry.id}]`, 'duplicate id');
    else index.set(entry.id, entry);
  }
  return index;
}

function reachableFrom(start: string, nodes: Map<string, MuseumData['nodes'][number]>): Set<string> {
  const seen = new Set([start]);
  const queue = [start];
  while (queue.length > 0) {
    for (const link of nodes.get(queue.shift()!)?.links ?? []) {
      if (!seen.has(link.to)) {
        seen.add(link.to);
        queue.push(link.to);
      }
    }
  }
  return seen;
}
