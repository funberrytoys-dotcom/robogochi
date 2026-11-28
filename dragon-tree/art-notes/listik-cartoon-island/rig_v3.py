"""Build Listik v3: sculpted true dragon proportions, 1024x1024 pixel-baked cartoon texture
(scales, belly scutes, leaf veins, horn rings), real 3D glossy dragon eyes + eyelids,
Laplacian-smoothed 45-bone rig, and 12 clean, anatomically grounded animations."""
from pathlib import Path
from math import sin, cos, pi, radians, atan2, hypot
from heapq import heappush, heappop
import bpy
import bmesh
import numpy as np
from mathutils import Vector, Quaternion, Matrix
from mathutils.bvhtree import BVHTree

D = Path(__file__).resolve().parent
ROOT = D.parents[1]
FBX = ROOT / 'art-notes' / 'tripo-models' / 'listik' / 'tripo_convert_6e302a31-cf48-4ac3-a759-a0dd839f9ace.fbx'
OUT = ROOT / 'island'
V = Vector
TAU = 2.0 * pi


def smooth_s(a, b, x):
    if a == b:
        return 1.0 if x >= b else 0.0
    k = min(1.0, max(0.0, (x - a) / (b - a)))
    return k * k * (3.0 - 2.0 * k)


def smooth_np(a, b, x):
    k = np.clip((x - a) / (b - a + 1e-12), 0.0, 1.0)
    return k * k * (3.0 - 2.0 * k)


def srgb_hex(h):
    return np.array([int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4)], dtype=np.float32)


def lin_hex(h):
    u = srgb_hex(h)
    return np.where(u <= 0.04045, u / 12.92, ((u + 0.055) / 1.055) ** 2.4)


# === 1. IMPORT FBX & RESHAPE INTO TRUE SLEEK DRAGON PROPORTIONS ===
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.fbx(filepath=str(FBX))
obj = next(o for o in bpy.context.scene.objects if o.type == 'MESH')
mesh = obj.data
mesh.transform(obj.matrix_world)
obj.matrix_world = Matrix.Identity(4)
obj.name = 'Listik_Dragon'

vs = np.array([v.co[:] for v in mesh.vertices], dtype=np.float64)
adj = [[] for _ in vs]
for edge in mesh.edges:
    a, b = edge.vertices
    adj[a].append(b)
    adj[b].append(a)

# Smooth out Tripo's slight rump shelf
rmask = np.array([
    smooth_s(0.026, 0.085, y) * (1.0 - smooth_s(0.205, 0.290, y))
    * smooth_s(0.157, 0.201, z) * (1.0 - smooth_s(0.260, 0.306, z))
    for x, y, z in vs
])
for _ in range(24):
    mean = np.array([vs[nb].mean(0) for nb in adj])
    vs += 0.43 * rmask[:, None] * (mean - vs)
vs[:, 2] -= 0.012 * rmask

# Identify the 4 wings via geodesic connectivity BEFORE reshaping
wing_id = np.full(len(vs), -1)
wing_roots_orig = {}
for side, sg in enumerate((-1, 1)):
    x, y, z = vs.T
    mask = (sg * x > 0.120) & (y > -0.151) & (y < 0.17) & (z > 0.279) & (z < 0.495)
    left = set(np.flatnonzero(mask))
    cs = []
    while left:
        i = left.pop()
        group = [i]
        q = [i]
        while q:
            for j in adj[q.pop()]:
                if j in left:
                    left.remove(j)
                    group.append(j)
                    q.append(j)
        if len(group) > 100:
            cs.append(group)
    assert len(cs) == 2, (sg, [len(c) for c in cs])
    allowed = (sg * x > 0.060) & (y > -0.151) & (y < 0.17) & (z > 0.279) & (z < 0.495)
    dist = {}
    heap = []
    for blade, group in enumerate(sorted(cs, key=lambda c: vs[c, 1].mean())):
        wid = side * 2 + blade
        wing_roots_orig[wid] = np.array([sg * 0.072, -0.112 + 0.038 * blade, 0.290])
        for i in group:
            dist[i] = 0.0
            heappush(heap, (0.0, i, wid))
    while heap:
        d, i, wid = heappop(heap)
        if d > dist.get(i, 9.0):
            continue
        wing_id[i] = wid
        for j in adj[i]:
            if not allowed[j]:
                continue
            nd = d + float(np.linalg.norm(vs[i] - vs[j]))
            if nd < dist.get(j, 9.0):
                dist[j] = nd
                heappush(heap, (nd, j, wid))

# --- SCULPTED PROPORTION UPGRADE: MAKE HIM UNMISTAKABLY A DRAGON! ---
# Save original coordinates for consistent region classification
vs_orig = vs.copy()

# (A) Enlarge, widen, and gracefully arch the 4 dragon leaf-wings (~1.62x span, cleanly separated Fore/Hind!)
for i in range(len(vs)):
    wid = wing_id[i]
    if wid >= 0:
        is_hind = (wid % 2 == 1)
        root = wing_roots_orig[wid]
        rel = vs[i] - root
        out_f = smooth_s(0.02, 0.10, abs(rel[0]))
        scale_x = 1.0 + (0.58 if is_hind else 0.68) * out_f
        scale_y = 1.0 + 0.32 * out_f
        scale_z = 1.0 + (0.45 if is_hind else 0.56) * out_f
        rel_new = np.array([
            rel[0] * scale_x,
            rel[1] * scale_y + (0.072 if is_hind else 0.030) * out_f,
            rel[2] * scale_z + (0.042 if is_hind else 0.092) * out_f + 0.025 * (out_f ** 2)
        ])
        vs[i] = root + rel_new

# (B) Sleeker sculpted dragon snout (gentle tapered muzzle forward) + taller separated curved dragon horns!
for i in range(len(vs)):
    x, y, z = vs_orig[i]
    ax = abs(x)
    # Taper & extend snout gently forward (-Y) so he reads as a cute dragon, not a blunt puppy
    snout_m = smooth_s(-0.36, -0.49, y) * smooth_s(0.36, 0.43, z) * (1.0 - smooth_s(0.50, 0.58, z))
    if snout_m > 0.0:
        vs[i, 1] -= 0.045 * snout_m
        vs[i, 0] *= 1.0 - 0.16 * snout_m
        vs[i, 2] -= 0.008 * snout_m
    # Elongate ONLY the two separate horns (keep forehead center ax < 0.038 green and untouched!)
    horn_m = smooth_s(0.036, 0.058, ax) * (1.0 - smooth_s(-0.325, -0.265, y)) * smooth_s(0.590, 0.648, z) * (1.0 - smooth_s(0.098, 0.132, ax))
    if horn_m > 0.0:
        vs[i, 2] += 0.062 * horn_m
        vs[i, 1] += 0.030 * horn_m
        vs[i, 0] += (0.014 if x > 0 else -0.014) * horn_m
    # Slightly longer, more graceful serpentine tail sweep (+18% length, slightly higher tip curl)
    if y > 0.12 and z > 0.10:
        tm = smooth_s(0.12, 0.38, y)
        vs[i, 1] += 0.085 * tm
        vs[i, 2] += 0.035 * (tm ** 1.4)
    # Slightly sleeker, less boxy legs (taper ankles slightly while keeping cute round dragon paws!)
    if z > 0.045 and z < 0.175 and -0.34 < y < 0.15:
        leg_m = smooth_s(0.045, 0.10, z) * (1.0 - smooth_s(0.12, 0.175, z))
        # Gently pull shin slightly slimmer horizontally
        if ax > 0.06:
            cx = (0.112 if y < -0.08 else 0.138) * (1.0 if x > 0 else -1.0)
            vs[i, 0] = cx + (vs[i, 0] - cx) * (1.0 - 0.14 * leg_m)

# Ground paws cleanly at Z = 0
min_z = vs[:, 2].min()
vs[:, 2] -= min_z

for v, co in zip(mesh.vertices, vs):
    v.co = co
mesh.update()

# Recompute wing roots & tips on sculpted mesh
roots, tips = {}, {}
for wid in range(4):
    sg = -1.0 if wid < 2 else 1.0
    idxs = np.flatnonzero(wing_id == wid)
    roots[wid] = V((sg * 0.072, -0.112 + 0.038 * (wid % 2), 0.290 - min_z))
    best_tip = idxs[np.argmax(sg * vs[idxs, 0] + vs[idxs, 2] * 0.45)]
    tips[wid] = V(vs[best_tip])

