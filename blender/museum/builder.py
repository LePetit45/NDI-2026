"""Small mesh helpers: everything is built from extruded 2D polygons."""

import math

import bmesh
import bpy
from mathutils import Vector


class MeshBuilder:
    """Accumulates prisms into one bmesh, then turns it into one object."""

    def __init__(self):
        self.bm = bmesh.new()

    def prism(self, pts, mapper, t0, t1, smooth_sides=False):
        """Extrude a closed 2D polygon `pts` [(a, b), ...] from t0 to t1.

        `mapper(a, b, t)` returns the position of a local point.
        """
        bm = self.bm
        bottom = [bm.verts.new(mapper(a, b, t0)) for a, b in pts]
        top = [bm.verts.new(mapper(a, b, t1)) for a, b in pts]
        n = len(pts)
        faces = [bm.faces.new(bottom[::-1]), bm.faces.new(top)]
        for i in range(n):
            j = (i + 1) % n
            f = bm.faces.new((bottom[i], bottom[j], top[j], top[i]))
            f.smooth = smooth_sides
            faces.append(f)
        bmesh.ops.recalc_face_normals(bm, faces=faces)
        return faces

    def box(self, x0, x1, y0, y1, z0, z1):
        x0, x1 = sorted((x0, x1))
        y0, y1 = sorted((y0, y1))
        z0, z1 = sorted((z0, z1))
        self.prism([(x0, y0), (x1, y0), (x1, y1), (x0, y1)],
                   lambda a, b, t: (a, b, t), z0, z1)

    def sphere(self, center, radius, subdiv=2):
        res = bmesh.ops.create_icosphere(self.bm, subdivisions=subdiv, radius=radius)
        for v in res['verts']:
            v.co += Vector(center)
        for f in {f for v in res['verts'] for f in v.link_faces}:
            f.smooth = True

    def to_mesh(self, name, sharp_angle=35.0):
        mesh = bpy.data.meshes.new(name)
        mark_sharp(self.bm, sharp_angle)
        self.bm.to_mesh(mesh)
        self.bm.free()
        return mesh

    def to_object(self, name, material, collection, sharp_angle=35.0):
        mesh = self.to_mesh(name, sharp_angle)
        if material is not None:
            mesh.materials.append(material)
        obj = bpy.data.objects.new(name, mesh)
        collection.objects.link(obj)
        return obj


def mark_sharp(bm, angle_deg):
    """Flat-shade hard edges, smooth-shade curved surfaces."""
    limit = math.radians(angle_deg)
    bm.normal_update()
    for e in bm.edges:
        if len(e.link_faces) == 2:
            e.smooth = e.calc_face_angle(0) < limit
        else:
            e.smooth = False


class Frame:
    """Local frame on a wall face.

    The wall face goes from p0 to p1 (2D, room coordinates). u is the distance
    from p0 along the wall, v the distance into the room, z the height.
    Walls are listed counter-clockwise, so the room is on the left.
    """

    def __init__(self, p0, p1, name=''):
        self.p0 = Vector((p0[0], p0[1]))
        self.p1 = Vector((p1[0], p1[1]))
        d = self.p1 - self.p0
        self.length = d.length
        self.dir = d / self.length
        self.n = Vector((-self.dir.y, self.dir.x))
        self.name = name

    def __call__(self, u, v, z):
        p = self.p0 + self.dir * u + self.n * v
        return Vector((p.x, p.y, z))

    def u_of(self, point):
        """Projection of a 2D point on the wall axis."""
        return (Vector((point[0], point[1])) - self.p0).dot(self.dir)

    def box(self, mb, u0, u1, v0, v1, z0, z1):
        mb.prism([(u0, v0), (u1, v0), (u1, v1), (u0, v1)],
                 lambda a, b, t: self(a, b, t), z0, z1)

    def wall_prism(self, mb, pts_uz, v0, v1, smooth=False):
        """Polygon drawn on the wall (u, z), extruded into the room (v)."""
        mb.prism(pts_uz, lambda a, b, t: self(a, t, b), v0, v1, smooth_sides=smooth)

    def arch(self, mb, u_center, z_spring, r_in, r_out, v0, v1, segments=48, sx=1.0):
        """Semicircular (or elliptical when sx != 1) arch ring on the wall."""
        outer = [(u_center + sx * r_out * math.cos(math.pi * i / segments),
                  z_spring + r_out * math.sin(math.pi * i / segments))
                 for i in range(segments + 1)]
        inner = [(u_center + sx * r_in * math.cos(math.pi * i / segments),
                  z_spring + r_in * math.sin(math.pi * i / segments))
                 for i in range(segments, -1, -1)]
        self.wall_prism(mb, outer + inner, v0, v1, smooth=True)

    def rotation_z(self):
        """Z rotation for an object whose front (-Y) must face into the room."""
        return math.atan2(self.n.y, self.n.x) + math.pi / 2


