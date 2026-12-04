// 360° tour: Photo Sphere Viewer with the Virtual Tour and Markers plugins, fed by the museum data.
// Turns nodes into panoramas, links into arrows and markers into clickable showcases,
// and runs the Street View-like moves between positions (spec V2, V3, V4, V6).

import { Viewer } from '@photo-sphere-viewer/core';
import { MarkersPlugin } from '@photo-sphere-viewer/markers-plugin';
import { VirtualTourPlugin } from '@photo-sphere-viewer/virtual-tour-plugin';
import type { VirtualTourLink, VirtualTourNode } from '@photo-sphere-viewer/virtual-tour-plugin';
import '@photo-sphere-viewer/core/index.css';
import '@photo-sphere-viewer/markers-plugin/index.css';
import '@photo-sphere-viewer/virtual-tour-plugin/index.css';
import './viewer.css';

import { angleGap } from '../data/geometry.ts';
import type { Item, Link, Museum, MuseumNode } from '../data/museum.ts';
import { isNarrowScreen, prefersReducedMotion, rad } from './motion.ts';
import { pictureMarkers } from './pictures.ts';
import { placeholderPanorama } from './placeholder.ts';
import { boostPortraitSwipe } from './swipe.ts';
import { createWalk } from './walk.ts';

/** View direction in degrees, in the frame of the node's panorama (same as the museum data). */
export type Angle = { yaw: number; pitch: number };

export type TourOptions = {
  museum: Museum;
  startNode: string;
  /** Initial view direction. Defaults to the first showcase (or door) of the start node. */
  lookAt?: Angle;
  /** The visitor arrived at a node (also called for the start node, without `previous`). */
  onNodeChanged?: (node: MuseumNode, previous: MuseumNode | undefined) => void;
  /** The visitor clicked a showcase. Called before the view turns to it. */
  onItemSelected?: (item: Item, node: MuseumNode) => void;
  /** The visitor clicked the point on a slot machine (node `slotMachine`). */
  onSlotMachine?: (node: MuseumNode) => void;
  /**
   * Part of the viewer (px) covered by the interface while a showcase is looked at, such as the exhibit sheet.
   * The showcase is then framed in the centre of the uncovered area.
   */
  showcaseInset?: () => Inset;
  /**
   * Areas of the screen (px) drawn over the tour, such as the minimap. Showcase markers passing under them
   * are faded out and can't be clicked, so that they don't clutter what is drawn there.
   */
  coveredAreas?: () => readonly DOMRect[];
};

/** Margins of the viewer covered by the interface, in px. */
export type Inset = { right: number; bottom: number };

export type Tour = ReturnType<typeof createTour>;

/** Turn towards the door before walking through it, for a half turn (ms). */
const TURN_MS = 600;
/** Walk to a linked position: forward move + cross-fade (ms). */
const WALK_MS = 1100;
/** Length of the walk, as a fraction of the panorama sphere radius. */
const WALK_DISTANCE = 0.45;
/** Jump to a distant position (plan, deep link, live control): shorter move (ms). */
const JUMP_MS = 900;
const JUMP_DISTANCE = 0.25;
/** With reduced motion: plain cross-fade (ms). */
const REDUCED_MS = 300;
/** Doors closer than this (degrees) get their arrows pushed further away so that they don't overlap. */
const ARROW_GAP = 90;
const MAX_ARROW_DEPTH = 3;
/** Arrows closer than this (degrees) are faded out by Photo Sphere Viewer (its default is 45°). */
const ARROW_OVERLAP = 10;
/** Minimum zoom when looking at a showcase (0-100). */
const ITEM_ZOOM = 55;

type Move = {
  /** Direction to turn to before moving (the door). */
  turnTo?: Angle;
  /** View direction on arrival, in the new panorama. */
  arrival: Angle;
  durationMs: number;
  distance: number;
  fromLink?: VirtualTourLink;
};