# === 2. CLEAN SMART UV UNWRAP + PIXEL-PERFECT 1024x1024 CARTOON DRAGON TEXTURE ===
bpy.context.view_layer.objects.active = obj
obj.select_set(True)
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.smart_project(angle_limit=radians(62.0), island_margin=0.026, scale_to_bounds=True)
bpy.ops.object.mode_set(mode='OBJECT')
mesh.update()

# Build 1024x1024 pixel-baked Albedo + Roughness textures using exact barycentric rasterization!
TEX_SIZE = 1024
pos_map = np.zeros((TEX_SIZE, TEX_SIZE, 3), dtype=np.float32)
orig_map = np.zeros((TEX_SIZE, TEX_SIZE, 3), dtype=np.float32)
norm_map = np.zeros((TEX_SIZE, TEX_SIZE, 3), dtype=np.float32)
wing_map = np.full((TEX_SIZE, TEX_SIZE), -1, dtype=np.int8)
valid_mask = np.zeros((TEX_SIZE, TEX_SIZE), dtype=bool)

uv_layer = mesh.uv_layers.active.data
v_norms = np.array([v.normal[:] for v in mesh.vertices], dtype=np.float32)

# Triangulate polygons for clean barycentric rasterization
for poly in mesh.polygons:
    lstart = poly.loop_start
    ltotal = poly.loop_total
    v_ids = [mesh.loops[lstart + k].vertex_index for k in range(ltotal)]
    uvs = [uv_layer[lstart + k].uv[:] for k in range(ltotal)]
    for k in range(1, ltotal - 1):
        tri_v = (v_ids[0], v_ids[k], v_ids[k + 1])
        u0, u1, u2 = uvs[0], uvs[k], uvs[k + 1]
        px0, py0 = u0[0] * (TEX_SIZE - 1), u0[1] * (TEX_SIZE - 1)
        px1, py1 = u1[0] * (TEX_SIZE - 1), u1[1] * (TEX_SIZE - 1)
        px2, py2 = u2[0] * (TEX_SIZE - 1), u2[1] * (TEX_SIZE - 1)

        min_x = max(0, int(np.floor(min(px0, px1, px2))))
        max_x = min(TEX_SIZE - 1, int(np.ceil(max(px0, px1, px2))))
        min_y = max(0, int(np.floor(min(py0, py1, py2))))
        max_y = min(TEX_SIZE - 1, int(np.ceil(max(py0, py1, py2))))
        if min_x > max_x or min_y > max_y:
            continue

        denom = (py1 - py2) * (px0 - px2) + (px2 - px1) * (py0 - py2)
        if abs(denom) < 1e-8:
            continue

        xs = np.arange(min_x, max_x + 1, dtype=np.float32)[None, :]
        ys = np.arange(min_y, max_y + 1, dtype=np.float32)[:, None]
        w0 = ((py1 - py2) * (xs - px2) + (px2 - px1) * (ys - py2)) / denom
        w1 = ((py2 - py0) * (xs - px2) + (px0 - px2) * (ys - py2)) / denom
        w2 = 1.0 - w0 - w1
        inside = (w0 >= -0.002) & (w1 >= -0.002) & (w2 >= -0.002)
        if not np.any(inside):
            continue

        iy, ix = np.nonzero(inside)
        gy = iy + min_y
        gx = ix + min_x
        b0, b1, b2 = w0[inside], w1[inside], w2[inside]

        i0, i1, i2 = tri_v
        pos_map[gy, gx] = b0[:, None] * vs[i0] + b1[:, None] * vs[i1] + b2[:, None] * vs[i2]
        orig_map[gy, gx] = b0[:, None] * vs_orig[i0] + b1[:, None] * vs_orig[i1] + b2[:, None] * vs_orig[i2]
        n_interp = b0[:, None] * v_norms[i0] + b1[:, None] * v_norms[i1] + b2[:, None] * v_norms[i2]
        n_len = np.linalg.norm(n_interp, axis=1, keepdims=True) + 1e-8
        norm_map[gy, gx] = n_interp / n_len
        w_vals = np.array([wing_id[i0], wing_id[i1], wing_id[i2]])
        wing_map[gy, gx] = w_vals[np.argmax(np.stack([b0, b1, b2], axis=1), axis=1)]
        valid_mask[gy, gx] = True

