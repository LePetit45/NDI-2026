// Generated equirectangular (2:1) panorama for a node that has no real image yet (`"panorama": null`).
// Doors, showcases and angle marks are drawn at the angles of the museum data:
// it doubles as a calibration aid when placing links and markers.

import type { Museum, MuseumNode } from '../data/museum.ts';

const W = 4096;
const H = 2048;

/** Image x for a yaw: 0° (top of the plan) is the centre of the image. */
const x = (yaw: number) => W * (0.5 + yaw / 360);
const y = (pitch: number) => H * (0.5 - pitch / 180);
/** Pixels per horizontal degree. */
const DEG = W / 360;

const WALL_TOP = 34;
const FLOOR = -12;

const INK = '#2b2823';
const WALL = '#ece8df';
const CEILING = '#f7f5f0';
const FLOOR_COLOR = '#b7a58a';

const cache = new Map<string, Promise<string>>();

/** Object URL of the generated panorama, rendered once per node. */
export function placeholderPanorama(museum: Museum, node: MuseumNode): Promise<string> {
  let url = cache.get(node.id);
  if (!url) {
    url = render(museum, node);
    cache.set(node.id, url);
  }
  return url;
}

async function render(museum: Museum, node: MuseumNode): Promise<string> {
  const room = museum.getRoom(node.room)!;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;

  // Background: light ceiling, warm walls lightly tinted by the room colour, floor.
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, CEILING);
  bg.addColorStop(y(WALL_TOP) / H, mix(room.color, CEILING, 0.04));
  bg.addColorStop(y(FLOOR) / H - 0.001, mix(room.color, WALL, 0.1));
  bg.addColorStop(y(FLOOR) / H, FLOOR_COLOR);
  bg.addColorStop(1, mix('#000000', FLOOR_COLOR, 0.35));
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Accent band at the top of the walls.
  ctx.fillStyle = alpha(room.color, 0.75);
  ctx.fillRect(0, y(WALL_TOP) - 4, W, 8);

  // Floor boards (depth cues).
  [-16, -21, -28, -38, -52, -70].forEach((p, i) => {
    ctx.strokeStyle = `rgba(60, 45, 25, ${0.22 - i * 0.025})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, y(p));
    ctx.lineTo(W, y(p));
    ctx.stroke();
  });

  // Pilasters every 30°.
  ctx.strokeStyle = 'rgba(43, 40, 35, 0.07)';
  ctx.lineWidth = 6;
  for (let yaw = -180; yaw < 180; yaw += 30) {
    ctx.beginPath();
    ctx.moveTo(x(yaw), y(WALL_TOP - 2));
    ctx.lineTo(x(yaw), y(FLOOR));
    ctx.stroke();
  }

  // Skirting board and angle marks (calibration aid).
  ctx.fillStyle = mix(room.color, INK, 0.35);
  ctx.fillRect(0, y(FLOOR) - 3, W, 6);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  for (let yaw = -180; yaw < 180; yaw += 15) {
    ctx.fillStyle = 'rgba(43, 40, 35, 0.45)';
    ctx.fillRect(x(yaw) - 1, y(FLOOR) + 4, 2, yaw % 45 === 0 ? 26 : 12);
    if (yaw % 45 === 0) {
      ctx.font = '600 22px system-ui, sans-serif';
      wrapped(ctx, () => ctx.fillText(`${yaw}°`, x(yaw), y(FLOOR) + 34));
    }
  }

  // Doors to the linked nodes.
  for (const link of node.links) {
    const target = museum.getNode(link.to);
    if (!target) continue;
    const targetRoom = museum.getRoom(target.room)!;
    const cx = x(link.yaw);
    const w = 22 * DEG;
    const top = y(22);
    const bottom = y(FLOOR);
    wrapped(ctx, () => {
      const g = ctx.createLinearGradient(0, top, 0, bottom);
      g.addColorStop(0, mix(targetRoom.color, '#ffffff', 0.25));
      g.addColorStop(1, mix(targetRoom.color, '#ffffff', 0.08));
      ctx.fillStyle = g;
      roundRect(ctx, cx - w / 2, top, w, bottom - top, 12);
      ctx.fill();
      ctx.strokeStyle = targetRoom.color;
      ctx.lineWidth = 8;
      ctx.stroke();

      ctx.textBaseline = 'middle';
      ctx.fillStyle = INK;
      ctx.font = '600 50px Georgia, serif';
      ctx.fillText(targetRoom.name.toUpperCase(), cx, y(11));
      ctx.font = '400 30px system-ui, sans-serif';
      ctx.fillStyle = 'rgba(43, 40, 35, 0.75)';
      ctx.fillText(target.name, cx, y(6));
    });
  }

  // Showcases of the exhibited items.
  for (const marker of node.markers) {
    const item = museum.getItem(marker.item);
    if (!item) continue;
    const cx = x(marker.yaw);
    const w = 16 * DEG;
    // Year above the marker, title below: the marker never hides the text.
    const top = y(marker.pitch + 11);
    const bottom = y(marker.pitch - 15);
    wrapped(ctx, () => {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.7)';
      roundRect(ctx, cx - w / 2, top, w, bottom - top, 6);
      ctx.fill();
      ctx.strokeStyle = alpha(room.color, 0.8);
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.textBaseline = 'middle';
      ctx.fillStyle = mix(room.color, INK, 0.6);
      ctx.font = '700 60px Georgia, serif';
      ctx.fillText(String(item.year), cx, y(marker.pitch + 7));
      ctx.fillStyle = INK;
      ctx.font = '500 26px system-ui, sans-serif';
      wrapText(ctx, item.title, cx, y(marker.pitch - 9), w - 40, 32);
    });
  }

  // Room name as a frieze, and a "provisional" label.
  ctx.textBaseline = 'middle';
  for (const yaw of [-135, -45, 45, 135]) {
    wrapped(ctx, () => {
      ctx.font = '600 60px Georgia, serif';
      ctx.fillStyle = mix(room.color, INK, 0.5);
      ctx.fillText(room.name.toUpperCase(), x(yaw), y(28));
      ctx.font = '500 24px ui-monospace, monospace';
      ctx.fillStyle = 'rgba(43, 40, 35, 0.35)';
      ctx.fillText(`PANORAMA PROVISOIRE · ${node.id}`, x(yaw), y(-30));
    });
  }

  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error(`placeholder panorama for "${node.id}"`))), 'image/jpeg', 0.88),
  );
  return URL.createObjectURL(blob);
}

// ——— drawing helpers ———

/** Draws three times (shifted by ±360°) so that shapes crossing the left/right seam wrap around. */
function wrapped(ctx: CanvasRenderingContext2D, draw: () => void) {
  for (const dx of [-W, 0, W]) {
    ctx.save();
    ctx.translate(dx, 0);
    draw();
    ctx.restore();
  }
}

function roundRect(ctx: CanvasRenderingContext2D, x0: number, y0: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x0, y0, w, h, r);
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, cx: number, cy: number, maxW: number, lineHeight: number) {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxW && line) {
      lines.push(line);
      line = word;
    } else line = test;
  }
  lines.push(line);
  lines.forEach((l, i) => ctx.fillText(l, cx, cy + (i - (lines.length - 1) / 2) * lineHeight));
}

function hexToRgb(hex: string): [number, number, number] {
  const n = Number.parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function alpha(hex: string, a: number) {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r},${g},${b},${a})`;
}

/** `t` parts of hexA for `1 - t` parts of hexB. */
function mix(hexA: string, hexB: string, t: number) {
  const a = hexToRgb(hexA);
  const b = hexToRgb(hexB);
  return `rgb(${a.map((v, i) => Math.round(v * t + b[i] * (1 - t))).join(',')})`;
}
