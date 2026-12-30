"""The kid, modelled in Blender and written out as a skinned mesh for the game's toon renderer.

    pip install bpy        (Blender as a Python module; free, GPL)
    python game/assets/kid.py          writes game/assets/kid.mesh.js

Built in the game's own coordinates: x the way the kid faces, y up, z to their right; the rest pose and the ten bones are those of
kidSpec in game/kid.js, so that K.character's bone matrices move the mesh as they move the splats.
Each vertex: position, normal, a colour role (the game gives each role a colour, so one mesh serves both players), two bones and the
blend between them, how shut in it is (ambient occlusion, cast with Blender's BVH), and whether it takes an ink line."""
import base64
import math
import os
import struct

import bpy  # noqa: I001 (first: it brings bmesh and mathutils with it)
import bmesh
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

ROLES = ['skin', 'blush', 'hair', 'hoodie', 'trim', 'shorts', 'shortsTrim', 'shoe', 'white', 'cap', 'capTrim', 'eyeWhite', 'iris',
         'ink', 'mouth', 'pack', 'packDark', 'frame', 'grip', 'string', 'stripe', 'sole']
ROLE = {n: i for i, n in enumerate(ROLES)}
ROOT, CHEST, HEM, HEAD, LEGL, LEGR, FOOTL, FOOTR, ARM, ITEM = range(10)

VERTS, TRIS = [], []   # vertex: [pos, normal, role, boneA, boneB, weight of B, outline]


def V(*a):
    return Vector(a)


def add(points, faces, role, bone, outline=True, normals=None, smooth=True):
    """Put a part in. points: Vectors; faces: index tuples; bone: a bone, or f(p) -> (a, b, w)."""
    me = bpy.data.meshes.new('part')
    me.from_pydata([tuple(p) for p in points], [], faces)
    me.update()
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    bm.normal_update()
    bm.verts.ensure_lookup_table()
    base = len(VERTS)
    for i, v in enumerate(bm.verts):
        p = v.co.copy()
        n = normals[i] if normals else v.normal.copy()
        a, b, w = bone(p) if callable(bone) else (bone, bone, 0.0)
        VERTS.append([p, n.normalized(), ROLE[role], a, b, w, outline])
    for f in bm.faces:
        TRIS.append(tuple(base + v.index for v in f.verts))
    bm.free()
    bpy.data.meshes.remove(me)


def outward(points, faces):
    """Turn a closed part's faces so that they look outward (by Blender's own recalculation)."""
    bm = bmesh.new()
    vs = [bm.verts.new(p) for p in points]
    for f in faces:
        try:
            bm.faces.new([vs[i] for i in f])
        except ValueError:
            pass
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.verts.index_update()
    out = [tuple(v.index for v in f.verts) for f in bm.faces]
    bm.free()
    return out


def ball(c, r, role, bone, sub=3, shape=None, outline=True, turn=None):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=1.0)
    bm.verts.ensure_lookup_table()
    pts = []
    for v in bm.verts:
        d = v.co.copy()
        q = V(d.x * r[0], d.y * r[1], d.z * r[2])
        if shape:
            q = shape(d, q)
        if turn:
            q = turn @ q
        pts.append(V(*c) + q)
    faces = [tuple(v.index for v in f.verts) for f in bm.faces]
    bm.free()
    add(pts, faces, role, bone, outline)


def frame_of(d):
    d = d.normalized()
    a = V(0, 0, 1) if abs(d.z) < 0.9 else V(1, 0, 0)
    u = d.cross(a).normalized()
    return u, d.cross(u).normalized()


def tube(path, radii, role, bone, n=12, flat=1.0, caps=True, outline=True, side=None):
    """A tube along a path, a radius at each point; flat squashes the second way across; side fixes the first way across."""
    path = [V(*p) for p in path]
    pts, faces = [], []
    prev_u = None
    for i, p in enumerate(path):
        d = path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]
        u, w = frame_of(d)
        if side is not None:
            u = (V(*side) - d.normalized() * V(*side).dot(d.normalized())).normalized()
            w = d.normalized().cross(u)
        elif prev_u is not None:
            u = (prev_u - d.normalized() * prev_u.dot(d.normalized())).normalized()
            w = d.normalized().cross(u)
        prev_u = u
        for k in range(n):
            a = 2 * math.pi * k / n
            pts.append(p + u * math.cos(a) * radii[i] + w * math.sin(a) * radii[i] * flat)
    for i in range(len(path) - 1):
        for k in range(n):
            a, b = i * n + k, i * n + (k + 1) % n
            faces.append((a, b, b + n, a + n))
    if caps:
        for end, i, step in ((0, 0, -1), (1, len(path) - 1, 1)):
            d = (path[i] - path[i - step]).normalized()
            c = len(pts)
            pts.append(path[i] + d * radii[i] * 0.7)
            for k in range(n):
                a, b = i * n + k, i * n + (k + 1) % n
                faces.append((a, b, c))
    add(pts, outward(pts, faces), role, bone, outline)