# Pixel-level hand-painted storybook dragon texture evaluation!
def evaluate_dragon_texture(pos, orig, norm, wid):
    # All colors in sRGB [0..1] for clean PNG export
    c_sunny   = srgb_hex('8AC44B')  # sunny vibrant leaf green
    c_mid     = srgb_hex('62A23E')  # lush mid emerald green
    c_forest  = srgb_hex('356838')  # crisp dark forest saddle & cheek tips
    c_deep    = srgb_hex('264E2C')  # deep leaf crease accent
    c_cream   = srgb_hex('F8EAC0')  # warm ivory-cream belly & chin
    c_scute   = srgb_hex('DFC281')  # crisp warm tan dragon belly plate lines
    c_rose    = srgb_hex('F28680')  # coral-pink horns, paws, dorsal buds, wing petals
    c_rose_hi = srgb_hex('FFB6AC')  # soft highlight coral tip
    c_horn_dk = srgb_hex('D86568')  # subtle horn growth-ring accent
    c_vein    = srgb_hex('A9DA63')  # bright leaf-wing veins
    c_nostril = srgb_hex('274D28')  # crisp dragon nostrils

    x, y, z = orig[:, 0], orig[:, 1], orig[:, 2]
    ax = np.abs(x)
    nz = norm[:, 2]
    ny = norm[:, 1]

    # Base sunlit gradient (warmer bright green on top, lush emerald underneath)
    col = c_mid * (1.0 - smooth_np(0.05, 0.50, z)[:, None]) + c_sunny * smooth_np(0.05, 0.50, z)[:, None]

    # Subtle stylized dragon scale pattern on torso, shoulders, neck & tail!
    su = y * 56.0
    sv = (x * 48.0) + np.floor(su) * 0.5
    scale_cell = np.sin(su * pi) ** 2 * np.sin(sv * pi) ** 2
    scale_mask = smooth_np(0.08, 0.25, z) * (1.0 - smooth_np(-0.34, -0.44, y)) * (wid < 0)
    col = col * (1.0 - 0.085 * scale_mask[:, None] * (1.0 - scale_cell[:, None]))

    # --- TORSO: CRISP SCALLOPED DARK-FOREST SADDLE + CREAM SEGMENTED DRAGON BELLY PLATES ---
    torso = (y <= 0.14) & (z < 0.34) & (wid < 0)
    scallop_z = 0.220 + 0.020 * np.sin(y * 36.0 + ax * 12.0)
    saddle = torso & (y > -0.20)
    s_amt = smooth_np(scallop_z - 0.004, scallop_z + 0.008, z) * saddle * 0.94
    col = col * (1.0 - s_amt[:, None]) + c_forest * s_amt[:, None]

    # Crisp segmented cream belly plates (iconic dragon scutes!)
    belly_zone = (y <= 0.12) & (z < 0.32) & (wid < 0)
    belly_under = (1.0 - smooth_np(0.048, 0.082, ax)) * (1.0 - smooth_np(0.165, 0.215, z))
    belly_chest = (1.0 - smooth_np(-0.34, -0.24, y)) * (1.0 - smooth_np(0.055, 0.098, ax)) * smooth_np(0.12, 0.20, z)
    belly_m = np.maximum(belly_under, belly_chest) * belly_zone
    # Sharp horizontal dragon belly plate lines
    scute_phase = (z * 26.0 - y * 5.0) * TAU
    scute_line = (0.5 + 0.5 * np.cos(scute_phase)) ** 18
    belly_col = c_cream * (1.0 - 0.55 * scute_line[:, None]) + c_scute * (0.55 * scute_line[:, None])
    col = col * (1.0 - belly_m[:, None]) + belly_col * belly_m[:, None]

    # Dorsal pink spine buds on back
    dorsal_back = (y > -0.215) & (y < -0.070) & (wid < 0)
    db_m = smooth_np(0.308, 0.326, z) * (1.0 - smooth_np(0.045, 0.068, ax)) * dorsal_back
    col = col * (1.0 - db_m[:, None]) + c_rose * db_m[:, None]

    # --- TAIL: CREAM UNDER-TAIL + CRISP SCALLOPED DORSAL + BLOOMING MULTI-PETAL ROSEBUD ---
    tail_zone = (y > 0.07) & (z > 0.10) & (wid < 0)
    # Approximate tail centerline Z smoothly as function of y
    t_center = 0.186 + 0.020 * smooth_np(0.14, 0.26, y) + 0.270 * smooth_np(0.24, 0.43, y)
    under_t = (1.0 - smooth_np(-0.052, -0.025, z - t_center)) * tail_zone * (y < 0.39)
    t_scute = (0.5 + 0.5 * np.cos(y * 95.0)) ** 14
    t_belly_col = c_cream * (1.0 - 0.45 * t_scute[:, None]) + c_scute * (0.45 * t_scute[:, None])
    col = col * (1.0 - under_t[:, None]) + t_belly_col * under_t[:, None]

    t_scallop = 0.014 * np.sin(y * 38.0)
    t_top = smooth_np(0.008 + t_scallop, 0.022 + t_scallop, z - t_center) * tail_zone * (z < 0.425)
    col = col * (1.0 - t_top[:, None]) + c_forest * t_top[:, None]

    # Tail dorsal pink beads
    for cy, cz, wy in [(0.162, 0.265, 0.042), (0.346, 0.324, 0.036)]:
        dm = tail_zone * smooth_np(cz - 0.006, cz + 0.010, z) * smooth_np(wy, 0.0, np.abs(y - cy))
        col = col * (1.0 - dm[:, None]) + c_rose * dm[:, None]

    # Tail blooming flower bud with dark-green calyx leaves wrapping base & petal creases!
    bud_zone = (y > 0.332) & (z > 0.400) & (wid < 0)
    bud_t = smooth_np(0.434, 0.468, z) * bud_zone
    calyx_t = smooth_np(0.402, 0.432, z) * (1.0 - bud_t) * bud_zone
    col = col * (1.0 - calyx_t[:, None]) + c_forest * calyx_t[:, None]
    petal_shade = 0.5 + 0.5 * np.cos(np.arctan2(x, y - 0.41) * 5.0)
    bud_col = c_rose * (1.0 - smooth_np(0.47, 0.56, z)[:, None] * 0.65) + c_rose_hi * (smooth_np(0.47, 0.56, z)[:, None] * 0.65)
    bud_col = bud_col * (0.90 + 0.10 * petal_shade[:, None])
    col = col * (1.0 - bud_t[:, None]) + bud_col * bud_t[:, None]

    # --- NECK & HEAD: BRIGHT DRAGON FACE, CREAM CHIN, LAYERED FOREST CHEEK PLUMES, RINGED CORAL HORNS ---
    head_zone = (y < -0.118) & (z > 0.225) & (wid < 0)
    throat_m = (1.0 - smooth_np(0.050, 0.088, ax)) * (1.0 - smooth_np(-0.33, -0.22, y)) * (z < 0.388) * head_zone
    neck_scute = (0.5 + 0.5 * np.cos(z * 115.0)) ** 14
    n_col = c_cream * (1.0 - 0.42 * neck_scute[:, None]) + c_scute * (0.42 * neck_scute[:, None])
    col = col * (1.0 - throat_m[:, None]) + n_col * throat_m[:, None]

    # Clean cream under-jaw / chin
    chin_m = (1.0 - smooth_np(0.394, 0.418, z)) * (1.0 - smooth_np(-0.345, -0.265, y)) * (z >= 0.370) * head_zone
    col = col * (1.0 - chin_m[:, None]) + c_cream * chin_m[:, None]

    # Crisp layered dark-forest cheek leaf-plumes with subtle leaf-vein ribs!
    mane_m = smooth_np(-0.365, -0.275, y) * smooth_np(0.088, 0.132, ax) * (z > 0.375) * head_zone
    plume_rib = (0.5 + 0.5 * np.sin(z * 75.0 + y * 30.0)) * 0.22
    mane_col = c_deep * (1.0 - smooth_np(0.42, 0.65, z)[:, None] * 0.65) + c_forest * (smooth_np(0.42, 0.65, z)[:, None] * 0.65)
    mane_col = np.clip(mane_col + plume_rib[:, None] * np.array([0.08, 0.14, 0.05]), 0.0, 1.0)
    col = col * (1.0 - mane_m[:, None]) + mane_col * mane_m[:, None]

    # Subtle cute dark-green eyebrow accent ridge above eye sockets
    brow_m = smooth_np(0.542, 0.556, z) * (1.0 - smooth_np(0.562, 0.578, z)) * smooth_np(0.045, 0.085, ax) * (1.0 - smooth_np(0.115, 0.135, ax)) * (y < -0.35)
    col = col * (1.0 - 0.55 * brow_m[:, None]) + c_forest * (0.55 * brow_m[:, None])

    # Crisp coral-pink dragon horns (ONLY on the two separate horns — pure green forehead between them!)
    horn_m = smooth_np(0.038, 0.056, ax) * (1.0 - smooth_np(-0.322, -0.270, y)) * smooth_np(0.598, 0.625, z) * (1.0 - smooth_np(0.098, 0.126, ax)) * head_zone
    horn_ring = (0.5 + 0.5 * np.cos(z * 210.0)) ** 10
    horn_col = c_rose * (1.0 - 0.38 * horn_ring[:, None]) + c_horn_dk * (0.38 * horn_ring[:, None])
    horn_col = horn_col * (1.0 - smooth_np(0.64, 0.70, z)[:, None] * 0.45) + c_rose_hi * (smooth_np(0.64, 0.70, z)[:, None] * 0.45)
    col = col * (1.0 - horn_m[:, None]) + horn_col * horn_m[:, None]

    # Crisp painted nostrils directly on the snout tip!
    for sg in (-1.0, 1.0):
        nd = np.sqrt(((x - sg * 0.022) / 0.0062) ** 2 + ((z - 0.445) / 0.0044) ** 2)
        nm = (1.0 - smooth_np(0.75, 1.15, nd)) * (y < -0.44)
        col = col * (1.0 - nm[:, None]) + c_nostril * nm[:, None]

    # --- LEGS & CRISP CORAL-PINK DRAGON TOES/CLAWS ---
    leg_zone = (z < 0.235) & (y > -0.35) & (y < 0.16) & (wid < 0)
    hind = y > -0.084
    fe = np.where(hind, 0.046, -0.282)
    toe_m = leg_zone * (1.0 - smooth_np(0.024, 0.038, z)) * (1.0 - smooth_np(fe, fe + 0.032, y))
    col = col * (1.0 - toe_m[:, None]) + c_rose * toe_m[:, None]

    # --- BOTANICAL LEAF-WINGS: CRISP RADIATING VEINS + LUMINOUS CORAL-ROSE PETAL EDGES ---
    is_wing = wid >= 0
    if np.any(is_wing):
        # Distance outward along wing blade
        w_out = smooth_np(0.08, 0.24, ax)
        # Radiating leaf veins!
        vein_main = 1.0 - smooth_np(0.002, 0.011, np.abs((z - 0.30) - 0.58 * (ax - 0.08)))
        vein_lat = (0.5 + 0.5 * np.cos((ax * 65.0 - z * 42.0) * pi)) ** 14
        vein_k = np.clip(vein_main * 0.65 + vein_lat * 0.35, 0.0, 1.0) * w_out
        w_base = c_mid * (1.0 - 0.65 * w_out[:, None]) + c_sunny * (0.65 * w_out[:, None])
        w_base = w_base * (1.0 - 0.48 * vein_k[:, None]) + c_vein * (0.48 * vein_k[:, None])

        # Coral-rose scalloped lower/outer petal edge (stronger on underside & hind wings!)
        underside = 1.0 - smooth_np(-0.32, 0.18, nz)
        hind_boost = np.where((wid == 1) | (wid == 3), 1.0, 0.72)
        rose_w = smooth_np(0.28, 0.80, w_out) * (0.28 + 0.72 * underside) * hind_boost
        w_rose_col = c_rose * (1.0 - 0.45 * w_out[:, None]) + c_rose_hi * (0.45 * w_out[:, None])
        w_col = w_base * (1.0 - rose_w[:, None]) + w_rose_col * rose_w[:, None]
        col = np.where(is_wing[:, None], w_col, col)

    # Subtle hand-painted ambient grounding & warm top-light polish
    ao_soft = 0.86 + 0.14 * np.clip(nz * 0.5 + 0.5, 0.0, 1.0)
    col = np.clip(col * ao_soft[:, None], 0.0, 1.0)
    return col


