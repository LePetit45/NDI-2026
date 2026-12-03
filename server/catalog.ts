// Read-only queries on the museum content. Shared by the MCP tools and the AI guide.
// Results are plain JSON objects meant to be read by an AI: rooms, positions (nodes) and exhibits (items).

import type { Item, Museum, MuseumNode, Room } from '../src/data/museum.ts';
import { MUSEUM_YEARS } from '../src/data/schema.ts';
import { ServiceError } from './errors.ts';

export const SEARCH_LIMIT = { default: 20, max: 50 } as const;

export type RoomRef = { id: string; name: string };
export type PositionRef = { id: string; name: string };
export type ExhibitSummary = {
  id: string;
  title: string;
  year: number;
  /** "reel" (up to 2026, checked facts) or "fiction" (imagined, 2027 and later). */
  source: Item['source'];
  room: RoomRef;
  position: PositionRef;
};

export const roomRef = (room: Room): RoomRef => ({ id: room.id, name: room.name });
export const positionRef = (node: MuseumNode): PositionRef => ({ id: node.id, name: node.name });

export function listRooms(museum: Museum) {
  return {
    museum: { title: museum.meta.title, subtitle: museum.meta.subtitle, startPosition: museum.meta.startNode },
    rooms: museum.rooms.map((room) => ({
      id: room.id,
      name: room.name,
      tagline: room.tagline,
      kind: room.kind,
      entryPosition: room.entryNode,
      positions: museum.nodesIn(room.id).map(positionRef),
      exhibitCount: museum.itemsIn(room.id).length,
    })),
  };
}

export type SearchQuery = {
  text?: string | undefined;
  room?: string | undefined;
  yearMin?: number | undefined;
  yearMax?: number | undefined;
  limit?: number | undefined;
};

export function searchExhibits(museum: Museum, query: SearchQuery) {
  const room = query.room ? findRoom(museum, query.room) : undefined;
  const yearMin = query.yearMin ?? MUSEUM_YEARS.min;
  const yearMax = query.yearMax ?? MUSEUM_YEARS.max;
  if (yearMin > yearMax)
    throw new ServiceError('invalid_input', `Période vide : l'année minimale (${yearMin}) dépasse l'année maximale (${yearMax}).`);
  const words = fold(query.text ?? '').split(/[^a-z0-9]+/).filter((w) => w.length >= 2);
  const limit = Math.min(query.limit ?? SEARCH_LIMIT.default, SEARCH_LIMIT.max);

  const matches = museum.items
    .map((item) => ({ item, where: museum.locate(item.id)! }))
    .filter(({ item, where }) => (!room || where.room.id === room.id) && item.year >= yearMin && item.year <= yearMax)
    .map((entry) => ({ ...entry, score: score(entry.item, entry.where.room, words) }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score || a.item.year - b.item.year);

  return {
    total: matches.length,
    results: matches.slice(0, limit).map(({ item }) => summarize(museum, item)),
  };
}

export function getExhibit(museum: Museum, id: string) {
  const item = museum.getItem(id);
  if (!item)
    throw new ServiceError('not_found', `Exposition inconnue : "${id}". Utilise search_exhibits pour trouver son identifiant.`);
  const where = museum.locate(id)!;
  return {
    ...summarize(museum, item),
    authors: item.authors,
    summary: item.summary,
    anecdote: item.anecdote,
    image: item.image,
    showcase: { yaw: where.marker.yaw, pitch: where.marker.pitch },
  };
}

export function summarize(museum: Museum, item: Item): ExhibitSummary {
  const { room, node } = museum.locate(item.id)!;
  return { id: item.id, title: item.title, year: item.year, source: item.source, room: roomRef(room), position: positionRef(node) };
}

/** Finds a room by id or by name ("Énergie", "energie", "salle énergie"). */
export function findRoom(museum: Museum, idOrName: string): Room {
  const wanted = fold(idOrName).replace(/^salle\s+/, '').trim();
  const room = museum.rooms.find((r) => r.id === wanted || fold(r.name) === wanted);
  if (!room) {
    const known = museum.rooms.map((r) => `${r.id} (${r.name})`).join(', ');
    throw new ServiceError('not_found', `Salle inconnue : "${idOrName}". Salles disponibles : ${known}.`);
  }
  return room;
}

/** 0 = no match. Every word must appear somewhere; words found in the title weigh more. */
function score(item: Item, room: Room, words: string[]): number {
  if (words.length === 0) return 1;
  const title = fold(item.title);
  const rest = fold([item.authors, item.summary, item.anecdote, room.name, String(item.year)].join(' '));
  let total = 0;
  for (const word of words) {
    if (title.includes(word)) total += 3;
    else if (rest.includes(word)) total += 1;
    else return 0;
  }
  return total;
}

/** Lowercase, without accents: "Énergie" → "energie". */
export function fold(text: string): string {
  return text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
}