def new_object(name, mb, collection, material=None):
    return mb.to_object(name, material, collection)


def cylinder_mesh(mb, radius, center, axis_dir, length, segments=64, smooth=True):
    """Closed cylinder along any direction."""
    axis = Vector(axis_dir).normalized()
    a = axis.orthogonal().normalized()
    b = axis.cross(a)
    c = Vector(center)
    pts = [(radius * math.cos(2 * math.pi * i / segments),
            radius * math.sin(2 * math.pi * i / segments)) for i in range(segments)]
    mb.prism(pts, lambda x, y, t: c + a * x + b * y + axis * t, -length / 2, length / 2,
             smooth_sides=smooth)


def clipped_barrel(mb, poly, axis, center_cross, spring, radius, segments=128):
    """Barrel vault volume along local 'x' or 'y', clipped by a vertical
    convex polygon (the room footprint). The caps lie on the end walls."""
    def bounds(c):
        # Extent of the polygon along the barrel axis at cross coordinate c.
        vals = []
        n = len(poly)
        for i in range(n):
            (x0, y0), (x1, y1) = poly[i], poly[(i + 1) % n]
            if axis == 'x':
                a0, a1, c0, c1 = x0, x1, y0, y1
            else:
                a0, a1, c0, c1 = y0, y1, x0, x1
            if (c0 - c) * (c1 - c) <= 0 and c0 != c1:
                t = (c - c0) / (c1 - c0)
                vals.append(a0 + t * (a1 - a0))
        if len(vals) < 2:
            return None
        return min(vals) - 0.001, max(vals) + 0.001

    # Upper half-disc only: below the springing line the room is a plain prism,
    # so the end caps never paint the vault material on the walls below.
    ring = []
    for i in range(segments + 1):
        ang = math.pi * i / segments
        c = center_cross + radius * math.cos(ang)
        z = spring + radius * math.sin(ang)
        ring.append((c, z))
    # Close the half-disc just below the springing line (overlaps the room prism).
    ring += [(center_cross - radius, spring - 0.02), (center_cross + radius, spring - 0.02)]
    lo, hi = [], []
    cross_vals = [p[0] for p in poly] if axis == 'y' else [p[1] for p in poly]
    cmin, cmax = min(cross_vals), max(cross_vals)
    for c, z in ring:
        cc = min(max(c, cmin + 1e-4), cmax - 1e-4)
        bnd = bounds(cc)
        if axis == 'x':
            lo.append(Vector((bnd[0], cc, z)))
            hi.append(Vector((bnd[1], cc, z)))
        else:
            lo.append(Vector((cc, bnd[0], z)))
            hi.append(Vector((cc, bnd[1], z)))
    bm = mb.bm
    vlo = [bm.verts.new(p) for p in lo]
    vhi = [bm.verts.new(p) for p in hi]
    faces = [bm.faces.new(vlo[::-1]), bm.faces.new(vhi)]
    n = len(ring)
    for i in range(n):
        j = (i + 1) % n
        f = bm.faces.new((vlo[i], vlo[j], vhi[j], vhi[i]))
        f.smooth = True
        faces.append(f)
    bmesh.ops.recalc_face_normals(bm, faces=faces)


def fluted_profile(width, depth, flutes, groove_r, steps=8):
    """Pilaster cross-section (u across, v out of the wall) with Greek flutes."""
    pts = [(-width / 2, 0.0), (-width / 2, depth)]
    margin = width * 0.12
    pitch = (width - 2 * margin) / flutes
    for k in range(flutes):
        c = -width / 2 + margin + pitch * (k + 0.5)
        for i in range(steps + 1):
            a = math.pi * i / steps
            pts.append((c - groove_r * math.cos(a), depth - groove_r * math.sin(a)))
    pts += [(width / 2, depth), (width / 2, 0.0)]
    return pts


def hex_to_linear(hex_color):
    h = hex_color.lstrip('#')
    srgb = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in srgb)


def line_intersection(p, d, q, e):
    """Intersection of lines p + t d and q + s e (2D)."""
    den = d[0] * e[1] - d[1] * e[0]
    t = ((q[0] - p[0]) * e[1] - (q[1] - p[1]) * e[0]) / den
    return (p[0] + t * d[0], p[1] + t * d[1])


def convex_hull(points):
    pts = sorted(set((round(x, 6), round(y, 6)) for x, y in points))
    if len(pts) <= 2:
        return pts

    def cross(o, a, b):
        return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
    lower, upper = [], []
    for p in pts:
        while len(lower) >= 2 and cross(lower[-2], lower[-1], p) <= 0:
            lower.pop()
        lower.append(p)
    for p in reversed(pts):
        while len(upper) >= 2 and cross(upper[-2], upper[-1], p) <= 0:
            upper.pop()
        upper.append(p)
    return lower[:-1] + upper[:-1]   # counter-clockwise