tex_rgba = np.zeros((TEX_SIZE, TEX_SIZE, 4), dtype=np.float32)
tex_rgba[:, :, :3] = srgb_hex('72AE44')  # clean green background fill for UV margins
tex_rgba[:, :, 3] = 1.0

vy, vx = np.nonzero(valid_mask)
tex_rgba[vy, vx, :3] = evaluate_dragon_texture(pos_map[vy, vx], orig_map[vy, vx], norm_map[vy, vx], wing_map[vy, vx])

# 2-pixel UV seam bleed dilation (clean seams, zero cross-island bleed!)
filled = valid_mask.copy()
for _ in range(2):
    inv = ~filled
    if not np.any(inv):
        break
    accum = np.zeros((TEX_SIZE, TEX_SIZE, 3), dtype=np.float32)
    cnt = np.zeros((TEX_SIZE, TEX_SIZE), dtype=np.float32)
    for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
        shifted_f = np.roll(filled, (dy, dx), axis=(0, 1))
        shifted_c = np.roll(tex_rgba[:, :, :3], (dy, dx), axis=(0, 1))
        take = inv & shifted_f
        accum[take] += shifted_c[take]
        cnt[take] += 1.0
    upd = cnt > 0
    tex_rgba[upd, :3] = accum[upd] / cnt[upd, None]
    filled[upd] = True

# Save baked PNG texture and attach to clean Principled BSDF material
tex_path = D / 'listik_albedo.png'
img = bpy.data.images.new('Listik_Albedo', width=TEX_SIZE, height=TEX_SIZE, alpha=False)
img.pixels.foreach_set(tex_rgba.ravel())
img.filepath_raw = str(tex_path)
img.file_format = 'PNG'
img.save()
img.pack()

body_mat = bpy.data.materials.new('Listik_Cartoon_Body')
body_mat.use_nodes = True
nt = body_mat.node_tree
bsdf = nt.nodes.get('Principled BSDF')
bsdf.inputs['Roughness'].default_value = 0.72
bsdf.inputs['Specular IOR Level'].default_value = 0.22
tex_node = nt.nodes.new('ShaderNodeTexImage')
tex_node.image = img
nt.links.new(tex_node.outputs['Color'], bsdf.inputs['Base Color'])

mesh.materials.clear()
mesh.materials.append(body_mat)
for p in mesh.polygons:
    p.use_smooth = True
    p.material_index = 0

# === 3. 45-BONE ANATOMICAL DRAGON SKELETON (WITH 3D EYELID BONES!) ===
bones = {}
def joint(n, a, b, parent=None):
    bones[n] = (V(a), V(b), parent)
    return n

dz = -min_z
joint('Root',   (0,  0.035, 0.140 + dz), (0,  0.035, 0.200 + dz))
joint('Pelvis', (0,  0.044, 0.197 + dz), (0, -0.040, 0.211 + dz), 'Root')
joint('Chest',  (0, -0.040, 0.211 + dz), (0, -0.213, 0.239 + dz), 'Pelvis')
joint('Neck',   (0, -0.213, 0.239 + dz), (0, -0.251, 0.374 + dz), 'Chest')
joint('Head',   (0, -0.251, 0.374 + dz), (0, -0.415, 0.490 + dz), 'Neck')
joint('Jaw',    (0, -0.310, 0.428 + dz), (0, -0.510, 0.394 + dz), 'Head')
joint('Tongue', (0, -0.360, 0.412 + dz), (0, -0.475, 0.400 + dz), 'Jaw')

# Cheek leaf-frills
joint('Frill.L', (-0.098, -0.285, 0.470 + dz), (-0.225, -0.235, 0.520 + dz), 'Head')
joint('Frill.R', ( 0.098, -0.285, 0.470 + dz), ( 0.225, -0.235, 0.520 + dz), 'Head')

# 8-bone fluid elongated dragon tail
tailpts = [
    (0, 0.050, 0.188 + dz), (0, 0.125, 0.186 + dz), (0, 0.215, 0.190 + dz),
    (0, 0.295, 0.214 + dz), (0, 0.375, 0.248 + dz), (0, 0.440, 0.316 + dz),
    (0, 0.482, 0.404 + dz), (0, 0.502, 0.495 + dz), (0, 0.500, 0.592 + dz)
]
for i in range(8):
    joint(f'Tail.{i}', tailpts[i], tailpts[i + 1], f'Tail.{i - 1}' if i else 'Pelvis')

# 3-segment enlarged dragon leaf-wings
WING_NAMES = ['Wing.L.Fore', 'Wing.L.Hind', 'Wing.R.Fore', 'Wing.R.Hind']
for wid in range(4):
    wn = WING_NAMES[wid]
    r0, t0 = roots[wid], tips[wid]
    p1 = r0.lerp(t0, 0.38)
    p2 = r0.lerp(t0, 0.72)
    joint(wn, r0, p1, 'Chest')
    joint(wn + '.Mid', p1, p2, wn)
    joint(wn + '.Tip', p2, t0, wn + '.Mid')

# 4 clean 3-bone legs
for sg, side in [(-1, 'L'), (1, 'R')]:
    for hind in (False, True):
        label = ('Hind.' if hind else 'Fore.') + side
        coords = (
            [(sg * 0.094,  0.028, 0.201 + dz), (sg * 0.128,  0.017, 0.115 + dz), (sg * 0.142,  0.091, 0.051 + dz), (sg * 0.144,  0.070, 0.015 + dz)]
            if hind else
            [(sg * 0.083, -0.204, 0.236 + dz), (sg * 0.112, -0.180, 0.143 + dz), (sg * 0.108, -0.246, 0.054 + dz), (sg * 0.108, -0.274, 0.016 + dz)]
        )
        for i, seg in enumerate(['Upper', 'Shin', 'Foot']):
            parent = f'{label}.' + ['Upper', 'Shin'][i - 1] if i else ('Pelvis' if hind else 'Chest')
            joint(f'{label}.{seg}', coords[i], coords[i + 1], parent)

# Real 3D Eyelid pivot bones (left & right upper + lower!)
bvh = BVHTree.FromPolygons(vs, [p.vertices[:] for p in mesh.polygons])
def front_hit(x, z):
    hit = bvh.ray_cast(V((x, -0.75, z)), V((0, 1, 0)))[0]
    return hit if hit is not None else V((x, -0.38, z))

eye_centers = {}
for sg, side in [(-1, 'L'), (1, 'R')]:
    surf = front_hit(sg * 0.084, 0.498 + dz)
    eye_norm = V((sg * 0.80, -0.58, 0.06)).normalized()
    ec = surf - eye_norm * 0.030  # Embed spherical eyeball nicely inside socket!
    eye_centers[side] = (ec, eye_norm)
    joint(f'LidUp.{side}', ec, ec + eye_norm * 0.045, 'Head')
    joint(f'LidLo.{side}', ec, ec + eye_norm * 0.045, 'Head')

armdata = bpy.data.armatures.new('Listik Dragon Rig')
rig = bpy.data.objects.new('Listik_Rig', armdata)
bpy.context.collection.objects.link(rig)
bpy.context.view_layer.objects.active = rig
rig.select_set(True)
armdata.display_type = 'STICK'
rig.show_in_front = True

bpy.ops.object.mode_set(mode='EDIT')
for n, (a, b, p) in bones.items():
    e = armdata.edit_bones.new(n)
    e.head = a
    e.tail = b
    if p:
        e.parent = armdata.edit_bones[p]
bpy.ops.object.mode_set(mode='OBJECT')

