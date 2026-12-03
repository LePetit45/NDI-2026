// 360° tour: Photo Sphere Viewer with the Virtual Tour and Markers plugins, fed by the museum data.
// Turns nodes into panoramas, links into arrows and markers into clickable showcases,
// and runs the transitions between positions (spec V2, V3, V4, V6).

import { Viewer } from '@photo-sphere-viewer/core';
import { MarkersPlugin } from '@photo-sphere-viewer/markers-plugin';
import { VirtualTourPlugin } from '@photo-sphere-viewer/virtual-tour-plugin';
import type { VirtualTourNode, VirtualTourTransitionOptions } from '@photo-sphere-viewer/virtual-tour-plugin';
import '@photo-sphere-viewer/core/index.css';
import '@photo-sphere-viewer/markers-plugin/index.css';
import '@photo-sphere-viewer/virtual-tour-plugin/index.css';
import './viewer.css';

import type { Item, Museum, MuseumNode } from '../data/museum.ts';
import { isNarrowScreen, prefersReducedMotion, rad } from './motion.ts';
import { placeholderPanorama } from './placeholder.ts';
import { createVeil } from './veil.ts';

/** View direction in degrees, same convention as the museum data (yaw 0 = top of the plan). */
export type Angle = { yaw: number; pitch: number };

export type TourOptions = {
  museum: Museum;
  startNode: string;
  /** Initial view direction. Defaults to the first showcase (or door) of the start node. */
  lookAt?: Angle;
  /** The visitor arrived at a node (also called for the start node, without `previous`). */
  onNodeChanged?: (node: MuseumNode, previous: MuseumNode | undefined) => void;
  /** The visitor clicked a showcase. */
  onItemSelected?: (item: Item, node: MuseumNode) => void;
};

export type Tour = ReturnType<typeof createTour>;

/** Duration of the move towards a door (ms). */
const TRAVEL_MS = 900;
/** Extra zoom while moving towards a door (0-100). */
const TRAVEL_ZOOM = 45;
/** Extra zoom while jumping to a node (plan, menu…), released on arrival (0-100). */
const JUMP_ZOOM = 20;
/** Minimum zoom when looking at a showcase (0-100). */
const ITEM_ZOOM = 55;

