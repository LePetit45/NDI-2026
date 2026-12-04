"""Museum floor plan for the Blender build, read from the museum data.

Rooms, positions and exhibits come from src/data/museum.json and
src/data/rooms/<id>.json (the single source of truth). This module only turns
them into architecture:

- the hall (kind "hall") is a square room on its node;
- themed rooms form a ring around it. Each room is the sector of the ring
  centred on its nodes, so a camera stands exactly on each node of the plan;
- a link between two nodes of neighbouring rooms becomes a door in their
  shared wall, a link to the hall becomes a door towards the hall vestibule.

World coordinates are metres: +Y is the top of the plan (yaw 0), +X its right
(yaw 90). Each ring room is built in a local frame where the museum centre is
the origin and the room's bisector is +Y, then rotated into place.
"""

import json
import math
import os
from dataclasses import dataclass, field

from .builder import Frame, convex_hull, line_intersection
from .paths import REPO_ROOT, contained, data_file

SCALE = 0.6          # metres per plan unit (plan is 0-100)
RING_IN = 13.0       # inner wall axis of the ring, from the hall node (m)
RING_OUT = 23.0      # outer wall axis of the ring
HALF_WALL = 0.5
HALL_HALF = 8.0      # half size of the square hall interior
EYE = 1.6
DOOR_W = 2.4
DOOR_SPRING = 2.6


@dataclass
class Door:
    wall: str            # wall name in the room
    u: float             # centre, distance along the wall frame
    to: str              # target room id
    width: float = DOOR_W
    spring: float = DOOR_SPRING
    world: tuple = (0.0, 0.0)   # centre on the wall axis, world coordinates


@dataclass
class Camera:
    node: str
    world: tuple          # (x, y)
    local: tuple          # (x, y) in room frame
    markers: list         # [(item, yaw, pitch)]
    links: list           # [target node id]


@dataclass
class Room:
    id: str
    kind: str
    name: str
    tagline: str
    color: str
    phi: float = 0.0              # rotation of the local frame (radians, bearing)
    interior: list = field(default_factory=list)   # CCW polygon (local)
    footprint: list = field(default_factory=list)  # masonry polygon (local)
    walls: dict = field(default_factory=dict)      # name -> Frame
    doors: list = field(default_factory=list)
    cameras: list = field(default_factory=list)
    vault: str = 'barrel-x'       # 'barrel-x' (ring) or 'groin' (hall)
    spring: float = 4.6
    radius: float = 4.5
    center_cross: float = 15.0    # local y of the barrel axis
    vestibule: list = field(default_factory=list)  # hall only
    order: int = 0

    def to_local(self, p):
        c, s = math.cos(self.phi), math.sin(self.phi)
        x, y = p
        return (x * c - y * s, x * s + y * c)

    def to_world(self, p):
        c, s = math.cos(-self.phi), math.sin(-self.phi)
        x, y = p
        return (x * c - y * s, x * s + y * c)

    def dir_to_local(self, yaw_deg):
        y = math.radians(yaw_deg)
        return self.to_local((math.sin(y), math.cos(y)))


def data_dir():
    return contained(os.path.join(REPO_ROOT, 'src', 'data'))


def load_data():
    base = data_dir()
    with open(contained(os.path.join(base, 'museum.json'), base), encoding='utf-8') as f:
        museum = json.load(f)
    rooms_dir = contained(os.path.join(base, 'rooms'), base)
    rooms = []
    for rid in museum['rooms']:
        # Room ids come from the data: validated before they become file names.
        with open(data_file(rooms_dir, rid), encoding='utf-8') as f:
            rooms.append(json.load(f))
    return museum, rooms


def bearing(dx, dy):
    return math.atan2(dx, dy)


