// Shape of the museum data: src/data/museum.json (index) and src/data/rooms/<id>.json (one file per room).
// TypeScript types are inferred from these schemas: never declare them by hand.
// Cross-references (links, markers, entry nodes…) are checked in validate.ts.

import { z } from 'zod';

export const Id = z
  .string()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'expected lowercase letters, digits and dashes (e.g. "energie-entree")')
  .describe('Lowercase words separated by dashes. Node ids also appear in URLs (/#energie-entree).');

const Text = (max: number) => z.string().trim().min(1).max(max);

const Yaw = z
  .number()
  .min(-180)
  .max(180)
  .describe('Horizontal angle in degrees, positive = clockwise. On a real panorama: 0 = centre of the image. On a placeholder: direction on the plan, 0 = top of the plan.');
const Pitch = z.number().min(-90).max(90).describe('Vertical angle in degrees: 0 = horizon, positive = up.');

export const MUSEUM_YEARS = { min: 2006, max: 2046 } as const;
/** Last year of real achievements; later years are fiction. */
export const LAST_REAL_YEAR = 2026;

export const RoomSchema = z.strictObject({
  id: Id,
  kind: z.enum(['hall', 'theme']).describe('hall: welcome hall, no theme. theme: themed room.'),
  name: Text(60),
  tagline: Text(120),
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/, 'expected a hex colour such as "#d39b2a"')
    .describe('Accent colour of the room.'),
  entryNode: Id.describe('Node where the visitor lands when jumping to this room (room menu, MCP).'),
});

export const LinkSchema = z.strictObject({
  to: Id.describe('Id of the target node.'),
  yaw: Yaw.optional().describe('Direction of the door, measured on the panorama (0 = centre of the image). Omit it to use the direction of the target on the plan (placeholder panoramas).'),
  pitch: Pitch.default(-5),
});

export const MarkerSchema = z.strictObject({
  item: Id.describe('Id of the exhibited item.'),
  yaw: Yaw,
  pitch: Pitch,
});

export const NodeSchema = z.strictObject({
  id: Id,
  room: Id,
  name: Text(80),
  panorama: z
    .string()
    .regex(/^\/panoramas\/[a-z0-9-]+\.(webp|jpg)$/, 'expected "/panoramas/<name>.webp"')
    .nullable()
    .describe('Equirectangular 2:1 panorama in public/panoramas/. null = generated placeholder.'),
  plan: z
    .strictObject({ x: z.number().min(0).max(100), y: z.number().min(0).max(100) })
    .describe('Position on the plan, from 0 to 100 on both axes (y grows downwards).'),
  links: z.array(LinkSchema).min(1),
  markers: z.array(MarkerSchema).default([]).describe('Showcases of the items exhibited at this node: one per item, in a single node.'),
  visible: z
    .array(MarkerSchema)
    .default([])
    .describe('Showcases of other nodes of the same room that can be seen from this one, with their direction on this panorama. Clickable like markers.'),
  slotMachine: z
    .strictObject({ yaw: Yaw, pitch: Pitch })
    .optional()
    .describe('Direction of a slot machine seen from this node: a point on it opens the game that sends the visitor to a room drawn at random.'),
});

export const ItemSchema = z.strictObject({
  id: Id,
  title: Text(100),
  year: z.int().min(MUSEUM_YEARS.min).max(MUSEUM_YEARS.max),
  authors: Text(150),
  summary: Text(500).describe('2-3 sentences.'),
  anecdote: Text(300).describe('"Le saviez-vous ?", 1-2 sentences.'),
  image: z
    .string()
    .regex(/^\/images\/(?:[a-z0-9-]+\/)?[a-z0-9-]+\.(webp|jpg|png)$/, 'expected "/images/<room-id>/<item-id>.webp"')
    .nullable()
    .default(null)
    .describe(
      'Picture of the item, in public/images/<room-id>/: shown on its sheet and hung above its showcase in the panorama. null = not made yet.',
    ),
  source: z
    .enum(['reel', 'fiction'])
    .describe('Internal, never displayed: reel (up to 2026, facts checked by a human) or fiction (2027 and later).'),
});

const MetaSchema = z.strictObject({
  title: Text(100),
  subtitle: Text(100),
  startNode: Id.describe('Node where a new visit starts.'),
});

/** src/data/museum.json: museum metadata and the ordered list of rooms. */
export const MuseumIndexSchema = z.strictObject({
  $schema: z.string().optional(),
  meta: MetaSchema,
  rooms: z
    .array(Id)
    .min(1)
    .describe('Room ids, in display order. Each one is described in src/data/rooms/<id>.json.'),
});

/** src/data/rooms/<id>.json: one room, its nodes and the items exhibited in it. */
export const RoomFileSchema = RoomSchema.extend({
  $schema: z.string().optional(),
  nodes: z.array(NodeSchema.omit({ room: true })).min(1).describe('Nodes of the room. Their room is the file.'),
  items: z.array(ItemSchema).default([]).describe('Items exhibited in this room (each one by a marker of a node).'),
});

/** The whole museum, assembled from museum.json and the room files. */
export const MuseumSchema = z.strictObject({
  meta: MetaSchema,
  rooms: z.array(RoomSchema).min(1),
  nodes: z.array(NodeSchema).min(1),
  items: z.array(ItemSchema),
});

export type RoomData = z.output<typeof RoomSchema>;
export type LinkData = z.output<typeof LinkSchema>;
export type MarkerData = z.output<typeof MarkerSchema>;
export type NodeData = z.output<typeof NodeSchema>;
export type Item = z.output<typeof ItemSchema>;
export type MuseumData = z.output<typeof MuseumSchema>;