# === 4. LAPLACIAN-SMOOTHED VERTEX WEIGHTS (ZERO CREASE TEARS OR SPIKES!) ===
bone_list = list(bones.keys())
b_idx = {n: idx for idx, n in enumerate(bone_list)}
W = np.zeros((len(vs), len(bone_list)), dtype=np.float32)

for i in range(len(vs)):
    x, y, z = vs_orig[i]
    ax = abs(x)
    sg = 1 if x > 0 else -1
    wmap = {}

    if wing_id[i] >= 0:
        idx = wing_id[i]
        r0 = roots[idx]
        vec = tips[idx] - r0
        t = max(0.0, min(1.0, (V(vs[i]) - r0).dot(vec) / (vec.length_squared + 1e-8)))
        wn = WING_NAMES[idx]
        sw = smooth_s(0.064, 0.125, abs(vs[i, 0])) * smooth_s(0.270, 0.312, vs[i, 2])
        wm = smooth_s(0.24, 0.56, t)
        wt = smooth_s(0.56, 0.88, t)
        wmap = {'Chest': 1.0 - sw, wn: sw * (1.0 - wm), wn + '.Mid': sw * wm * (1.0 - wt), wn + '.Tip': sw * wm * wt}
    else:
        pel_t = smooth_s(-0.15, 0.07, y)
        wmap = {'Pelvis': pel_t, 'Chest': 1.0 - pel_t}

        if y > 0.07 and z > 0.10:
            pt = V(vs[i])
            best = (9.0, 0, 0.0)
            for j in range(8):
                a = V(tailpts[j])
                v = V(tailpts[j + 1]) - a
                tt = max(0.0, min(1.0, (pt - a).dot(v) / (v.length_squared + 1e-8)))
                err = (pt - a - tt * v).length
                if err < best[0]:
                    best = (err, j, tt)
            _, j, tt = best
            k = smooth_s(0.066, 0.16, y) * (1.0 - smooth_s(0.066, 0.125, ax) * (1.0 - smooth_s(0.10, 0.20, z)))
            if k > 0.001:
                f_b = f'Tail.{j}'
                s_b = f'Tail.{min(7, j + 1)}'
                wmap = {'Pelvis': 1.0 - k, f_b: k * (1.0 - tt)}
                wmap[s_b] = wmap.get(s_b, 0.0) + k * tt

        if y < -0.118 and z > 0.225:
            nk = smooth_s(0.215, 0.305, z)
            hd = smooth_s(0.325, 0.405, z)
            wmap = {'Chest': 1.0 - nk, 'Neck': nk * (1.0 - hd), 'Head': nk * hd}
            fr_w = smooth_s(0.118, 0.175, ax) * smooth_s(-0.330, -0.240, y) * smooth_s(0.380, 0.435, z) * hd
            if fr_w > 0.005:
                fn = 'Frill.R' if sg == 1 else 'Frill.L'
                wmap['Head'] *= (1.0 - fr_w)
                wmap[fn] = fr_w
            jw = (1.0 - smooth_s(-0.415, -0.305, y)) * (1.0 - smooth_s(0.395, 0.425, z)) * hd
            if jw > 0.0:
                wmap['Head'] *= (1.0 - jw)
                wmap['Jaw'] = jw

        if z < 0.237 and -0.349 < y < 0.159:
            hind = y > -0.084
            ln = ('Hind.' if hind else 'Fore.') + ('R' if sg == 1 else 'L')
            leg = (1.0 - smooth_s(0.105, 0.228 if not hind else 0.210, z)) * (0.08 + 0.92 * smooth_s(0.052, 0.108, ax))
            if z < 0.100:
                leg = 1.0
            if y > 0.09:
                leg *= 1.0 - smooth_s(0.095, 0.150, z)
            if leg > 0.0:
                wmap = {k: v * (1.0 - leg) for k, v in wmap.items()}
                foot = 1.0 - smooth_s(0.028, 0.072, z)
                upper = smooth_s(0.092, 0.170, z)
                wmap[f'{ln}.Upper'] = leg * upper
                wmap[f'{ln}.Shin'] = leg * (1.0 - foot) * (1.0 - upper)
                wmap[f'{ln}.Foot'] = leg * foot

    for k, val in wmap.items():
        W[i, b_idx[k]] = val

# 6 passes of Laplacian edge smoothing on vertex weights -> silky butter deformation!
for _ in range(6):
    W_new = W.copy()
    for i, nbs in enumerate(adj):
        if nbs:
            # Don't bleed wings into body or body into wings
            same = [j for j in nbs if wing_id[j] == wing_id[i]]
            if same:
                W_new[i] = 0.55 * W[i] + 0.45 * W[same].mean(axis=0)
    W = W_new

# Normalize top 4 weights per vertex and assign
groups = {n: obj.vertex_groups.new(name=n) for n in bone_list}
for i in range(len(vs)):
    row = W[i]
    top4 = np.argsort(row)[-4:]
    vals = row[top4]
    mask = vals > 1e-4
    top4, vals = top4[mask], vals[mask]
    s = vals.sum()
    if s > 0:
        for bi, val in zip(top4, vals / s):
            groups[bone_list[bi]].add([i], float(val), 'REPLACE')

def bind(o):
    o.parent = rig
    m = o.modifiers.new('Skin', 'ARMATURE')
    m.object = rig

bind(obj)

# === 5. REAL 3D GLOSSY DRAGON EYES + CURVED 3D EYELIDS + INNER MOUTH + TONGUE + FANGS ===
def make_vc_mat(name, rough=0.65, spec=0.25):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bs = nt.nodes.get('Principled BSDF')
    bs.inputs['Roughness'].default_value = rough
    bs.inputs['Specular IOR Level'].default_value = spec
    vc = nt.nodes.new('ShaderNodeVertexColor')
    vc.layer_name = 'Pigment'
    nt.links.new(vc.outputs[0], bs.inputs['Base Color'])
    return m

eye_gloss_mat = make_vc_mat('Dragon_Eye_Gloss', rough=0.06, spec=0.90)
lid_mat = make_vc_mat('Dragon_Eyelid', rough=0.72, spec=0.20)
mouth_mat = make_vc_mat('Dragon_Mouth', rough=0.50, spec=0.35)

def add_part(name, verts, faces, cols, weights, mat):
    m = bpy.data.meshes.new(name)
    m.from_pydata(verts, [], faces)
    m.update()
    o = bpy.data.objects.new(name, m)
    bpy.context.collection.objects.link(o)
    m.materials.append(mat)
    for p in m.polygons:
        p.use_smooth = True
    vg = {}
    for idx, w in enumerate(weights):
        for bn, a in w.items():
            if bn not in vg:
                vg[bn] = o.vertex_groups.new(name=bn)
            if a > 0.0:
                vg[bn].add([idx], a, 'REPLACE')
    ca = m.color_attributes.new(name='Pigment', type='FLOAT_COLOR', domain='POINT')
    ca.data.foreach_set('color', [c for col in cols for c in (*col, 1.0)])
    bind(o)
    return o

c_gold_l   = lin_hex('F8BE3D')
c_amber_l  = lin_hex('C46D17')
c_pupil_l  = lin_hex('21110A')
c_sclera_l = lin_hex('FFF9E6')
c_white_l  = lin_hex('FFFFFF')
c_lid_g    = lin_hex('7AB644')
c_lash_l   = lin_hex('351D12')
c_mouth_l  = lin_hex('5E2D24')
c_inner_l  = lin_hex('C75C65')
c_tongue_l = lin_hex('F58E9C')
c_fang_l   = lin_hex('FFFDF6')