def build_layout():
    museum, data = load_data()
    hall_data = next(r for r in data if r['kind'] == 'hall')
    hall_node = hall_data['nodes'][0]
    origin = hall_node['plan']

    def world(plan):
        return ((plan['x'] - origin['x']) * SCALE, (origin['y'] - plan['y']) * SCALE)

    node_room = {n['id']: r['id'] for r in data for n in r['nodes']}

    rooms = []
    for i, d in enumerate(data):
        rooms.append(Room(d['id'], d['kind'], d['name'], d['tagline'], d['color'], order=i))
    by_id = {r.id: r for r in rooms}

    # Bisector of each themed room: circular mean of its nodes' bearings.
    ring = [r for r in rooms if r.kind != 'hall']
    for r in ring:
        d = next(x for x in data if x['id'] == r.id)
        sx = sum(math.sin(bearing(*world(n['plan']))) for n in d['nodes'])
        cy = sum(math.cos(bearing(*world(n['plan']))) for n in d['nodes'])
        r.phi = math.atan2(sx, cy)
    ring.sort(key=lambda r: r.phi % (2 * math.pi))
    n = len(ring)
    for k, r in enumerate(ring):
        prev_, next_ = ring[k - 1], ring[(k + 1) % n]
        r.half_left = _angle_gap(prev_.phi, r.phi) / 2
        r.half_right = _angle_gap(r.phi, next_.phi) / 2
        r.left_room, r.right_room = prev_.id, next_.id
        _ring_geometry(r)

    hall = by_id[hall_data['id']]
    _hall_geometry(hall, ring)

    # Cameras
    for d in data:
        r = by_id[d['id']]
        for node in d['nodes']:
            w = world(node['plan'])
            r.cameras.append(Camera(node['id'], w, r.to_local(w),
                                    [(m['item'], m['yaw'], m.get('pitch', 0))
                                     for m in node.get('markers', [])],
                                    [l['to'] for l in node['links']]))

    node_world = {c.node: c.world for r in rooms for c in r.cameras}
    # Doors from links
    for r in ring:
        for cam in r.cameras:
            for target in cam.links:
                other = node_room[target]
                if other == r.id or any(dr.to == other for dr in r.doors):
                    continue
                if other == hall.id:
                    tgt_local = r.to_local(next(c.world for c in hall.cameras if c.node == target))
                    _door_to_hall(r, cam.local, tgt_local, other)
                elif other in (r.right_room, r.left_room):
                    wall = 'right' if other == r.right_room else 'left'
                    _door_end_wall(r, wall, other, cam.local, r.to_local(node_world[target]))
                else:
                    print(f'[museum] link {cam.node} -> {target}: rooms are not neighbours, no door')

    hall.ring_doors = [(r, dr) for r in ring for dr in r.doors if dr.to == hall.id]
    _hall_vestibule(hall)
    return museum, rooms


def _angle_gap(a, b):
    d = (b - a) % (2 * math.pi)
    return d


def _ring_geometry(r):
    yi, yo = RING_IN + HALF_WALL, RING_OUT - HALF_WALL
    gl, gr = -r.half_left, r.half_right
    # Radial wall axes through the origin, as (point, direction)
    left_dir = (math.sin(gl), math.cos(gl))
    right_dir = (math.sin(gr), math.cos(gr))
    # Inward offsets of the faces
    left_n = (math.cos(gl), -math.sin(gl))
    right_n = (-math.cos(gr), math.sin(gr))
    lp = (left_n[0] * HALF_WALL, left_n[1] * HALF_WALL)
    rp = (right_n[0] * HALF_WALL, right_n[1] * HALF_WALL)
    A = line_intersection((0, yi), (1, 0), lp, left_dir)
    B = line_intersection((0, yi), (1, 0), rp, right_dir)
    C = line_intersection((0, yo), (1, 0), rp, right_dir)
    D = line_intersection((0, yo), (1, 0), lp, left_dir)
    r.interior = [A, B, C, D]
    fi, fo = RING_IN - HALF_WALL, RING_OUT + HALF_WALL
    r.footprint = [line_intersection((0, fi), (1, 0), (0, 0), left_dir),
                   line_intersection((0, fi), (1, 0), (0, 0), right_dir),
                   line_intersection((0, fo), (1, 0), (0, 0), right_dir),
                   line_intersection((0, fo), (1, 0), (0, 0), left_dir)]
    r.walls = {'inner': Frame(A, B, 'inner'), 'right': Frame(B, C, 'right'),
               'outer': Frame(C, D, 'outer'), 'left': Frame(D, A, 'left')}
    r.radius = (yo - yi) / 2
    r.center_cross = (yo + yi) / 2
    r.vault = 'barrel-x'
    r.spring = 4.6
    r.end_scale = {'left': 1 / math.cos(gl), 'right': 1 / math.cos(gr)}