export function createTour(container: HTMLElement, options: TourOptions) {
  const { museum } = options;
  const start = museum.getNode(options.startNode);
  if (!start) throw new Error(`unknown start node "${options.startNode}"`);

  /** Wider view in portrait (phone) to see more of the room. */
  const baseZoom = isNarrowScreen() ? 5 : 25;
  const initialView = options.lookAt ?? facing(start);

  /** Resolves when the running move is over. null when idle. */
  let transition: Promise<void> | null = null;
  /** Incremented by every goTo(): only the latest request is carried out. */
  let request = 0;

  async function idle() {
    while (transition) await transition;
  }

  const viewer = new Viewer({
    container,
    navbar: false,
    defaultZoomLvl: baseZoom,
    defaultYaw: rad(initialView.yaw),
    defaultPitch: rad(initialView.pitch),
    keyboard: 'always',
    touchmoveTwoFingers: false,
    mousewheelCtrlKey: false,
    loadingTxt: '',
    plugins: [
      MarkersPlugin,
      VirtualTourPlugin.withConfig({
        dataMode: 'server',
        positionMode: 'manual',
        renderMode: '3d',
        startNodeId: start.id,
        preload: true,
        getNode: (id) => toPsvNode(museum, museum.getNode(id)!),
        getLinkTooltip: (_content, link) => {
          const target = museum.getNode(link.nodeId)!;
          return `<strong>${escapeHtml(museum.getRoom(target.room)!.name)}</strong><br>${escapeHtml(target.name)}`;
        },
        // Close doors get their arrows pushed further away (see arrowDepth()) instead of being faded out.
        arrowsPosition: { linkOverlapAngle: rad(ARROW_OVERLAP) },
        // First display only: every move goes through move().
        transitionOptions: { effect: 'none', rotation: false, showLoader: true },
      }),
    ],
  });

  boostPortraitSwipe(viewer);
  const tour = viewer.getPlugin<VirtualTourPlugin>(VirtualTourPlugin);
  const markers = viewer.getPlugin<MarkersPlugin>(MarkersPlugin);

  // After each frame (the markers plugin has placed its markers by then), hide those under the covered areas.
  if (options.coveredAreas) {
    const covered = options.coveredAreas;
    viewer.addEventListener('render', () => {
      const areas = covered();
      for (const el of container.querySelectorAll<HTMLElement>('.psv-marker')) {
        const box = el.getBoundingClientRect();
        const under = box.width > 0 && areas.some((a) => overlaps(box, a));
        el.classList.toggle('psv-marker--covered', under);
      }
    });
  }
  const walk = createWalk(viewer);

  // Arrow clicks call setCurrentNode(id, null, link): route them through walkTo().
  const setCurrentNode = tour.setCurrentNode.bind(tour);
  tour.setCurrentNode = (nodeId, transitionOptions, fromLink) => {
    if (!fromLink || transitionOptions) return setCurrentNode(nodeId, transitionOptions, fromLink);
    if (transition) return Promise.resolve(false);
    return walkTo(nodeId).then(() => true);
  };

  tour.addEventListener('node-changed', ({ node, data }) => {
    options.onNodeChanged?.(node.data as MuseumNode, data.fromNode?.data as MuseumNode | undefined);
  });

  markers.addEventListener('select-marker', ({ marker }) => {
    if (marker.data?.slotMachine) {
      markers.hideMarkerTooltip(marker.id);
      options.onSlotMachine?.(currentNode());
      return;
    }
    const item = museum.getItem(marker.data.itemId as string);
    if (!item) return;
    markers.hideMarkerTooltip(marker.id);
    options.onItemSelected?.(item, currentNode());
    // A picture hung above a showcase frames the showcase itself.
    lookAtShowcase((marker.data.showcase ?? marker.config.position) as { yaw: number; pitch: number });
  });

  function currentNode(): MuseumNode {
    return (tour.getCurrentNode()?.data as MuseumNode | undefined) ?? start!;
  }

  /** Turns to a showcase (radians) and frames it in the part of the viewer left free by the interface. */
  function lookAtShowcase(position: { yaw: number; pitch: number }) {
    const zoom = Math.max(viewer.getZoomLevel(), ITEM_ZOOM);
    const { right, bottom } = options.showcaseInset?.() ?? { right: 0, bottom: 0 };
    const { width, height } = viewer.getSize();
    const vFov = rad(viewer.dataHelper.zoomLevelToFov(zoom));
    const hFov = rad(viewer.dataHelper.vFovToHFov(viewer.dataHelper.zoomLevelToFov(zoom)));
    // Angle between the centre of the viewer and a point `px` pixels away from it, along one axis.
    const offset = (px: number, size: number, fov: number) => Math.atan((px / (size / 2)) * Math.tan(fov / 2));
    return viewer.animate({
      // Look right of / below the showcase so that it appears left of / above the covered area.
      yaw: position.yaw + offset(Math.min(right, width) / 2, width, hFov),
      pitch: position.pitch - offset(Math.min(bottom, height) / 2, height, vFov),
      zoom,
      speed: 700,
    });
  }

  /**
   * Street View-like move: turn towards the door, then walk forward while the next panorama fades in,
   * aligned so that the visitor arrives looking towards `arrival`.
   */
  async function move(nodeId: string, { turnTo, arrival, durationMs, distance, fromLink }: Move) {
    let done = () => {};
    transition = new Promise((resolve) => (done = resolve));
    const reduced = prefersReducedMotion();
    try {
      if (turnTo) {
        const position = { yaw: rad(turnTo.yaw), pitch: rad(turnTo.pitch) };
        // The turn lasts with the angle, from nothing (already facing the door) to TURN_MS (half a turn).
        const angle = Math.max(angleGap(view().yaw, turnTo.yaw), Math.abs(view().pitch - turnTo.pitch));
        if (reduced || angle < 2) viewer.rotate(position);
        else await viewer.animate({ ...position, speed: Math.round(TURN_MS * (0.4 + (0.6 * angle) / 180)) });
      }
      const ms = reduced ? REDUCED_MS : durationMs;
      const disarm = walk.arm(ms, reduced ? 0 : distance);
      try {
        await setCurrentNode(
          nodeId,
          {
            effect: 'fade',
            rotation: false,
            showLoader: false,
            speed: ms,
            rotateTo: { yaw: rad(arrival.yaw), pitch: rad(arrival.pitch) },
            zoomTo: undefined,
          },
          fromLink,
        );
      } finally {
        disarm();
      }
    } catch (error) {
      // Loading interrupted or panorama not found: give control back.
      console.warn(error);
    } finally {
      transition = null;
      done();
    }
  }

  /** Walks through the door from the current node to a linked node. */
  function walkTo(nodeId: string, lookAt?: Angle) {
    const from = currentNode();
    const link = from.links.find((l) => l.to === nodeId)!;
    const back = museum.getNode(nodeId)!.links.find((l) => l.to === from.id);
    return move(nodeId, {
      turnTo: { yaw: link.yaw, pitch: 0 },
      // Each panorama has its own orientation: arrive facing away from the door we came through.
      arrival: lookAt ?? { yaw: back ? back.yaw + 180 : link.yaw, pitch: 0 },
      durationMs: WALK_MS,
      distance: WALK_DISTANCE,
      fromLink: tour.getCurrentNode()?.links?.find((l) => l.nodeId === nodeId),
    });
  }

  /**
   * Goes to a node (plan, deep link, live control), looking towards `lookAt`
   * or, by default, the first showcase (or door) of the node. A linked node is reached through its door.
   * Waits for a running move; if several are requested meanwhile, only the last one is made.
   */
  async function goTo(nodeId: string, { lookAt }: { lookAt?: Angle } = {}): Promise<void> {
    const target = museum.getNode(nodeId);
    if (!target) throw new Error(`unknown node "${nodeId}"`);
    const ticket = ++request;
    await idle();
    if (ticket !== request) return;

    const from = currentNode();
    if (from.id === nodeId) {
      if (lookAt) await viewer.animate({ yaw: rad(lookAt.yaw), pitch: rad(lookAt.pitch), speed: 700 });
      return;
    }
    if (from.links.some((l) => l.to === nodeId)) return walkTo(nodeId, lookAt);
    return move(nodeId, { arrival: lookAt ?? facing(target), durationMs: JUMP_MS, distance: JUMP_DISTANCE });
  }

  /** Takes the visitor to an item's showcase (moving to its node if needed) and looks at it. */
  async function showItem(itemId: string): Promise<void> {
    const location = museum.locate(itemId);
    if (!location) throw new Error(`unknown item "${itemId}"`);
    const { node, marker } = location;
    if (currentNode().id !== node.id) await goTo(node.id, { lookAt: marker });
    await frameShowcase(marker);
  }

  /** Turns to a showcase of the current node (degrees), framed beside the interface, once any move is over. */
  async function frameShowcase(direction: Angle): Promise<void> {
    await idle();
    await lookAtShowcase({ yaw: rad(direction.yaw), pitch: rad(direction.pitch) });
  }

  /** Current view direction, in degrees. */
  function view(): Angle {
    const { yaw, pitch } = viewer.getPosition();
    const deg = (r: number) => (r * 180) / Math.PI;
    const y = deg(yaw);
    return { yaw: y > 180 ? y - 360 : y, pitch: deg(pitch) };
  }

  return {
    viewer,
    baseZoom,
    currentNode,
    view,
    goTo,
    showItem,
    frameShowcase,
    /** Called whenever the view direction changes (drag, keyboard, animation). */
    onViewChanged: (listener: () => void) => viewer.addEventListener('position-updated', listener),
    destroy: () => viewer.destroy(),
  };
}

