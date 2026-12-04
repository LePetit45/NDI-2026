// Progress of the visit along the loop of rooms (museum.json order, closed by the hall).
// The loop can be walked both ways: the direction is set when the visitor leaves the hall (or by the first move
// between neighbouring rooms after a deep link) and a U-turn does not change it, so room numbers stay the same.
// The visit is over when the visitor is back in the hall after seeing every themed room.

import type { Museum, Room } from '../data/museum.ts';

export type Step = {
  room: Room;
  /** Rank of a themed room in the visitor's direction (1 = first room of the visit). */
  number?: number;
  /** Number of themed rooms. */
  total: number;
  /** Back in the hall: themed rooms not visited yet (0 = the visit is over). Undefined on the way in. */
  remaining?: number;
};

export type Route = { enter(roomId: string, fromRoomId?: string): Step };

export function createRoute(museum: Museum): Route {
  const loop = museum.rooms.map((r) => r.id);
  const themed = museum.rooms.filter((r) => r.kind === 'theme');
  /** 1: museum.json order, -1: the other way round. */
  let direction: 1 | -1 | undefined;
  /** Themed rooms seen since the visit started (or since the last end of visit). */
  const visited = new Set<string>();

  /** +1 or -1 for a move to the next or previous room of the loop, undefined for a jump. */
  function stepBetween(fromId: string, toId: string): 1 | -1 | undefined {
    const n = loop.length;
    const delta = (loop.indexOf(toId) - loop.indexOf(fromId) + n) % n;
    return delta === 1 ? 1 : delta === n - 1 ? -1 : undefined;
  }

  return {
    enter(roomId, fromRoomId) {
      const room = museum.getRoom(roomId)!;
      const from = fromRoomId ? museum.getRoom(fromRoomId) : undefined;
      const step = from ? stepBetween(from.id, roomId) : undefined;
      if (step && (from!.kind === 'hall' || direction === undefined)) direction = step;

      if (room.kind === 'theme') {
        visited.add(room.id);
        const index = themed.indexOf(room);
        return { room, number: direction === -1 ? themed.length - index : index + 1, total: themed.length };
      }

      // Arrival in the hall: welcome, or back from the rooms.
      if (!from) return { room, total: themed.length };
      const remaining = themed.filter((r) => !visited.has(r.id)).length;
      if (remaining === 0) visited.clear(); // A new visit can start from here.
      return { room, total: themed.length, remaining };
    },
  };
}
