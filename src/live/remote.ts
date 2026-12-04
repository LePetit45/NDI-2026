// Live control (spec V13): carries out the orders of an AI (MCP tools, AI guide) at once, without confirmation,
// with the same transitions as a manual move. Orders are checked against the museum data first.

import type { Museum } from '../data/museum.ts';
import type { Sheet } from '../ui/sheet.ts';
import type { Tour } from '../viewer/tour.ts';
import type { Command } from './visit.ts';

export type RemoteOptions = { museum: Museum; tour: Tour; sheet: Sheet };

export function createRemote({ museum, tour, sheet }: RemoteOptions) {
  /** Incremented by every order: an order overtaken by a newer one stops after its move. */
  let latest = 0;

  async function execute(command: Command): Promise<void> {
    const ticket = ++latest;
    const node = museum.getNode(command.node);
    if (!node) return ignore(command, 'unknown position');

    if (command.type === 'move') {
      sheet.close();
      return tour.goTo(node.id, { lookAt: command.lookAt ?? undefined });
    }

    const item = museum.getItem(command.item);
    if (!item || !museum.seenFrom(node.id).some((m) => m.item === item.id))
      return ignore(command, 'exhibit not visible from this position');
    if (tour.currentNode().id !== node.id) await tour.goTo(node.id, { lookAt: command.lookAt });
    if (ticket !== latest || tour.currentNode().id !== node.id) return;
    // Open the sheet first, so that the showcase is framed in the part of the screen it leaves free.
    sheet.open(item, museum.getRoom(node.room)!);
    await tour.frameShowcase(command.lookAt);
  }

  return {
    execute: (command: Command) => execute(command).catch((error: unknown) => console.warn('live control:', error)),
  };
}

function ignore(command: Command, reason: string) {
  console.warn(`live control: order ignored (${reason})`, command);
}