def _door_end_wall(r, wall, other, cam_local, target_local):
    """Door where the straight line between the two nodes crosses the wall,
    so the door is seen exactly in the direction of the next node."""
    f = r.walls[wall]
    d = (target_local[0] - cam_local[0], target_local[1] - cam_local[1])
    p = line_intersection(cam_local, d, f.p0, f.dir)
    u = min(max(f.u_of(p), DOOR_W / 2 + 0.6), f.length - DOOR_W / 2 - 0.6)
    p = f(u, 0, 0)
    door = Door(wall, u, other)
    door.world = r.to_world((p.x, p.y))
    r.doors.append(door)


def _door_to_hall(r, cam_local, hall_local, other):
    f = r.walls['inner']
    d = (cam_local[0] - hall_local[0], cam_local[1] - hall_local[1])
    p = line_intersection(hall_local, d, (0, RING_IN), (1, 0))
    door = Door('inner', f.u_of(p), other)
    door.world = r.to_world(p)
    r.doors.append(door)


def _hall_geometry(hall, ring):
    h = HALL_HALF
    hall.phi = 0.0
    hall.interior = [(-h, -h), (h, -h), (h, h), (-h, h)]
    hall.walls = {'S': Frame((-h, -h), (h, -h), 'S'), 'E': Frame((h, -h), (h, h), 'E'),
                  'N': Frame((h, h), (-h, h), 'N'), 'W': Frame((-h, h), (-h, -h), 'W')}
    # Masonry: the core inside the ring (polygon of the ring's inner faces).
    core = []
    m = len(ring)
    for k in range(m):
        a, b = ring[k], ring[(k + 1) % m]
        pa = a.to_world((0, RING_IN - HALF_WALL))
        da = a.to_world((1, 0))
        pb = b.to_world((0, RING_IN - HALF_WALL))
        db = b.to_world((1, 0))
        core.append(line_intersection(pa, da, pb, db))
    hall.footprint = core
    hall.vault = 'groin'
    hall.spring = 6.0
    hall.radius = h
    hall.center_cross = 0.0


def _hall_vestibule(hall):
    """Passage from the hall to the doors of the ring (towards the hall)."""
    pts = []
    for r, dr in hall.ring_doors:
        f = r.walls['inner']
        for s in (-1, 1):
            # 0.2 m past the outer face of the inner wall: no coplanar faces
            p = f(dr.u + s * (dr.width / 2 + 0.15), -0.8, 0)
            pts.append(r.to_world((p.x, p.y)))
    if not pts:
        return
    # Opening in the hall wall facing the doors
    cx = sum(p[0] for p in pts) / len(pts)
    cy = sum(p[1] for p in pts) / len(pts)
    side = max(('N', (0, 1)), ('S', (0, -1)), ('E', (1, 0)), ('W', (-1, 0)),
               key=lambda w: w[1][0] * cx + w[1][1] * cy)
    hall.vestibule_wall = side[0]
    h = HALL_HALF
    nx, ny = side[1]
    half = min(h - 1.2, max(abs(p[0] * ny + p[1] * nx) for p in pts) + 0.3)
    tx, ty = ny, nx   # along the wall
    a = (nx * (h - 0.1) - tx * half, ny * (h - 0.1) - ty * half)
    b = (nx * (h - 0.1) + tx * half, ny * (h - 0.1) + ty * half)
    hall.vestibule = convex_hull(pts + [a, b])
    hall.vestibule_half = half
