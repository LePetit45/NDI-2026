// Item pictures hung in the panorama: a framed print floating above each showcase's label desk,
// drawn in perspective (Photo Sphere Viewer `imageLayer` marker) so that it belongs to the room.
// Showcases seen from another node get their picture too, smaller with the distance.

import type { MarkerConfig } from '@photo-sphere-viewer/markers-plugin';

import { intersectBearings } from '../data/geometry.ts';
import type { Marker, Museum, MuseumNode } from '../data/museum.ts';
import { rad } from './motion.ts';

/** Room layout of the rendered panoramas (blender/museum): showcase 2.6 m from its node, eyes at 1.6 m. */
const SHOWCASE_DISTANCE = 2.6;
const EYE = 1.6;
/** Framed picture: at most this size (m), its bottom edge this high above the floor (m). */
const MAX_WIDTH = 1.0;
const MAX_HEIGHT = 0.68;
const BOTTOM = 1.9;
/** Photo Sphere Viewer sphere radius: a 3D marker of size 100 is 1 unit wide at this radius. */
const SPHERE_RADIUS = 10;
/** Longest side of the framed picture texture (px). */
const TEXTURE_SIZE = 1024;

type Framed = { url: string; ratio: number };
const framed = new Map<string, Promise<Framed | null>>();

/** Picture markers of the showcases seen from a node (none for items without a picture). */
export async function pictureMarkers(museum: Museum, node: MuseumNode): Promise<MarkerConfig[]> {
  const markers = await Promise.all(museum.seenFrom(node.id).map((m) => pictureMarker(museum, node, m)));
  return markers.filter((m) => m !== null);
}

async function pictureMarker(museum: Museum, node: MuseumNode, marker: Marker): Promise<MarkerConfig | null> {
  const item = museum.getItem(marker.item);
  const distance = showcaseDistance(museum, node, marker);
  if (!item?.image || !distance) return null;
  const picture = await framedPicture(item.image);
  if (!picture) return null;

  const width = Math.min(MAX_WIDTH, MAX_HEIGHT / picture.ratio);
  const height = width * picture.ratio;
  const pitch = Math.atan((BOTTOM + height / 2 - EYE) / distance);
  // The marker is a vertical plane centred on the sphere, at SPHERE_RADIUS·cos(pitch) from the vertical axis.
  const scale = (100 * SPHERE_RADIUS * Math.cos(pitch)) / distance;
  return {
    id: `${node.id}::${item.id}::picture`,
    imageLayer: picture.url,
    position: { yaw: rad(marker.yaw), pitch },
    size: { width: width * scale, height: height * scale },
    data: { itemId: item.id, showcase: { yaw: rad(marker.yaw), pitch: rad(marker.pitch) } },
  };
}

/**
 * Horizontal distance (m) from a node to a showcase it sees. A showcase of another node is located where the
 * directions it is seen in from both nodes cross on the plan. null if they don't cross.
 */
function showcaseDistance(museum: Museum, node: MuseumNode, marker: Marker): number | null {
  const owner = museum.locate(marker.item);
  if (!owner || owner.node.id === node.id) return SHOWCASE_DISTANCE;
  const hit = intersectBearings(owner.node.plan, owner.marker.yaw, node.plan, marker.yaw);
  return hit ? (SHOWCASE_DISTANCE * hit.fromB) / hit.fromA : null;
}

/** The picture in a thin dark frame with a white mat, as an object URL. Loaded once per picture. */
function framedPicture(src: string): Promise<Framed | null> {
  let picture = framed.get(src);
  if (!picture) {
    picture = frame(src).catch((error) => {
      console.warn(`picture "${src}" not shown:`, error);
      return null;
    });
    framed.set(src, picture);
  }
  return picture;
}

async function frame(src: string): Promise<Framed> {
  const image = new Image();
  image.src = src;
  await image.decode();
  const fit = Math.min(1, TEXTURE_SIZE / Math.max(image.naturalWidth, image.naturalHeight));
  const w = Math.round(image.naturalWidth * fit);
  const h = Math.round(image.naturalHeight * fit);
  const border = Math.round(Math.max(w, h) * 0.018);
  const mat = Math.round(Math.max(w, h) * 0.045);
  const edge = border + mat;

  const canvas = document.createElement('canvas');
  canvas.width = w + 2 * edge;
  canvas.height = h + 2 * edge;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#2b2823';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#f7f4ee';
  ctx.fillRect(border, border, w + 2 * mat, h + 2 * mat);
  ctx.drawImage(image, edge, edge, w, h);
  // Bevel of the mat: a faint shadow along the top and left edges of the picture.
  ctx.fillStyle = 'rgba(0, 0, 0, 0.12)';
  ctx.fillRect(edge - 2, edge - 2, w + 2, 2);
  ctx.fillRect(edge - 2, edge, 2, h);

  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('canvas export failed'))), 'image/webp', 0.9),
  );
  return { url: URL.createObjectURL(blob), ratio: canvas.height / canvas.width };
}
