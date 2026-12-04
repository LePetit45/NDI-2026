// Actions on a live visit. Shared by the MCP tools and the AI guide.
// They only ever affect the visit whose code is given, never the museum content.

import { randomInt } from 'node:crypto';
import type { Museum, MuseumNode } from '../src/data/museum.ts';
import { angleGap } from '../src/data/geometry.ts';
import { positionRef, roomRef, summarize } from './catalog.ts';
import { ServiceError } from './errors.ts';
import type { Angle, Command, VisitStore } from './visits.ts';

export type Context = { museum: Museum; visits: VisitStore };

/** An exhibit counts as "in front of" the visitor within this angle of their view direction. */
const FACING_TOLERANCE = 40;

export function getVisitState({ museum, visits }: Context, code: string) {
  const visit = visits.get(code);
  const { node: nodeId, item: itemId, yaw } = visit.view;
  const node = museum.getNode(nodeId)!;
  // Exhibits the visitor can see: those of the node and those of its room visible from it.
  const here = museum.seenFrom(node.id).map((m) => ({ marker: m, item: museum.getItem(m.item)! }));
  const facing =
    yaw === null
      ? undefined
      : here
          .map((h) => ({ ...h, gap: angleGap(h.marker.yaw, yaw) }))
          .filter((h) => h.gap <= FACING_TOLERANCE)
          .sort((a, b) => a.gap - b.gap)[0];
  const openItem = itemId ? museum.getItem(itemId) : undefined;

  return {
    code: visit.code,
    connected: visits.isConnected(visit),
    room: roomRef(museum.getRoom(node.room)!),
    position: positionRef(node),
    openExhibit: openItem ? summarize(museum, openItem) : null,
    facingExhibit: facing ? summarize(museum, facing.item) : null,
    exhibitsHere: here.map((h) => summarize(museum, h.item)),
    exits: node.links.map((l) => positionRef(museum.getNode(l.to)!)),
    lastActivity: new Date(visit.lastActivity).toISOString(),
  };
}

/** Moves the visitor to a position, a room (its entrance) or an exhibit (facing its showcase). */
export function moveVisitor(ctx: Context, code: string, destination: string) {
  const { museum, visits } = ctx;
  const visit = visits.get(code);
  const target = resolveDestination(museum, destination);
  send(ctx, code, { type: 'move', node: target.node.id, lookAt: target.lookAt });
  visits.report(visit, { node: target.node.id, item: null, yaw: target.lookAt?.yaw ?? null });

  return {
    done: true,
    room: roomRef(museum.getRoom(target.node.room)!),
    position: positionRef(target.node),
    lookingAt: target.itemId ? summarize(museum, museum.getItem(target.itemId)!) : null,
  };
}

/** Opens an exhibit's sheet for the visitor, taking them to its showcase first if needed. */
export function openExhibit(ctx: Context, code: string, itemId: string) {
  const { museum, visits } = ctx;
  const visit = visits.get(code);
  const target = resolveDestination(museum, itemId, 'item');
  const lookAt = target.lookAt!;
  const moved = visit.view.node !== target.node.id;
  send(ctx, code, { type: 'open', item: itemId, node: target.node.id, lookAt });
  visits.report(visit, { node: target.node.id, item: itemId, yaw: lookAt.yaw });

  return { done: true, movedToShowcase: moved, exhibit: summarize(museum, museum.getItem(itemId)!) };
}

/**
 * Plays the hall's slot machine for the visitor: the server draws a themed room at random, the visitor's screen
 * turns to the machine, the lever is pulled, the reels stop on that room and the visitor is taken to its entrance.
 */
export function spinSlotMachine(ctx: Context, code: string, draw: (n: number) => number = randomInt) {
  const { museum, visits } = ctx;
  const visit = visits.get(code);
  const machine = museum.nodes.find((node) => node.slotMachine);
  const rooms = museum.rooms.filter((room) => room.kind === 'theme');
  if (!machine?.slotMachine || rooms.length === 0)
    throw new ServiceError('not_found', "Il n'y a pas de machine à sous dans ce musée.");

  const room = rooms[draw(rooms.length)]!;
  send(ctx, code, { type: 'slot', node: machine.id, lookAt: machine.slotMachine, room: room.id });
  // Where the visitor ends up once the reels have stopped and the countdown is over.
  visits.report(visit, { node: room.entryNode, item: null, yaw: null });

  return {
    done: true,
    machine: positionRef(machine),
    room: roomRef(room),
    note: "Les rouleaux tournent sur l'écran du visiteur : il arrive à l'entrée de cette salle dans quelques secondes.",
  };
}

function send({ visits }: Context, code: string, command: Command): void {
  visits.dispatch(visits.get(code), command);
}

type Destination = { node: MuseumNode; lookAt: Angle | null; itemId: string | null };

function resolveDestination(museum: Museum, id: string, only?: 'item'): Destination {
  if (!only) {
    const node = museum.getNode(id);
    if (node) return { node, lookAt: null, itemId: null };
    const room = museum.getRoom(id);
    if (room) return { node: museum.getNode(room.entryNode)!, lookAt: null, itemId: null };
  }
  const where = museum.locate(id);
  if (where) return { node: where.node, lookAt: { yaw: where.marker.yaw, pitch: where.marker.pitch }, itemId: id };

  throw new ServiceError(
    'not_found',
    only
      ? `Exposition inconnue : "${id}". Utilise search_exhibits pour trouver son identifiant.`
      : `Destination inconnue : "${id}". Donne l'identifiant d'une salle ou d'une position (list_rooms) ou d'une exposition (search_exhibits).`,
  );
}