def smooth_path(p, n=10):
    """A curve through the points (Catmull-Rom), n steps between each."""
    p = [V(*q) for q in p]
    out = []
    for i in range(len(p) - 1):
        a, b, c, d = p[max(i - 1, 0)], p[i], p[i + 1], p[min(i + 2, len(p) - 1)]
        for k in range(n):
            t = k / n
            out.append(0.5 * ((2 * b) + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (-a + 3 * b - 3 * c + d) * t ** 3))
    out.append(p[-1])
    return out


def lathe(rings, role, bone, n=28, top=False, bottom=False, outline=True):
    """rings: (y, x centre, x radius, z radius), bottom to top."""
    pts, faces = [], []
    for y, cx, rx, rz in rings:
        for k in range(n):
            a = 2 * math.pi * k / n
            pts.append(V(cx + math.cos(a) * rx, y, math.sin(a) * rz))
    for i in range(len(rings) - 1):
        for k in range(n):
            a, b = i * n + k, i * n + (k + 1) % n
            faces.append((a, a + n, b + n, b))
    if bottom:
        faces.append(tuple(range(n)))
    if top:
        faces.append(tuple((len(rings) - 1) * n + k for k in range(n - 1, -1, -1)))
    add(pts, outward(pts, faces), role, bone, outline)


# ------------------------------------------------------------------ head and face
HC, HR = V(0.02, 1.2, 0), V(0.255, 0.245, 0.27)


def head_point(yaw, pitch, lift=0.0):
    """A point on the head: yaw to their right from straight ahead, pitch up (radians), lifted off the skin."""
    d = V(math.cos(pitch) * math.cos(yaw), math.sin(pitch), math.cos(pitch) * math.sin(yaw))
    s = 1.0
    if d.y < 0:
        s = 1.0 - 0.13 * (-d.y) ** 2  # a smaller chin
    p = V(d.x * HR.x * s, d.y * HR.y, d.z * HR.z * s)
    n = V(p.x / HR.x ** 2, p.y / HR.y ** 2, p.z / HR.z ** 2).normalized()
    return HC + p + n * lift, n


def decal(yaw, pitch, w, h, role, lift=0.004, tilt=0.0, rings=4, n=20):
    """An elliptical patch lying on the face: w, h its half sizes in radians."""
    pts, normals, faces = [], [], []
    ct, st = math.cos(tilt), math.sin(tilt)
    p, nn = head_point(yaw, pitch, lift)
    pts.append(p)
    normals.append(nn)
    for r in range(1, rings + 1):
        for k in range(n):
            a = 2 * math.pi * k / n
            x, y = math.cos(a) * w * r / rings, math.sin(a) * h * r / rings
            p, nn = head_point(yaw + x * ct - y * st, pitch + x * st + y * ct, lift)
            pts.append(p)
            normals.append(nn)
    for k in range(n):
        faces.append((0, 1 + (k + 1) % n, 1 + k))
    for r in range(rings - 1):
        for k in range(n):
            a, b = 1 + r * n + k, 1 + r * n + (k + 1) % n
            faces.append((a, b, b + n, a + n))
    add(pts, faces, role, HEAD, False, normals)


def stroke(points, width, role, lift=0.008):
    """A line drawn on the face through (yaw, pitch) points, tapering at the ends."""
    path = smooth_path([(a, b, 0) for a, b in points], 6)
    pts, normals, faces = [], [], []
    for i, q in enumerate(path):
        t = i / (len(path) - 1)
        d = path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]
        side = V(-d.y, d.x, 0).normalized()
        w = width * (0.35 + 0.65 * math.sin(math.pi * min(max(t, 0.06), 0.94)) ** 0.5)
        for s in (-1, 1):
            p, nn = head_point(q.x + side.x * w * s, q.y + side.y * w * s, lift)
            pts.append(p)
            normals.append(nn)
    for i in range(len(path) - 1):
        a = i * 2
        faces.append((a, a + 1, a + 3, a + 2))
    add(pts, faces, role, HEAD, False, normals)