export function createTour(container: HTMLElement, options: TourOptions) {
  const { museum } = options;
  const start = museum.getNode(options.startNode);
  if (!start) throw new Error(`unknown start node "${options.startNode}"`);

  /** Wider view in portrait (phone) to see more of the room. */
  const baseZoom = isNarrowScreen() ? 5 : 25;
  const veil = createVeil(container.parentElement ?? container);
  const initialView = options.lookAt ?? facing(start);

  let zoomBeforeTravel = baseZoom;
  /** Resolves when the running transition is over (veil lifted). null when idle. */
  let transition: Promise<void> | null = null;
  let endTransition = () => {};
  /** Incremented by every goTo(): only the latest request is carried out. */
  let request = 0;

  function beginTransition() {
    if (transition) return;
    transition = new Promise((resolve) => {
      endTransition = () => {
        transition = null;
        resolve();
      };
    });
  }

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
        // Called at the start of every node change: this is where arrow moves are staged.
        transitionOptions: (toNode, fromNode, fromLink): VirtualTourTransitionOptions => {
          // First display, or a jump (goTo stages its own transition).
          if (!fromNode || !fromLink) return { effect: 'none', rotation: false, showLoader: !fromNode };

          // Arrow clicked: turn towards the door while zooming in ("walking"),
          // a veil in the colour of the destination covers the panorama swap, then zoom back out on arrival.
          beginTransition();
          zoomBeforeTravel = viewer.getZoomLevel();
          const reduced = prefersReducedMotion();
          const ms = reduced ? 250 : TRAVEL_MS;
          veil.cover(museum.getRoom((toNode.data as MuseumNode).room)!.color, ms);
          return {
            effect: 'none',
            rotation: true,
            showLoader: false,
            speed: ms,
            zoomTo: reduced ? zoomBeforeTravel : Math.min(100, zoomBeforeTravel + TRAVEL_ZOOM),
          };
        },
      }),
    ],
  });

  const tour = viewer.getPlugin<VirtualTourPlugin>(VirtualTourPlugin);
  const markers = viewer.getPlugin<MarkersPlugin>(MarkersPlugin);

  tour.addEventListener('node-changed', ({ node, data }) => {
    const current = node.data as MuseumNode;
    const previous = data.fromNode?.data as MuseumNode | undefined;
    // Arrival through a door: each panorama has its own orientation, so turn (under the veil)
    // to face away from the door we came through, i.e. in the walking direction.
    if (previous && data.fromLink) {
      const back = current.links.find((l) => l.to === previous.id);
      if (back) viewer.rotate({ yaw: rad(back.yaw + 180), pitch: 0 });
    }
    // Arrival: zoom back out to the zoom before the move, and lift the veil.
    if (previous) void veil.reveal(viewer, zoomBeforeTravel).then(() => endTransition());
    options.onNodeChanged?.(current, previous);
  });

  markers.addEventListener('select-marker', ({ marker }) => {
    const item = museum.getItem(marker.data.itemId as string);
    if (!item) return;
    markers.hideMarkerTooltip(marker.id);
    lookAtShowcase(marker.config.position as { yaw: number; pitch: number });
    options.onItemSelected?.(item, currentNode());
  });

  function currentNode(): MuseumNode {
    return (tour.getCurrentNode()?.data as MuseumNode | undefined) ?? start!;
  }

  function lookAtShowcase(position: { yaw: number; pitch: number }) {
    return viewer.animate({ ...position, zoom: Math.max(viewer.getZoomLevel(), ITEM_ZOOM), speed: 700 });
  }

  /**
   * Jumps to a node (plan, room menu, deep link, live control), looking towards `lookAt`
   * or, by default, the first showcase (or door) of the node.
   * Waits for a running transition; if several jumps are requested meanwhile, only the last one is made.
   */
  async function goTo(nodeId: string, { lookAt }: { lookAt?: Angle } = {}): Promise<void> {
    const target = museum.getNode(nodeId);
    if (!target) throw new Error(`unknown node "${nodeId}"`);
    const ticket = ++request;
    await idle();
    if (ticket !== request) return;

    const view = lookAt ?? facing(target);
    if (currentNode().id === nodeId) {
      if (lookAt) await viewer.animate({ yaw: rad(view.yaw), pitch: rad(view.pitch), speed: 700 });
      return;
    }

    beginTransition();
    zoomBeforeTravel = viewer.getZoomLevel();
    await veil.coverNow(museum.getRoom(target.room)!.color);
    let arrived = false;
    try {
      arrived = await tour.setCurrentNode(nodeId, {
        effect: 'none',
        rotation: false,
        showLoader: false,
        rotateTo: { yaw: rad(view.yaw), pitch: rad(view.pitch) },
        zoomTo: Math.min(100, zoomBeforeTravel + (prefersReducedMotion() ? 0 : JUMP_ZOOM)),
      });
    } catch (error) {
      console.warn(error);
    }
    // Loading interrupted or panorama not found: no node-changed event, give control back.
    if (!arrived) {
      await veil.reveal(viewer, zoomBeforeTravel);
      endTransition();
    }
    await idle();
  }

  /** Takes the visitor to an item's showcase (moving to its node if needed) and looks at it. */
  async function showItem(itemId: string): Promise<void> {
    const location = museum.locate(itemId);
    if (!location) throw new Error(`unknown item "${itemId}"`);
    const { node, marker } = location;
    if (currentNode().id !== node.id) await goTo(node.id, { lookAt: marker });
    await idle();
    await lookAtShowcase({ yaw: rad(marker.yaw), pitch: rad(marker.pitch) });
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
    destroy: () => viewer.destroy(),
  };
}

/** Default view direction when arriving at a node: its first showcase, else its first door. */
function facing(node: MuseumNode): Angle {
  const target = node.markers[0] ?? node.links[0];
  return { yaw: target?.yaw ?? 0, pitch: 0 };
}

/** Museum node → Photo Sphere Viewer node. */
async function toPsvNode(museum: Museum, node: MuseumNode): Promise<VirtualTourNode> {
  const room = museum.getRoom(node.room)!;
  return {
    id: node.id,
    name: node.name,
    panorama: node.panorama ?? (await placeholderPanorama(museum, node)),
    links: node.links.map((l) => ({ nodeId: l.to, position: { yaw: rad(l.yaw), pitch: rad(l.pitch) } })),
    markers: node.markers.map((m) => {
      const item = museum.getItem(m.item)!;
      return {
        id: `${node.id}::${m.item}`,
        position: { yaw: rad(m.yaw), pitch: rad(m.pitch) },
        html: `<span class="hotspot" style="--c:${room.color}"><span class="hotspot__dot"></span><span class="hotspot__year">${item.year}</span></span>`,
        anchor: 'center center',
        tooltip: { content: escapeHtml(item.title), position: 'top center' },
        data: { itemId: m.item },
      };
    }),
    data: node,
  };
}

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}
