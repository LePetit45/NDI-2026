// Item pictures hung in the panorama: a framed print floating above each showcase's label desk,
// drawn in perspective (Photo Sphere Viewer `imageLayer` marker) so that it belongs to the room.
// Showcases seen from another node get their picture too, smaller with the distance. Each picture stays right
// above its showcase point; where two overlap, the nearer one is drawn in front, over a soft shadow.

import type { MarkerConfig } from '@photo-sphere-viewer/markers-plugin';

import { intersectBearings } from '../data/geometry.ts';
import type { Marker, Museum, MuseumNode } from '../data/museum.ts';
import { rad } from './motion.ts';

/** Room layout of the rendered panoramas (blender/museum): showcase 2.6 m from its node, eyes at 1.6 m. */
const SHOWCASE_DISTANCE = 2.6;
const EYE = 1.6;
/**
 * Framed picture: at most this size (m), its bottom edge this high above the floor (m).
 * The showcases of the node itself get a larger picture hanging just above their point; those of the other
 * nodes keep the smaller, higher look.
 */
const NEAR = { maxWidth: 1.3, maxHeight: 0.9, bottom: 1.72 };
const FAR = { maxWidth: 1.0, maxHeight: 0.68, bottom: 1.9 };
/** Photo Sphere Viewer sphere radius: a 3D marker of size 100 is 1 unit wide at this radius. */
const SPHERE_RADIUS = 10;
/** Longest side of the framed picture texture (px). */
const TEXTURE_SIZE = 1024;

/** Soft shadow around the frame in the texture, as a share of the frame's longest side. */
const SHADOW = 0.06;

/** `ratio`: height / width of the frame; `pad`: shadow margin on each side, as a share of the frame width. */
type Framed = { url: string; ratio: number; pad: number };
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

  const look = museum.locate(item.id)?.node.id === node.id ? NEAR : FAR;
  const width = Math.min(look.maxWidth, look.maxHeight / picture.ratio);
  const height = width * picture.ratio;
  const pitch = Math.atan((look.bottom + height / 2 - EYE) / distance);
  // The marker is a vertical plane centred on the sphere, at SPHERE_RADIUS·cos(pitch) from the vertical axis.
  const scale = (100 * SPHERE_RADIUS * Math.cos(pitch)) / distance;
  const pad = 2 * picture.pad * width;   // the texture's shadow margin, around the frame
  return {
    id: `${node.id}::${item.id}::picture`,
    imageLayer: picture.url,
    position: { yaw: rad(marker.yaw), pitch },
    size: { width: (width + pad) * scale, height: (height + pad) * scale },
    // Nearer pictures are drawn over farther ones (3D markers are drawn in zIndex order, without depth test).
    zIndex: Math.round(1000 / distance),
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

  const fw = w + 2 * edge;
  const fh = h + 2 * edge;
  const pad = Math.round(Math.max(fw, fh) * SHADOW);

  const canvas = document.createElement('canvas');
  canvas.width = fw + 2 * pad;
  canvas.height = fh + 2 * pad;
  const ctx = canvas.getContext('2d')!;
  // Soft shadow under the frame: where two pictures overlap, it shows which one hangs in front.
  ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
  ctx.shadowBlur = pad * 0.8;
  ctx.shadowOffsetY = pad * 0.25;
  ctx.fillStyle = '#2b2823';
  ctx.fillRect(pad, pad, fw, fh);
  ctx.shadowColor = 'transparent';
  ctx.translate(pad, pad);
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
  return { url: URL.createObjectURL(blob), ratio: fh / fw, pad: pad / fw };
}