def head():
    def chin(d, q):
        if d.y < 0:
            s = 1.0 - 0.13 * (-d.y) ** 2
            q.x *= s
            q.z *= s
        return q

    ball(HC, HR, 'skin', HEAD, 4, chin)
    ball((0.272, 1.145, 0), (0.028, 0.022, 0.028), 'skin', HEAD, 2, outline=False)  # nose
    for s in (-1, 1):
        ball((0.0, 1.17, s * 0.268), (0.05, 0.068, 0.032), 'skin', HEAD, 3)
        ball((0.012, 1.168, s * 0.292), (0.024, 0.037, 0.012), 'blush', HEAD, 2, outline=False)
        yaw = s * 0.40
        decal(yaw, -0.015, 0.155, 0.215, 'ink', 0.004)          # the rim of the eye
        decal(yaw, -0.030, 0.132, 0.183, 'eyeWhite', 0.006)
        decal(yaw - s * 0.012, -0.035, 0.108, 0.165, 'iris', 0.008)
        decal(yaw - s * 0.012, -0.040, 0.062, 0.100, 'ink', 0.010)
        decal(yaw - s * 0.052, 0.040, 0.040, 0.050, 'white', 0.012)   # the glint
        decal(yaw + s * 0.035, -0.115, 0.019, 0.024, 'white', 0.012)
        stroke([(s * 0.22, 0.175), (s * 0.40, 0.215), (s * 0.59, 0.155)], 0.028, 'ink', 0.014)   # lash
        stroke([(s * 0.23, 0.315), (s * 0.40, 0.360), (s * 0.58, 0.320)], 0.022, 'hair', 0.012)  # brow
        decal(s * 0.66, -0.235, 0.10, 0.052, 'blush', 0.004)
    # an open, happy mouth
    stroke([(-0.15, -0.345), (-0.07, -0.385), (0, -0.395), (0.07, -0.385), (0.15, -0.345)], 0.017, 'ink', 0.008)
    decal(0.0, -0.425, 0.068, 0.038, 'mouth', 0.007)


# ------------------------------------------------------------------ hair and cap
def lock(path, r, role='hair', flat=0.45, side=None, bone=HEAD, n=8):
    path = smooth_path(path, 6)
    radii = [r * (1.0 - (i / (len(path) - 1)) ** 1.7) + 0.004 for i in range(len(path))]
    tube(path, radii, role, bone, n, flat, True, True, side)


def hair():
    # the mass of it: a shell over the back and sides, open over the face
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=4, radius=1.0)
    keep = []
    for f in bm.faces:
        c = f.calc_center_median()
        face_open = c.x > 0.30 and c.y < 0.50 - 0.25 * abs(c.z) * 0.6
        under = c.y < -0.50 and c.x > -0.40
        if not face_open and not under and c.y > -0.93:
            keep.append(f)
    used = sorted({v.index for f in keep for v in f.verts})
    bm.verts.ensure_lookup_table()
    where = {j: i for i, j in enumerate(used)}
    pts = []
    for j in used:
        d = bm.verts[j].co
        puff = 1.0 + 0.035 * math.sin(d.x * 9) * math.sin(d.z * 11)
        pts.append(HC + V(d.x * 0.278 * puff - 0.012, d.y * 0.268 * puff + 0.008, d.z * 0.292 * puff))
    faces = [tuple(where[v.index] for v in f.verts) for f in keep]
    bm.free()
    add(pts, faces, 'hair', HEAD)
    # bangs sweeping across under the cap
    for y0, y1, drop, r, lift in ((-0.62, -0.78, -0.02, 0.055, 0.018), (-0.38, -0.55, 0.14, 0.070, 0.028), (-0.10, -0.29, 0.20, 0.076, 0.032),
                                  (0.16, -0.02, 0.17, 0.074, 0.030), (0.42, 0.26, 0.21, 0.066, 0.028), (0.64, 0.74, 0.03, 0.054, 0.018)):
        a, _ = head_point(y0, 0.78, 0.022)
        b, _ = head_point((y0 + y1) / 2 - 0.03, 0.56, lift + 0.02)
        c, n = head_point(y1, 0.62 - drop * 1.6, lift)
        lock([a, b, c], r, side=(-n.z, 0, n.x))
    for s in (-1, 1):
        lock([(0.10, 1.31, s * 0.262), (0.14, 1.18, s * 0.270), (0.115, 1.035, s * 0.250)], 0.052, side=(1, 0, 0))
        lock([(-0.06, 1.24, s * 0.282), (-0.09, 1.12, s * 0.292), (-0.05, 1.00, s * 0.285)], 0.058, side=(1, 0, 0))
    for z, dx, y in ((-0.19, -0.02, 1.00), (-0.10, -0.05, 0.975), (0.0, -0.065, 0.965), (0.10, -0.05, 0.975), (0.19, -0.02, 1.00)):
        lock([(-0.21, 1.19, z * 0.8), (-0.275 + dx * 0.4, 1.09, z), (-0.30 + dx, y, z * 1.22)], 0.072, side=(0, 0, 1))