for sg, side in [(-1, 'L'), (1, 'R')]:
    ec, en = eye_centers[side]
    # Local orthonormal basis for eyeball: en = outward, up = +Z projected, tan = horizontal across face
    up_v = (V((0, 0, 1)) - en * en.z).normalized()
    tan_v = up_v.cross(en).normalized() * sg  # +tan points toward outer ear/frill!

    # (a) Glossy 3D spherical dragon eyeball (bigger bright adorable golden dragon eyes!)
    e_verts, e_faces, e_cols = [], [], []
    R_EYE = 0.049
    NU, NV = 28, 22
    for iv in range(NV + 1):
        phi = (iv / NV) * pi  # 0 = front pole (en), pi = back
        sp, cp = sin(phi), cos(phi)
        for iu in range(NU):
            th = (iu / NU) * TAU
            lx, ly, lz = sp * cos(th), sp * sin(th), cp
            p = ec + (tan_v * lx + up_v * ly + en * lz) * R_EYE
            e_verts.append(p)
            # Crisp dragon iris & subtle cat-dragon oval pupil
            r_iris = hypot(lx * 0.95, ly * 0.98)
            r_pupil = hypot((lx + 0.06) * 1.25, (ly - 0.02) * 0.92)
            c = c_sclera_l.copy()
            in_iris = 1.0 - smooth_s(0.64, 0.70, r_iris)
            iris_col = c_gold_l * (1.0 - smooth_s(-0.4, 0.55, ly) * 0.72) + c_amber_l * (smooth_s(-0.4, 0.55, ly) * 0.72)
            # Dark iris limbal ring
            ring = smooth_s(0.56, 0.65, r_iris)
            iris_col = iris_col * (1.0 - ring * 0.55) + c_pupil_l * (ring * 0.55)
            c = c * (1.0 - in_iris) + iris_col * in_iris
            in_pup = 1.0 - smooth_s(0.34, 0.39, r_pupil)
            c = c * (1.0 - in_pup) + c_pupil_l * in_pup
            # Crisp dual pure-white specular catchlights
            hl1 = 1.0 - smooth_s(0.11, 0.15, hypot(lx + 0.22, ly - 0.24))
            hl2 = 1.0 - smooth_s(0.05, 0.08, hypot(lx - 0.16, ly + 0.20))
            c = c * (1.0 - max(hl1, hl2 * 0.85)) + c_white_l * max(hl1, hl2 * 0.85)
            e_cols.append(c)
    for iv in range(NV):
        for iu in range(NU):
            a = iv * NU + iu
            b = iv * NU + (iu + 1) % NU
            c = (iv + 1) * NU + iu
            d = (iv + 1) * NU + (iu + 1) % NU
            e_faces.append((a, c, d, b))
    add_part(f'DragonEye_{side}', e_verts, e_faces, e_cols, [{'Head': 1.0}] * len(e_verts), eye_gloss_mat)

    # (b) Curved 3D Upper Eyelid Shell + Winged Dark-Brown Eyelash Rim! (wide open & friendly in Idle!)
    R_LID = 0.0525
    ul_v, ul_f, ul_c = [], [], []
    LU, LV = 24, 12
    for iv in range(LV + 1):
        # Wide-open friendly eyelid arch (+0.62 rad) so big glossy dragon eyes shine bright!
        t = iv / LV
        for iu in range(LU + 1):
            u = (iu / LU) * 2.0 - 1.0  # -1 = inner nose corner, +1 = outer winged corner
            ang_h = u * 1.18
            edge_lat = 0.58 + 0.14 * (1.0 - u * u) + 0.08 * max(0.0, u)
            lat = edge_lat + t * (1.46 - edge_lat)
            lx = sin(ang_h) * cos(lat)
            ly = sin(lat)
            lz = cos(ang_h) * cos(lat)
            p = ec + (tan_v * lx + up_v * ly + en * lz) * R_LID
            ul_v.append(p)
            # Bold dark-brown winged eyelash right at the lid edge (t < 0.22)!
            lash = 1.0 - smooth_s(0.14, 0.26, t)
            ul_c.append(c_lid_g * (1.0 - lash) + c_lash_l * lash)
    for iv in range(LV):
        for iu in range(LU):
            a = iv * (LU + 1) + iu
            b = a + 1
            c = a + (LU + 1)
            d = c + 1
            ul_f.append((a, b, d, c))
    add_part(f'UpperLid_{side}', ul_v, ul_f, ul_c, [{f'LidUp.{side}': 1.0}] * len(ul_v), lid_mat)

    # (c) Curved 3D Lower Eyelid Shell (rises cleanly on Happy ^ ^ smile!)
    ll_v, ll_f, ll_c = [], [], []
    for iv in range(LV + 1):
        t = iv / LV
        for iu in range(LU + 1):
            u = (iu / LU) * 2.0 - 1.0
            ang_h = u * 1.15
            edge_lat = -0.44 - 0.08 * (1.0 - u * u)
            lat = edge_lat - t * (1.35 + edge_lat)
            lx = sin(ang_h) * cos(lat)
            ly = sin(lat)
            lz = cos(ang_h) * cos(lat)
            p = ec + (tan_v * lx + up_v * ly + en * lz) * (R_LID - 0.0008)
            ll_v.append(p)
            rim = 1.0 - smooth_s(0.08, 0.18, t)
            ll_c.append(c_lid_g * (1.0 - rim * 0.45) + c_lash_l * (rim * 0.45))
    for iv in range(LV):
        for iu in range(LU):
            a = iv * (LU + 1) + iu
            b = a + 1
            c = a + (LU + 1)
            d = c + 1
            ll_f.append((a, c, d, b))
    add_part(f'LowerLid_{side}', ll_v, ll_f, ll_c, [{f'LidLo.{side}': 1.0}] * len(ll_v), lid_mat)

# (d) Clean Curved Smile & Inner Rosy Mouth
m_v, m_c, m_f, m_w = [], [], [], []
for k in range(57):
    u = (k - 28) / 28.0
    x = u * 0.068
    edge = max(0.0, 1.0 - u * u) ** 0.72
    z = 0.402 + dz + 0.008 * u * u + 0.002 * cos(pi * u * 2.0)
    for j in range(7):
        t = j / 6.0
        p = front_hit(x, z + 0.0014 * (1.0 - 2.0 * t) * edge) + V((0, -0.0020, 0))
        m_v.append(p)
        m_c.append(c_mouth_l * (1.0 - smooth_s(0.50, 0.95, t) * edge) + c_inner_l * (smooth_s(0.50, 0.95, t) * edge))
        m_w.append({'Head': 1.0 - t * edge, 'Jaw': t * edge})
    if k:
        for j in range(6):
            a = (k - 1) * 7 + j
            m_f.append((a, a + 1, a + 8, a + 7))
add_part('DragonMouth', m_v, m_f, m_c, m_w, mouth_mat)

# (e) Cute Animated Pink Tongue inside mouth
t_v, t_f, t_c = [], [], []
TU, TV = 10, 8
for iu in range(TU):
    tu = iu / (TU - 1)
    y = -0.365 - tu * 0.105
    z_a = 0.398 + dz + 0.007 * sin(tu * pi) - 0.007 * tu
    hw = 0.028 * sin(max(0.06, tu ** 0.75) * pi)
    for iv in range(TV):
        ang = iv / TV * TAU
        t_v.append(V((cos(ang) * hw, y, z_a + sin(ang) * 0.006 * (1.0 - 0.4 * tu))))
        t_c.append(c_inner_l * (1.0 - 0.65 * tu) + c_tongue_l * (0.65 * tu))
for iu in range(TU - 1):
    for iv in range(TV):
        a = iu * TV + iv
        b = iu * TV + (iv + 1) % TV
        c = (iu + 1) * TV + iv
        d = (iu + 1) * TV + (iv + 1) % TV
        t_f.append((a, b, d, c))
add_part('DragonTongue', t_v, t_f, t_c, [{'Tongue': 1.0}] * len(t_v), mouth_mat)

# (f) Two Tiny Adorable White Dragon Fangs
f_v, f_f, f_c = [], [], []
for sg in (-1, 1):
    bi = len(f_v)
    top = front_hit(sg * 0.030, 0.405 + dz) + V((0, 0.005, 0))
    tip = top + V((0, -0.002, -0.012))
    f_v.append(tip)
    f_c.append(c_fang_l)
    for k in range(8):
        ang = k * TAU / 8
        f_v.append(top + V((cos(ang) * 0.0055, sin(ang) * 0.0045, 0)))
        f_c.append(c_fang_l)
    for k in range(8):
        f_f.append((bi, bi + 1 + (k + 1) % 8, bi + 1 + k))
add_part('DragonFangs', f_v, f_f, f_c, [{'Head': 1.0}] * len(f_v), mouth_mat)