/**
 * Distance of a door's arrow on the floor, relative to the default one. The arrows of two doors less than
 * ARROW_GAP apart would overlap: they are pushed further away, keeping their direction, until they are as far
 * apart as two doors ARROW_GAP apart (e.g. the two doors of the hall, 30° apart).
 */
function arrowDepth(node: MuseumNode, link: Link): number {
  const closest = Math.min(180, ...node.links.filter((l) => l !== link).map((l) => angleGap(l.yaw, link.yaw)));
  if (closest >= ARROW_GAP) return 1;
  return Math.min(MAX_ARROW_DEPTH, Math.sin(rad(ARROW_GAP / 2)) / Math.sin(rad(Math.max(closest, 1) / 2)));
}

/** Whether two screen rectangles overlap. */
function overlaps(a: DOMRect, b: DOMRect): boolean {
  return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
}

/** Default view direction when arriving at a node: its first showcase, else its first door. */
function facing(node: MuseumNode): Angle {
  const target = node.markers[0] ?? node.links[0];
  return { yaw: target?.yaw ?? 0, pitch: 0 };
}

/** Museum node → Photo Sphere Viewer node. */
async function toPsvNode(museum: Museum, node: MuseumNode): Promise<VirtualTourNode> {
  const room = museum.getRoom(node.room)!;
  const pictures = await pictureMarkers(museum, node);
  return {
    id: node.id,
    name: node.name,
    panorama: node.panorama ?? (await placeholderPanorama(museum, node)),
    links: node.links.map((l) => ({
      nodeId: l.to,
      position: { yaw: rad(l.yaw), pitch: rad(l.pitch) },
      linkOffset: { depth: arrowDepth(node, l) },
    })),
    // Showcases of the node, and those of the other nodes of the room that can be seen from it,
    // with the pictures hung above them.
    markers: [...pictures, ...museum.seenFrom(node.id).map((m) => {
      const item = museum.getItem(m.item)!;
      return {
        id: `${node.id}::${m.item}`,
        position: { yaw: rad(m.yaw), pitch: rad(m.pitch) },
        html: `<span class="hotspot" style="--c:${room.color}"><span class="hotspot__dot"></span><span class="hotspot__year">${item.year}</span></span>`,
        anchor: 'center center',
        tooltip: { content: escapeHtml(item.title), position: 'top center' },
        data: { itemId: m.item },
      };
    }), ...slotMachineMarker(node)],
    data: node,
  };
}

/** Point on the slot machine seen from a node, if any. */
function slotMachineMarker(node: MuseumNode) {
  if (!node.slotMachine) return [];
  const { yaw, pitch } = node.slotMachine;
  return [
    {
      id: `${node.id}::slot-machine`,
      position: { yaw: rad(yaw), pitch: rad(pitch) },
      html: `<span class="hotspot hotspot--slot" style="--c:#c0141c"><span class="hotspot__dot"></span><span class="hotspot__year">Jouer</span></span>`,
      anchor: 'center center',
      tooltip: { content: 'Machine à sous : une salle au hasard', position: 'top center' },
      data: { slotMachine: true },
    },
  ];
}

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}