def cap():
    n, m = 32, 10
    c, r = V(-0.015, 1.305, 0), V(0.287, 0.212, 0.301)

    def dome_point(a, e, grow=1.0):
        tilt = 0.05 * math.cos(a)  # sits lower at the back
        return c + V(math.cos(e) * math.cos(a) * r.x * grow, math.sin(e) * r.y * grow + tilt * math.cos(e), math.cos(e) * math.sin(a) * r.z * grow)

    pts = [dome_point(2 * math.pi * k / n, (j / m) * math.pi / 2) for j in range(m) for k in range(n)]
    pts.append(c + V(0, r.y, 0))
    front = lambda j, k: math.cos(2 * math.pi * (k + 0.5) / n) > 0.90 and j < 3   # the hole over the strap
    for role in ('cap', 'white'):
        faces = []
        for j in range(m - 1):
            for k in range(n):
                panel = 'white' if math.cos(2 * math.pi * (k + 0.5) / n) > 0.55 else 'cap'
                if panel != role or front(j, k):
                    continue
                a, b = j * n + k, j * n + (k + 1) % n
                faces.append((a, a + n, b + n, b))
        if role == 'cap':
            faces += [((m - 1) * n + k, m * n, (m - 1) * n + (k + 1) % n) for k in range(n)]
        used = sorted({i for f in faces for i in f})
        where = {j: i for i, j in enumerate(used)}
        sub = [pts[i] for i in used]
        add(sub, [tuple(where[i] for i in f) for f in faces], role, HEAD)
    ball((c.x, c.y + r.y + 0.004, 0), (0.028, 0.018, 0.028), 'capTrim', HEAD, 2)
    # seams, the rim of the cap, the strap across the opening
    for a0 in (0.0, 1.257, 2.513, 3.77, 5.027):
        tube([dome_point(a0 + 0.63, e * math.pi / 2 / 8, 1.004) for e in range(0, 9)], [0.0042] * 9, 'capTrim', HEAD, 6, outline=False)
    tube([dome_point(2 * math.pi * k / 40, 0.015, 1.008) for k in range(41)], [0.014] * 41, 'capTrim', HEAD, 8, outline=False, caps=False)
    tube([dome_point(a, 0.14, 1.006) for a in (-0.42, -0.28, -0.14, 0, 0.14, 0.28, 0.42)], [0.012] * 7, 'capTrim', HEAD, 8, 0.6)
    # the peak, worn to the back: a curved slab
    nu, nv = 18, 6
    pts, faces = [], []
    for top in (1, -1):
        for j in range(nv + 1):
            t = j / nv
            for i in range(nu + 1):
                a = math.pi + (i / nu - 0.5) * 1.75
                base = dome_point(a, 0.02, 1.0)
                reach = 0.17 * t * max(0.0, math.cos((i / nu - 0.5) * 2.5)) ** 0.5 + 0.004
                p = base + V(-reach, -0.050 * t * t - 0.012 * t * ((i / nu - 0.5) * 2) ** 2, math.sin(a) * reach * 0.25)
                pts.append(p + V(0, 0.011 * top, 0))
    row = nu + 1
    for layer in (0, 1):
        o = layer * (nv + 1) * row
        for j in range(nv):
            for i in range(nu):
                a = o + j * row + i
                faces.append((a, a + 1, a + row + 1, a + row))
    o = (nv + 1) * row
    for i in range(nu):
        a = nv * row + i
        faces.append((a, a + 1, o + a + 1, o + a))
        faces.append((i, o + i, o + i + 1, i + 1))
    for j in range(nv):
        for a in (j * row, j * row + nu):
            faces.append((a, a + row, o + a + row, o + a))
    add(pts, outward(pts, faces), 'cap', HEAD)


# ------------------------------------------------------------------ body
def mix_root_chest(p):
    w = min(1.0, max(0.0, (p.y - 0.56) / 0.2))
    return (ROOT, CHEST, w)