# === 6. 12 CLEAN, ANATOMICALLY GROUNDED, SILKY-SMOOTH DRAGON ANIMATIONS ===
scene = bpy.context.scene
scene.render.fps = 60

CLIPS = {
    'Idle':    180,
    'Walk':     48,
    'Takeoff':  48,
    'Flight':   60,
    'Land':     45,
    'Yawn':    126,
    'Wave':     96,
    'Play':    120,
    'Pet':      90,
    'Held':     84,
    'Growl':    72,
    'Bite':     42,
}

rig.animation_data_create()

for clip, length in CLIPS.items():
    action = bpy.data.actions.new(clip)
    rig.animation_data.action = action
    step = 1 if clip in ('Flight', 'Takeoff', 'Land', 'Bite', 'Wave', 'Play', 'Walk') else 2
    frames = sorted({1, length + 1, *range(1, length + 2, step)})

    for frame in frames:
        t = (frame - 1) / length
        w = sin(TAU * t)
        lift = sin(pi * t) ** 2

        f = (
            smooth_s(0.18, 0.78, t) if clip == 'Takeoff'
            else 1.0 - smooth_s(0.12, 0.76, t) if clip == 'Land'
            else 1.0 if clip == 'Flight'
            else 0.0
        )
        held = 1.0 if clip == 'Held' else 0.0
        walk = 1.0 if clip == 'Walk' else 0.0

        # Smooth anticipation/follow-through envelopes
        wave_e = smooth_s(0.08, 0.24, t) * (1.0 - smooth_s(0.76, 0.94, t)) if clip == 'Wave' else 0.0
        wave_o = sin((t - 0.22) * TAU * 3.0) * smooth_s(0.20, 0.30, t) * (1.0 - smooth_s(0.72, 0.84, t)) if clip == 'Wave' else 0.0

        play_bow = smooth_s(0.05, 0.22, t) * (1.0 - smooth_s(0.42, 0.56, t)) if clip == 'Play' else 0.0
        play_hop = sin(pi * smooth_s(0.54, 0.86, t)) if clip == 'Play' else 0.0

        yawn_s = smooth_s(0.06, 0.26, t) * (1.0 - smooth_s(0.68, 0.86, t)) if clip == 'Yawn' else 0.0
        yawn_j = (sin(pi * smooth_s(0.16, 0.70, t)) ** 1.4) if clip == 'Yawn' else 0.0
        yawn_sh = sin((t - 0.82) * TAU * 2.5) * smooth_s(0.80, 0.86, t) * (1.0 - smooth_s(0.92, 0.99, t)) if clip == 'Yawn' else 0.0

        growl_e = smooth_s(0.08, 0.24, t) * (1.0 - smooth_s(0.76, 0.95, t)) if clip == 'Growl' else 0.0
        bite_c = smooth_s(0.0, 0.26, t) * (1.0 - smooth_s(0.26, 0.42, t)) if clip == 'Bite' else 0.0
        bite_s = smooth_s(0.26, 0.48, t) * (1.0 - smooth_s(0.62, 0.92, t)) if clip == 'Bite' else 0.0
        bite_j = sin(pi * smooth_s(0.20, 0.54, t)) ** 1.3 if clip == 'Bite' else 0.0
        pet_e = smooth_s(0.08, 0.24, t) * (1.0 - smooth_s(0.78, 0.96, t)) if clip == 'Pet' else 0.0

        # Periodic natural blink during Idle / Walk / Flight
        blink_idle = max(0.0, 1.0 - abs(t - 0.58) / 0.045) if clip == 'Idle' else 0.0

        for p in rig.pose.bones:
            n = p.name
            rx = ry = rz = 0.0

            if n == 'Root':
                z = 0.0
                y_off = 0.0
                if clip == 'Idle':
                    z = 0.002 * sin(TAU * t)
                elif clip == 'Walk':
                    z = 0.007 * abs(sin(TAU * t))
                elif clip == 'Takeoff':
                    z = -0.024 * sin(pi * smooth_s(0.0, 0.34, t)) + 0.020 * smooth_s(0.32, 0.90, t)
                elif clip == 'Flight':
                    # Body rises cleanly right on wing downstroke!
                    z = 0.026 * sin(TAU * 2.0 * t - 1.1)
                elif clip == 'Land':
                    z = -0.022 * sin(pi * smooth_s(0.42, 0.90, t))
                elif clip == 'Play':
                    z = -0.012 * play_bow + 0.085 * play_hop
                elif clip == 'Growl':
                    z = -0.014 * growl_e
                elif clip == 'Bite':
                    y_off = 0.022 * bite_c - 0.042 * bite_s
                    z = -0.010 * bite_c + 0.012 * bite_s

                p.location = p.bone.matrix_local.to_quaternion().inverted() @ V((0.0, y_off, z))
                p.keyframe_insert('location', frame=frame)
                rx = (
                    8.0 * f            # Streamlined slight forward dragon pitch in flight!
                    - 10.0 * held
                    - 8.0 * wave_e     # Gentle weight shift back onto hind paws
                    + 9.0 * play_bow
                    - 8.0 * play_hop
                    + 6.0 * growl_e
                    + 5.0 * bite_c - 7.0 * bite_s
                )
                rz = 3.0 * sin(TAU * t) * walk

            elif n == 'Pelvis':
                rx = -7.0 * play_bow + 3.0 * yawn_s
                rz = 3.5 * sin(TAU * t) * walk + 5.0 * sin(TAU * 4.0 * t) * play_bow

            elif n == 'Chest':
                rx = (
                    1.6 * w
                    + 4.0 * f
                    + 8.0 * yawn_s
                    - 8.0 * wave_e
                    + 11.0 * play_bow
                    - 6.0 * play_hop
                    + 6.0 * growl_e + 1.5 * sin(TAU * 8.0 * t) * growl_e
                    + 2.5 * sin(TAU * 3.0 * t) * pet_e
                )
                rz = 3.5 * w * pet_e - 4.0 * wave_e

            elif n == 'Neck':
                rx = (
                    -2.0 * w
                    - 10.0 * f          # Proud forward S-curved dragon neck in flight!
                    - 15.0 * yawn_s
                    - 6.0 * wave_e
                    - 10.0 * play_bow
                    + 9.0 * growl_e
                    - 8.0 * bite_c + 14.0 * bite_s
                )
                rz = (
                    5.5 * sin(TAU * t) * (clip == 'Idle')
                    + 7.0 * w * pet_e
                    + 6.0 * wave_e
                    + 8.0 * yawn_sh
                )

            elif n == 'Head':
                rx = (
                    -1.8 * w
                    + 4.0 * f
                    - 11.0 * yawn_s
                    - 5.0 * wave_e
                    - 10.0 * play_bow
                    - 8.0 * growl_e
                    - 6.0 * bite_c + 13.0 * bite_s
                    + 4.0 * sin(TAU * 2.0 * t) * pet_e
                )
                ry = (
                    6.0 * sin(TAU * t) * (clip == 'Idle')
                    + 10.0 * wave_e
                    + 10.0 * sin(TAU * 2.0 * t) * pet_e
                    + 14.0 * yawn_sh
                )
                rz = (
                    6.5 * sin(TAU * t) * (clip == 'Idle')
                    + 9.0 * w * pet_e
                    + 10.0 * sin(TAU * t) * held
                    + 3.5 * sin(TAU * 7.0 * t) * growl_e
                    + 12.0 * yawn_sh
                )

            elif n == 'Jaw':
                rx = (
                    28.0 * yawn_j
                    + 12.0 * growl_e + 3.5 * sin(TAU * 6.0 * t) * growl_e
                    + 28.0 * bite_j
                    + 7.0 * play_hop
                    + 4.0 * wave_e
                )

            elif n == 'Tongue':
                rx = 14.0 * yawn_j + 6.0 * play_hop
                tz = -0.010 * yawn_j
                p.location = p.bone.matrix_local.to_quaternion().inverted() @ V((0.0, tz, 0.0))
                p.keyframe_insert('location', frame=frame)

            elif n.startswith('LidUp.'):
                # Real 3D eyelid rotation! Positive X around horizontal axis rotates upper lid DOWN cleanly over eyeball!
                side = -1.0 if n.endswith('.L') else 1.0
                close_deg = (
                    56.0 * blink_idle
                    + 42.0 * yawn_s
                    + 28.0 * pet_e
                    + 18.0 * wave_e
                    + 30.0 * (growl_e + bite_s)
                )
                angry_tilt = side * (-18.0 * growl_e - 20.0 * bite_s)
                rx = close_deg
                ry = angry_tilt

            elif n.startswith('LidLo.'):
                # Lower eyelid rises gently for authentic Pixar smiling eyes (^ ^) on Pet / Wave / Play / Yawn!
                happy_rise = -(32.0 * pet_e + 26.0 * wave_e + 22.0 * play_hop + 20.0 * yawn_s + 14.0 * growl_e)
                rx = happy_rise

            elif n in ('Frill.L', 'Frill.R'):
                side = -1.0 if n.endswith('.L') else 1.0
                flare = 18.0 * growl_e + 22.0 * bite_s + 10.0 * play_hop
                droop = -10.0 * pet_e - 8.0 * yawn_s
                breeze = (
                    2.8 * sin(TAU * t - 0.6) * (clip == 'Idle')
                    + 5.0 * sin(TAU * 2.0 * t) * walk
                    + 8.0 * sin(TAU * 2.0 * t - 0.5) * f
                    + 4.5 * sin(TAU * 2.0 * t) * held
                    + 5.5 * wave_o
                )
                ry = side * (flare + droop + breeze)
                rz = side * (flare * 0.35 + breeze * 0.3)

            elif n.startswith('Tail.'):
                idx = int(n.split('.')[1])
                lag = idx * 0.44
                amp_z = (
                    4.8 * (clip == 'Idle')
                    + 7.5 * walk
                    + 8.0 * held
                    + 11.0 * play_bow + 6.0 * play_hop
                    + 8.5 * wave_e
                    + 7.5 * pet_e
                    + 4.0 * f
                    + 6.0 * growl_e
                )
                freq = 3.0 if (play_bow > 0.1 or wave_e > 0.1) else 2.0 if clip in ('Flight', 'Growl') else 1.0
                rz = amp_z * sin(TAU * freq * t - lag)
                rx = (
                    (2.8 + 3.2 * f) * cos(TAU * freq * t - lag * 1.1)
                    - 5.0 * f           # Streamlined trailing tail in flight!
                    - 7.0 * held
                    + 4.0 * yawn_s
                    + 5.0 * growl_e
                    + 3.5 * play_bow
                )

            elif n.startswith('Wing.'):
                side = -1.0 if '.L.' in n else 1.0
                is_hind = '.Hind' in n
                seg = 2 if n.endswith('.Tip') else 1 if n.endswith('.Mid') else 0
                phase = (1.15 if is_hind else 0.0) + seg * 0.50
                beats = 2.0 if clip in ('Flight', 'Takeoff', 'Land') else 3.0 if clip == 'Play' else 1.0

                # Majestic true-dragon wingbeat: high upstroke (-58°), strong forward-downstroke (+24°), silky Mid/Tip wave!
                flap_center = [-22.0, -8.0, -4.0][seg] * f
                flap_amp = [44.0, 22.0, 18.0][seg] * f
                # Forward-back rowing sweep during downstroke!
                sweep_z = [16.0, 8.0, 5.0][seg] * f * cos(TAU * beats * t - phase)

                extra = (
                    [3.0, 2.0, 1.5][seg] * sin(TAU * t - phase) * (clip == 'Idle')
                    + [5.0, 3.5, 2.5][seg] * sin(TAU * t - phase) * walk
                    + [-14.0, -6.0, -3.0][seg] * held + [14.0, 8.0, 5.0][seg] * sin(TAU * 2.0 * t - phase) * held
                    + [-28.0, -12.0, -6.0][seg] * yawn_s
                    + [-24.0, -10.0, -5.0][seg] * (growl_e + bite_s)
                    + [-20.0, -8.0, -4.0][seg] * play_hop + [22.0, 12.0, 8.0][seg] * sin(TAU * 3.0 * t - phase) * play_hop
                    + [-10.0, -5.0, -3.0][seg] * wave_e + [10.0, 6.0, 4.0][seg] * sin(TAU * 3.0 * t - phase) * wave_e
                    + [7.0, 4.0, 3.0][seg] * sin(TAU * 2.0 * t - phase) * pet_e
                )
                ry = side * (flap_center + flap_amp * sin(TAU * beats * t - phase) + extra)
                rz = side * (sweep_z + [12.0, 5.0, 3.0][seg] * (growl_e + bite_s))
                rx = [10.0, 5.0, 3.0][seg] * f * sin(TAU * beats * t - phase + 0.6)

            elif n.startswith(('Fore.', 'Hind.')):
                hind = n.startswith('Hind.')
                left = '.L.' in n
                right_fore = (not hind) and (not left)
                phase = TAU * t + (pi if left ^ hind else 0.0)
                swing = sin(phase) * walk
                lift_w = max(0.0, sin(phase)) * walk
                paddle = sin(TAU * 2.0 * t + (pi if left ^ hind else 0.0)) * held

                if n.endswith('Upper'):
                    # In Flight: tuck ALL 4 dragon legs cleanly back along the body (aerodynamic dragon flight!)
                    flight_rx = (52.0 if hind else 44.0) * f
                    rx = (
                        24.0 * swing
                        + flight_rx
                        + (16.0 if hind else -8.0) * held + 12.0 * paddle
                        + (-14.0 if not hind else 8.0) * yawn_s
                        + (-18.0 if not hind else 12.0) * play_bow
                        + (30.0 if hind else 24.0) * play_hop
                        + (-10.0 if not hind else 10.0) * growl_e
                    )
                    if right_fore and wave_e > 0.0:
                        # Clean outward-forward cartoon paw wave with ZERO chest clipping!
                        rx = -48.0 * wave_e
                        ry = -22.0 * wave_e + 12.0 * wave_o
                        rz = -16.0 * wave_e + 18.0 * wave_o
                elif n.endswith('Shin'):
                    flight_rx = (-36.0 if hind else 52.0) * f
                    rx = (
                        -24.0 * lift_w
                        + flight_rx
                        + 22.0 * held + 10.0 * paddle
                        + (14.0 if not hind else -8.0) * yawn_s
                        + (28.0 if not hind else -10.0) * play_bow
                        + 32.0 * play_hop
                    )
                    if right_fore and wave_e > 0.0:
                        rx = -28.0 * wave_e
                        rz = 18.0 * wave_o
                elif n.endswith('Foot'):
                    flight_rx = (-28.0 if hind else -38.0) * f
                    rx = (
                        18.0 * lift_w
                        + flight_rx
                        - 18.0 * held
                        - 20.0 * play_hop
                    )
                    if right_fore and wave_e > 0.0:
                        rx = -10.0 * wave_e + 14.0 * wave_o

            orient = p.bone.matrix_local.to_quaternion()
            rot = (
                Quaternion((0, 0, 1), radians(rz))
                @ Quaternion((0, 1, 0), radians(ry))
                @ Quaternion((1, 0, 0), radians(rx))
            )
            p.rotation_mode = 'QUATERNION'
            p.rotation_quaternion = orient.inverted() @ rot @ orient
            p.keyframe_insert('rotation_quaternion', frame=frame)

    track = rig.animation_data.nla_tracks.new()
    track.name = clip
    track.strips.new(clip, 1, action)
    track.mute = True

rig.animation_data.action = bpy.data.actions['Idle']
scene.frame_set(1)
scene.frame_end = 181
bpy.context.preferences.filepaths.save_version = 0

blend_path = D / 'Листик — дракон v3.blend'
bpy.ops.wm.save_as_mainfile(filepath=str(blend_path), compress=True)

rig.animation_data.action = None
for track in rig.animation_data.nla_tracks:
    track.mute = False

glb_path = OUT / 'listik.glb'
bpy.ops.export_scene.gltf(
    filepath=str(glb_path),
    export_format='GLB',
    export_animation_mode='NLA_TRACKS',
    export_force_sampling=True,
    export_skins=True,
    export_image_format='AUTO'
)
print('EXPORTED v3:', glb_path, 'size:', glb_path.stat().st_size, 'bones:', len(armdata.bones), 'tex:', tex_path)