def body():
    tube([(0.005, 0.86, 0), (0.01, 0.99, 0)], [0.082, 0.075], 'skin', HEAD, 16, caps=False, outline=False)
    lathe([(0.525, 0.005, 0.188, 0.247), (0.56, 0.008, 0.203, 0.262), (0.61, 0.010, 0.198, 0.256), (0.68, 0.008, 0.190, 0.248),
           (0.75, 0.005, 0.196, 0.262), (0.82, 0.000, 0.188, 0.268), (0.875, -0.004, 0.158, 0.232), (0.915, -0.002, 0.108, 0.150),
           (0.935, 0.0, 0.092, 0.098)], 'hoodie', mix_root_chest, 36)
    lathe([(0.488, 0.005, 0.180, 0.238), (0.50, 0.006, 0.196, 0.256), (0.535, 0.006, 0.196, 0.256), (0.548, 0.006, 0.186, 0.245)],
          'trim', ROOT, 48)
    for k in range(30):  # ribbing on the band
        a = 2 * math.pi * k / 30
        x, z = 0.006 + math.cos(a) * 0.198, math.sin(a) * 0.258
        tube([(x, 0.497, z), (x, 0.540, z)], [0.0045, 0.0045], 'trim', ROOT, 5, outline=False)
    # collar and the hood lying back
    tube([V(math.cos(t) * 0.112, 0.928 - 0.012 * math.cos(t), math.sin(t) * 0.135) for t in [2 * math.pi * k / 32 for k in range(33)]],
         [0.026] * 33, 'hoodie', CHEST, 10, caps=False)

    def hood(d, q):
        if d.x > 0:
            q.x *= 0.45
        if d.y > 0.2:
            q.y *= 0.8
        q.x -= 0.035 * max(0.0, d.y)
        return q

    ball((-0.155, 0.885, 0), (0.105, 0.105, 0.19), 'hoodie', CHEST, 4, hood)
    tube(smooth_path([(-0.205, 0.935, -0.16), (-0.255, 0.885, -0.08), (-0.265, 0.865, 0), (-0.255, 0.885, 0.08), (-0.205, 0.935, 0.16)], 6),
         [0.012] * 25, 'trim', CHEST, 8)
    for s in (-1, 1):
        tube(smooth_path([(0.100, 0.918, s * 0.045), (0.180, 0.875, s * 0.062), (0.203, 0.800, s * 0.066), (0.208, 0.735, s * 0.070)], 6),
             [0.0085] * 19, 'trim', CHEST, 7)
        tube([(0.208, 0.738, s * 0.070), (0.210, 0.700, s * 0.072)], [0.013, 0.012], 'white', CHEST, 8)
    # the front pocket
    nu, nv = 14, 8
    pts, faces = [], []
    for j in range(nv + 1):
        t = j / nv
        half = 0.150 - 0.065 * t
        for i in range(nu + 1):
            z = (i / nu - 0.5) * 2 * half
            y = 0.562 + 0.125 * t
            rx = 0.203 - 0.012 * t
            x = 0.008 + rx * math.sqrt(max(0.0, 1 - (z / 0.262) ** 2)) + 0.012
            pts.append(V(x, y, z))
    for j in range(nv):
        for i in range(nu):
            a = j * (nu + 1) + i
            faces.append((a, a + nu + 1, a + nu + 2, a + 1))
    add(pts, faces, 'hoodie', mix_root_chest, False)
    edge = [pts[nv * (nu + 1) + i] + V(0.003, 0, 0) for i in range(nu + 1)]
    tube(edge, [0.0065] * len(edge), 'ink', mix_root_chest, 6, outline=False)
    for i0 in (0, nu):
        e = [pts[j * (nu + 1) + i0] + V(0.003, 0, 0) for j in range(nv + 1)]
        tube(e, [0.0065] * len(e), 'ink', mix_root_chest, 6, outline=False)


def rounded_box(c, half, bevel, role, bone, outline=True):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=2.0)
    for v in bm.verts:
        v.co = V(v.co.x * half[0], v.co.y * half[1], v.co.z * half[2])
    bmesh.ops.bevel(bm, geom=bm.edges[:], offset=bevel, segments=4, affect='EDGES', profile=0.5)
    bm.verts.index_update()
    pts = [v.co + V(*c) for v in bm.verts]
    faces = [tuple(v.index for v in f.verts) for f in bm.faces]
    bm.free()
    add(pts, faces, role, bone, outline)


def backpack():
    rounded_box((-0.250, 0.700, 0), (0.082, 0.150, 0.150), 0.065, 'pack', CHEST)
    rounded_box((-0.325, 0.660, 0), (0.030, 0.078, 0.105), 0.028, 'white', CHEST)
    tube(smooth_path([(-0.330, 0.775, -0.13), (-0.343, 0.800, 0), (-0.330, 0.775, 0.13)], 8), [0.011] * 17, 'packDark', CHEST, 8)
    tube([(-0.358, 0.715, -0.075), (-0.358, 0.715, 0.075)], [0.007, 0.007], 'ink', CHEST, 6, outline=False)
    ball((-0.362, 0.705, 0.072), (0.010, 0.020, 0.010), 'capTrim', CHEST, 2)
    tube(smooth_path([(-0.25, 0.850, -0.04), (-0.27, 0.885, 0), (-0.25, 0.850, 0.04)], 6), [0.011] * 13, 'packDark', CHEST, 7)
    for s in (-1, 1):
        tube(smooth_path([(-0.19, 0.835, s * 0.125), (-0.09, 0.915, s * 0.155), (0.05, 0.910, s * 0.165), (0.165, 0.840, s * 0.165),
                          (0.180, 0.730, s * 0.185), (0.08, 0.640, s * 0.248), (-0.14, 0.610, s * 0.170)], 7),
             [0.024] * 43, 'packDark', CHEST, 8, 0.45, side=(0, 0, 1))


def legs():
    lathe([(0.425, 0.0, 0.168, 0.232), (0.46, 0.003, 0.176, 0.240), (0.515, 0.004, 0.174, 0.236)], 'shorts', ROOT, 36, bottom=True)
    for s, leg in ((-1, LEGL), (1, LEGR)):
        z = s * 0.118
        # the shorts go with the hips at the top and with the leg lower down (not with the hem, which trails on its spring)
        cloth = lambda p, leg=leg: (ROOT, leg, min(1.0, max(0.0, (0.47 - p.y) / 0.10)))
        tube([(0.0, 0.485, z), (0.004, 0.405, z * 1.06), (0.008, 0.335, z * 1.10)], [0.118, 0.118, 0.108], 'shorts', cloth, 22, caps=False)
        tube([(0.008, 0.352, z * 1.09), (0.009, 0.325, z * 1.11)], [0.117, 0.116], 'shortsTrim', cloth, 22, caps=False)
        tube([(0.0, 0.415, s * 0.115), (0.008, 0.315, s * 0.122), (0.0, 0.215, s * 0.130), (0.0, 0.130, s * 0.135)],
             [0.068, 0.066, 0.058, 0.052], 'skin', leg, 18, caps=False)
        ball((0.035, 0.315, s * 0.122), (0.028, 0.035, 0.036), 'skin', leg, 2, outline=False)  # knee
        tube([(0.0, 0.232, s * 0.129), (0.0, 0.185, s * 0.132), (0.0, 0.115, s * 0.135)], [0.070, 0.067, 0.066], 'white', leg, 20,
             caps=False)
        for y, role in ((0.214, 'stripe'), (0.190, 'stripe')):
            tube([(0.0, y, s * 0.1315), (0.0, y - 0.013, s * 0.132)], [0.0715, 0.0708], role, leg, 20, caps=False, outline=False)


def shoe_outline(t, grow=0.0):
    """Around the sole, seen from above: t in 0..2pi; long to the front, round at the toe."""
    c, s = math.cos(t), math.sin(t)
    x = 0.065 + c * (0.195 + grow) * (1.0 if c > 0 else 0.86)
    z = s * (0.098 + grow) * (1.08 if c > 0.25 else 1.0 - 0.12 * max(0.0, -c))
    return x, z


def shoes():
    n = 36
    for s, foot in ((-1, FOOTL), (1, FOOTR)):
        z0 = s * 0.135
        # the sole: three stacked outlines
        rings = [(0.000, -0.006, 'sole'), (0.014, 0.012, 'sole'), (0.038, 0.014, 'sole'), (0.040, 0.008, 'white'), (0.068, 0.010, 'white'),
                 (0.078, -0.004, 'white')]
        for i in range(len(rings) - 1):
            pts, faces = [], []
            for y, g, _ in rings[i:i + 2]:
                for k in range(n):
                    x, z = shoe_outline(2 * math.pi * k / n, g)
                    lift = 0.022 * max(0.0, (x - 0.15) / 0.12) ** 2  # the toe turns up
                    pts.append(V(x, y + lift, z0 + z))
            for k in range(n):
                a, b = k, (k + 1) % n
                faces.append((a, a + n, b + n, b))
            if i == 0:
                faces.append(tuple(range(n)))
            add(pts, faces, rings[i + 1][2], foot)
        # the upper: lofted from the sole to a closed top, low at the toe and high at the ankle
        def upper(x_from, x_to):
            return lambda u: x_from + (x_to - x_from) * u

        rows = 9
        pts, faces = [], []
        for j in range(rows + 1):
            v = j / rows
            for k in range(n):
                t = 2 * math.pi * k / n
                x, z = shoe_outline(t, -0.006)
                top_x, top_z = 0.0 + math.cos(t) * 0.072, math.sin(t) * 0.070
                front = max(0.0, math.cos(t))
                height = 0.195 - 0.01 * front
                ease = v ** (1.0 + 2.2 * front)
                px = x + (top_x - x) * ease
                pz = z + (top_z - z) * v ** 1.6
                py = 0.070 + (height - 0.070) * math.sin(v * math.pi / 2) ** (1.0 + 0.3 * front) + 0.022 * max(0.0, (px - 0.15) / 0.12) ** 2
                pts.append(V(px, py, z0 + pz))
        faces_red, faces_white = [], []
        for j in range(rows):
            for k in range(n):
                t = 2 * math.pi * (k + 0.5) / n
                a, b = j * n + k, j * n + (k + 1) % n
                f = (a, a + n, b + n, b)
                toe = math.cos(t) > 0.80 and j < 5
                (faces_white if toe else faces_red).append(f)
        for faces, role in ((faces_red, 'shoe'), (faces_white, 'white')):
            used = sorted({i for f in faces for i in f})
            where = {j: i for i, j in enumerate(used)}
            add([pts[i] for i in used], [tuple(where[i] for i in f) for f in faces], role, foot)
        # collar, tongue, laces, a flash down the side
        tube([V(math.cos(t) * 0.074, 0.197 - 0.008 * math.cos(t), z0 + math.sin(t) * 0.072) for t in [2 * math.pi * k / 28 for k in range(29)]],
             [0.017] * 29, 'white', foot, 9, caps=False)
        tube([(0.052, 0.168, z0), (0.072, 0.205, z0), (0.070, 0.228, z0)], [0.048, 0.046, 0.030], 'white', foot, 12, 0.35, side=(0, 0, 1))
        for i, (x, y) in enumerate(((0.085, 0.183), (0.118, 0.163), (0.150, 0.145), (0.182, 0.130))):
            w = 0.045 - i * 0.003
            tube(smooth_path([(x - 0.012, y - 0.012, z0 - w), (x + 0.004, y + 0.012, z0), (x + 0.016, y - 0.012, z0 + w)], 6),
                 [0.0075] * 13, 'white', foot, 7, outline=False)
        for side in (-1, 1):
            tube(smooth_path([(-0.09, 0.105, z0 + side * 0.093), (-0.005, 0.090, z0 + side * 0.111), (0.085, 0.105, z0 + side * 0.110),
                              (0.165, 0.130, z0 + side * 0.076)], 8), [0.006 + 0.010 * math.sin(math.pi * i / 24) for i in range(25)],
                 'trim', foot, 8, 0.45, outline=False, side=(0, 1, 0))


# ------------------------------------------------------------------ arms, hands, racket
def cuffed_sleeve(path, radii, bone):
    path = smooth_path(path, 6)
    m = len(path)
    r = [radii[0] + (radii[1] - radii[0]) * min(1, i / (m - 1) * 1.6) + (radii[2] - radii[1]) * max(0, i / (m - 1) * 1.6 - 1) / 0.6
         for i in range(m)]
    r = [ri * (1 + 0.035 * math.sin(i * 1.9) * (i / m)) for i, ri in enumerate(r)]  # folds toward the wrist
    tube(path, r, 'hoodie', bone, 18, caps=True)
    d = (path[-1] - path[-2]).normalized()
    tube([path[-1] - d * 0.030, path[-1] + d * 0.014], [radii[2] * 1.06, radii[2] * 1.02], 'trim', bone, 18, caps=False)


def fist(centre, along, bone):
    """A hand closed round a grip that runs `along`: the palm, four fingers curled about it, the thumb across."""
    c = V(*centre)
    d = V(*along).normalized()
    out = V(0, 0, 1) - d * d.z
    out.normalize()
    fwd = d.cross(out).normalized()
    if fwd.x < 0:
        fwd = -fwd
    ball(c + out * 0.038, (0.048, 0.056, 0.040), 'skin', bone, 3)
    for i in range(4):
        y = -0.040 + i * 0.028
        arc = []
        for k in range(9):
            a = math.radians(95 - k * 28)
            arc.append(c + d * y + fwd * math.cos(a) * 0.047 + out * math.sin(a) * 0.047)
        tube(arc, [0.0165] * 6 + [0.0155, 0.0145, 0.013], 'skin', bone, 9)
    tube(smooth_path([c + out * 0.035 - d * 0.030 - fwd * 0.02, c + out * 0.015 + d * 0.035 + fwd * 0.050, c - out * 0.02 + d * 0.050 + fwd * 0.035], 6),
         [0.022] * 8 + [0.019] * 4 + [0.015], 'skin', bone, 10)


def arms():
    # the racket arm (stretched by the arm bone from shoulder to hand)
    cuffed_sleeve([(0.015, 0.865, 0.230), (0.030, 0.800, 0.300), (0.080, 0.690, 0.340), (0.130, 0.610, 0.345)], (0.098, 0.080, 0.062), ARM)
    ball((0.012, 0.848, 0.238), (0.095, 0.088, 0.092), 'hoodie', ARM, 3, outline=False)
    tube([(0.125, 0.618, 0.343), (0.142, 0.565, 0.345)], [0.040, 0.038], 'skin', ITEM, 12, caps=False)
    fist((0.141, 0.545, 0.344), (0.04, 0.35, 0.03), ITEM)
    # the free arm, held out a little, hand open
    cuffed_sleeve([(0.015, 0.865, -0.230), (0.030, 0.800, -0.305), (0.060, 0.700, -0.350), (0.095, 0.625, -0.368)], (0.098, 0.080, 0.062), CHEST)
    ball((0.012, 0.848, -0.238), (0.095, 0.088, 0.092), 'hoodie', CHEST, 3, outline=False)
    ball((0.108, 0.580, -0.372), (0.040, 0.058, 0.034), 'skin', CHEST, 3)
    for i, (dx, ln) in enumerate(((-0.028, 0.052), (-0.008, 0.062), (0.013, 0.060), (0.033, 0.048))):
        tube(smooth_path([(0.108 + dx, 0.550, -0.374), (0.112 + dx * 1.15, 0.550 - ln * 0.6, -0.378), (0.122 + dx * 1.2, 0.550 - ln, -0.372)], 5),
             [0.0145] * 8 + [0.013, 0.012, 0.0115], 'skin', CHEST, 8)
    tube(smooth_path([(0.128, 0.600, -0.362), (0.156, 0.570, -0.352), (0.163, 0.540, -0.350)], 5), [0.019] * 7 + [0.016, 0.015, 0.014, 0.013],
         'skin', CHEST, 9)


def racket():
    a, b = V(0.130, 0.470, 0.338), V(0.170, 0.800, 0.368)
    d = (b - a).normalized()
    tube([a, b], [0.031, 0.029], 'grip', ITEM, 12)
    for i in range(11):  # tape wound up the grip
        p = a + (b - a) * (i / 11)
        tube([p + V(0, 0, 0), p + d * 0.012], [0.0335, 0.0335], 'capTrim' if i % 2 else 'grip', ITEM, 12, caps=False, outline=False)
    ball(a - d * 0.010, (0.040, 0.022, 0.040), 'frame', ITEM, 3)
    c, ry, rz = V(0.200, 1.062, 0.390), 0.225, 0.180
    up = (c - b).normalized()
    across = V(0, 0, 1) - up * up.z
    across.normalize()
    hoop = lambda t, k=1.0: c + up * math.cos(t) * ry * k + across * math.sin(t) * rz * k
    tube([hoop(2 * math.pi * k / 48) for k in range(49)], [0.021] * 49, 'frame', ITEM, 12, caps=False)
    tube([hoop(2 * math.pi * k / 48, 0.915) for k in range(49)], [0.0065] * 49, 'white', ITEM, 6, caps=False, outline=False)
    for s in (-1, 1):
        tube(smooth_path([b - d * 0.01, b + d * 0.055 + across * s * 0.035, hoop(math.pi - s * 0.55)], 7), [0.017] * 15, 'frame', ITEM, 9)
    for i in range(-4, 5):
        f = i / 5.0
        h = math.sqrt(1 - f * f) * 0.93
        tube([c + across * f * rz * 0.93 + up * ry * h, c + across * f * rz * 0.93 - up * ry * h], [0.0034, 0.0034], 'string', ITEM, 4,
             caps=False, outline=False)
        tube([c + up * f * ry * 0.93 + across * rz * h, c + up * f * ry * 0.93 - across * rz * h], [0.0034, 0.0034], 'string', ITEM, 4,
             caps=False, outline=False)
    # sweatband on the wrist
    tube([(0.129, 0.606, 0.344), (0.137, 0.580, 0.345)], [0.047, 0.046], 'shortsTrim', ITEM, 16, caps=False)


# ------------------------------------------------------------------ occlusion and writing out
def occlusion(rays=28, reach=0.22):
    tree = BVHTree.FromPolygons([tuple(v[0]) for v in VERTS], TRIS)
    dirs = []
    for i in range(rays):  # spread over a hemisphere, weighted to the normal
        u = (i + 0.5) / rays
        r, a = math.sqrt(u), i * 2.399963
        dirs.append((r * math.cos(a), r * math.sin(a), math.sqrt(1 - u)))
    out = []
    for p, n, *_ in VERTS:
        u, w = frame_of(n)
        o = p + n * 0.006
        hit = 0.0
        for x, y, z in dirs:
            loc, _, _, dist = tree.ray_cast(o, u * x + w * y + n * z, reach)
            if loc is not None:
                hit += 1.0 - dist / reach
        out.append(max(0.0, 1.0 - hit / rays * 1.5))
    return out


def write(path):
    ao = occlusion()
    assert len(VERTS) < 65536, len(VERTS)
    SCALE = 16000.0
    pos, nrm, attr = bytearray(), bytearray(), bytearray()
    for (p, n, role, a, b, w, outline), o in zip(VERTS, ao):
        pos += struct.pack('<3h', *(int(round(c * SCALE)) for c in p))
        nrm += struct.pack('<4b', *(int(round(max(-1, min(1, c)) * 127)) for c in n), 0)
        attr += struct.pack('<8B', role, a, b, int(round(w * 255)), int(round(o * 255)), 1 if outline else 0, 0, 0)
    idx = struct.pack('<%dH' % (len(TRIS) * 3), *(i for t in TRIS for i in t))
    b64 = lambda x: base64.b64encode(bytes(x)).decode()
    with open(path, 'w') as f:
        f.write('// made by game/assets/kid.py (do not edit): %d vertices, %d triangles\n' % (len(VERTS), len(TRIS)))
        f.write("const KID_MESH = {\n  scale: %d,\n  roles: %s,\n" % (int(SCALE), str(ROLES)))
        f.write("  pos: '%s',\n  nrm: '%s',\n  attr: '%s',\n  idx: '%s'\n};\n" % (b64(pos), b64(nrm), b64(attr), b64(idx)))
        f.write("if (typeof module !== 'undefined') module.exports = { KID_MESH };\n")
    print(len(VERTS), 'vertices', len(TRIS), 'triangles', os.path.getsize(path) // 1024, 'KB')


head()
hair()
cap()
body()
backpack()
legs()
shoes()
arms()
racket()
write(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'kid.mesh.js'))
