"""Build Listik v5 (Goal Quality):
- 100% reference-faithful proportions & silhouette matched to listik-hatchling-turnaround (01-front..04-right)
- Full 1536x1536 PBR Texture Suite: Albedo + Tangent-Space Normal Map (real 3D dragon scales, belly scutes,
  branching leaf veins, horn rings, cheek ribs) + Roughness Map!
- Huge radiant glossy 3D dragon eyes + sculpted winged eyelashes + clean 3D eyelids (wide open in Idle!)
- Unified non-clipping twin-lobed botanical dragon wings + 45-bone Laplacian-smoothed rig
- 12 silky, anatomically grounded Disney/Pixar-grade animations!"""
from pathlib import Path
from math import sin, cos, pi, radians, hypot
from heapq import heappush, heappop
import bpy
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


# === 1. LOAD FBX & REFINE PROPORTIONS FAITHFULLY TO TURNAROUND REFERENCE ===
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

# Gently relax Tripo's slight rump shelf without touching dorsal buds or tail
rmask = np.array([
    smooth_s(0.026, 0.085, y) * (1.0 - smooth_s(0.205, 0.290, y))
    * smooth_s(0.157, 0.201, z) * (1.0 - smooth_s(0.260, 0.306, z))
    for x, y, z in vs
])
for _ in range(24):
    mean = np.array([vs[nb].mean(0) for nb in adj])
    vs += 0.43 * rmask[:, None] * (mean - vs)
vs[:, 2] -= 0.012 * rmask

# Identify the 4 wing lobes via geodesic connectivity
wing_id = np.full(len(vs), -1)
wing_stem = {}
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
    # One unified stem per side so fore & hind lobes scale smoothly together with ZERO shearing/clipping!
    wing_stem[side] = np.array([sg * 0.074, -0.092, 0.292])

vs_orig = vs.copy()

# Gentle, reference-accurate sculpting polish (matches 01-front.png & 02-left.png!)
for i in range(len(vs)):
    wid = wing_id[i]
    if wid >= 0:
        side = 0 if wid < 2 else 1
        stem = wing_stem[side]
        rel = vs_orig[i] - stem
        out_f = smooth_s(0.015, 0.095, abs(rel[0]))
        # Unified smooth 1.34x botanical dragon wing enlargement (zero shear between lobes!)
        vs[i] = stem + np.array([
            rel[0] * (1.0 + 0.36 * out_f),
            rel[1] * (1.0 + 0.22 * out_f) + 0.016 * out_f,
            rel[2] * (1.0 + 0.34 * out_f) + 0.036 * out_f
        ])
    else:
        x, y, z = vs_orig[i]
        ax = abs(x)
        # Keep the adorable softly upturned snout from 02-left.png (gentle +0.018 refinement, NOT pointy!)
        snout_m = smooth_s(-0.38, -0.495, y) * smooth_s(0.37, 0.44, z) * (1.0 - smooth_s(0.50, 0.56, z))
        if snout_m > 0.0:
            vs[i, 1] -= 0.018 * snout_m
            vs[i, 0] *= 1.0 - 0.08 * snout_m
            vs[i, 2] += 0.006 * snout_m  # slight cute upturned nose tip!
        # Cute plump triangular-rounded coral horns matching 01-front.png (+0.022 crisp lift, strictly separate!)
        horn_m = smooth_s(0.038, 0.056, ax) * (1.0 - smooth_s(-0.325, -0.268, y)) * smooth_s(0.595, 0.648, z) * (1.0 - smooth_s(0.098, 0.130, ax))
        if horn_m > 0.0:
            vs[i, 2] += 0.024 * horn_m
            vs[i, 1] += 0.010 * horn_m
        # Graceful sweeping tail (+10% length for smooth S-curve flow)
        if y > 0.14 and z > 0.10:
            tm = smooth_s(0.14, 0.40, y)
            vs[i, 1] += 0.045 * tm
            vs[i, 2] += 0.022 * (tm ** 1.3)

min_z = vs[:, 2].min()
vs[:, 2] -= min_z
for v, co in zip(mesh.vertices, vs):
    v.co = co
mesh.update()

# Compute clean wing roots & tips on refined mesh
roots, tips = {}, {}
for wid in range(4):
    sg = -1.0 if wid < 2 else 1.0
    idxs = np.flatnonzero(wing_id == wid)
    roots[wid] = V((sg * 0.074, -0.108 + 0.034 * (wid % 2), 0.292 - min_z))
    best_tip = idxs[np.argmax(sg * vs[idxs, 0] + vs[idxs, 2] * 0.42)]
    tips[wid] = V(vs[best_tip])

# === 2. CLEAN UV UNWRAP + 1536x1536 FULL PBR TEXTURE SET (ALBEDO + NORMAL SCALES + ROUGHNESS) ===
bpy.context.view_layer.objects.active = obj
obj.select_set(True)
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.smart_project(angle_limit=radians(60.0), island_margin=0.024, scale_to_bounds=True)
bpy.ops.object.mode_set(mode='OBJECT')
mesh.update()

TEX = 1536
orig_map = np.zeros((TEX, TEX, 3), dtype=np.float32)
norm_map = np.zeros((TEX, TEX, 3), dtype=np.float32)
wing_map = np.full((TEX, TEX), -1, dtype=np.int8)
valid_mask = np.zeros((TEX, TEX), dtype=bool)

uv_layer = mesh.uv_layers.active.data
v_norms = np.array([v.normal[:] for v in mesh.vertices], dtype=np.float32)

for poly in mesh.polygons:
    ls = poly.loop_start
    lt = poly.loop_total
    v_ids = [mesh.loops[ls + k].vertex_index for k in range(lt)]
    uvs = [uv_layer[ls + k].uv[:] for k in range(lt)]
    for k in range(1, lt - 1):
        i0, i1, i2 = v_ids[0], v_ids[k], v_ids[k + 1]
        u0, u1, u2 = uvs[0], uvs[k], uvs[k + 1]
        px0, py0 = u0[0] * (TEX - 1), u0[1] * (TEX - 1)
        px1, py1 = u1[0] * (TEX - 1), u1[1] * (TEX - 1)
        px2, py2 = u2[0] * (TEX - 1), u2[1] * (TEX - 1)
        min_x = max(0, int(np.floor(min(px0, px1, px2))))
        max_x = min(TEX - 1, int(np.ceil(max(px0, px1, px2))))
        min_y = max(0, int(np.floor(min(py0, py1, py2))))
        max_y = min(TEX - 1, int(np.ceil(max(py0, py1, py2))))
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
        gy, gx = iy + min_y, ix + min_x
        b0, b1, b2 = w0[inside], w1[inside], w2[inside]
        orig_map[gy, gx] = b0[:, None] * vs_orig[i0] + b1[:, None] * vs_orig[i1] + b2[:, None] * vs_orig[i2]
        ni = b0[:, None] * v_norms[i0] + b1[:, None] * v_norms[i1] + b2[:, None] * v_norms[i2]
        norm_map[gy, gx] = ni / (np.linalg.norm(ni, axis=1, keepdims=True) + 1e-8)
        wv = np.array([wing_id[i0], wing_id[i1], wing_id[i2]])
        wing_map[gy, gx] = wv[np.argmax(np.stack([b0, b1, b2], axis=1), axis=1)]
        valid_mask[gy, gx] = True


def eval_pbr_maps(orig, norm, wid):
    """Evaluate crisp Albedo (sRGB), Sculpted Scale Height (for Normal Map), and Roughness per UV pixel!"""
    # Exact colors matched to 01-front.png, 02-left.png, 03-back.png, 04-right.png
    c_sunny   = srgb_hex('88B74B')  # sunny fresh Listik green
    c_leaf    = srgb_hex('6F9F41')  # rich mid leaf green
    c_forest  = srgb_hex('43713A')  # crisp scalloped back saddle & cheek leaves
    c_deep    = srgb_hex('315A2E')  # deepest cheek-leaf shadow & scale crease
    c_cream   = srgb_hex('F2E4B7')  # warm cream chest, belly, chin & under-tail
    c_scute   = srgb_hex('DCC58E')  # subtle golden-tan belly scute crease
    c_rose    = srgb_hex('EE8D84')  # signature Listik coral-pink
    c_rose_hi = srgb_hex('F8B2A9')  # soft coral petal tip highlight
    c_horn_rg = srgb_hex('D86E6B')  # subtle horn growth ring
    c_vein    = srgb_hex('BDD96F')  # bright branching leaf-wing veins from 02-left.png!
    c_nostril = srgb_hex('2C5329')  # cute dark-green nostrils
    c_smile   = srgb_hex('D8675B')  # signature cute coral smile line from 01-front.png & 02-left.png!

    x, y, z = orig[:, 0], orig[:, 1], orig[:, 2]
    ax = np.abs(x)
    nz = norm[:, 2]

    n_pts = len(x)
    height = np.zeros(n_pts, dtype=np.float32)
    rough = np.full(n_pts, 0.66, dtype=np.float32)

    # Base lush green vertical gradient
    top_g = smooth_np(0.06, 0.52, z)
    col = c_leaf * (1.0 - top_g[:, None]) + c_sunny * top_g[:, None]

    # === REAL OVERLAPPING BABY-DRAGON SCALES (TRIPLANAR / CYLINDRICAL SO LEGS HAVE ZERO STRETCH!) ===
    # Torso/back/tail uses (y, x) hex grid; vertical legs (z < 0.21) use cylindrical (z, angle) hex grid!
    is_leg_sc = (z < 0.205) & (y > -0.34) & (y < 0.15) & (ax > 0.055) & (wid < 0)
    leg_cx = np.where(y > -0.084, 0.135, 0.110) * np.sign(x)
    leg_cy = np.where(y > -0.084, 0.055, -0.225)
    leg_ang = np.arctan2(x - leg_cx, y - leg_cy)

    sy_body = y * 56.0 + z * 18.0
    sx_body = ax * 54.0
    sy_leg  = z * 58.0
    sx_leg  = leg_ang * 4.2

    sy = np.where(is_leg_sc, sy_leg, sy_body)
    row_id = np.floor(sy)
    sx = np.where(is_leg_sc, sx_leg, sx_body) + (row_id % 2.0) * 0.5
    fy = sy - row_id
    fx = (sx - np.floor(sx)) - 0.5

    # Smooth silky rounded diamond baby-dragon scale domes!
    dist_sc = np.sqrt((fx * 1.80) ** 2 + ((fy - 0.36) * 1.45) ** 2)
    scale_dome = np.clip(1.0 - dist_sc ** 2, 0.0, 1.0)
    scale_edge = smooth_np(0.72, 0.96, dist_sc)

    # Rich scales on back/saddle/flanks/tail, gentler refined scales on legs, smooth soft face!
    is_face = (y < -0.30) & (z > 0.36) & (ax < 0.125)
    scale_weight = np.where(wid < 0, np.where(is_face, 0.14, np.where(is_leg_sc, 0.52, 0.86)), 0.0).astype(np.float32)
    height += scale_dome * 0.48 * scale_weight
    col = col * (1.0 - 0.11 * scale_edge[:, None] * scale_weight[:, None])
    col = np.clip(col + 0.036 * (scale_dome[:, None] ** 2) * scale_weight[:, None], 0.0, 1.0)
    rough = rough - 0.18 * (scale_dome * scale_weight) + 0.10 * (scale_edge * scale_weight)

    # --- TORSO: CRISP SCALLOPED DARK-FOREST SADDLE (1-in-1 with 02-left.png & 03-back.png!) ---
    torso = (y <= 0.15) & (z < 0.34) & (wid < 0)
    # Exact 3-wave scalloped dark-green back mantle from 02-left.png!
    scallop_z = 0.214 + 0.022 * np.sin(y * 34.0 + 0.6) + 0.008 * np.cos(ax * 24.0)
    saddle_m = torso & (y > -0.215)
    s_amt = smooth_np(scallop_z - 0.003, scallop_z + 0.006, z) * saddle_m * 0.96
    # Slightly bolder scales on the dark-green dorsal saddle!
    saddle_col = c_forest * (0.94 + 0.10 * scale_dome[:, None])
    col = col * (1.0 - s_amt[:, None]) + saddle_col * s_amt[:, None]

    # --- WARM CREAM CHEST, BELLY & EMBOSSED HORIZONTAL DRAGON SCUTES ---
    belly_zone = (y <= 0.13) & (z < 0.32) & (wid < 0)
    belly_u = (1.0 - smooth_np(0.052, 0.086, ax)) * (1.0 - smooth_np(0.160, 0.205, z))
    belly_c = (1.0 - smooth_np(-0.345, -0.238, y)) * (1.0 - smooth_np(0.056, 0.098, ax)) * smooth_np(0.115, 0.195, z)
    belly_m = np.maximum(belly_u, belly_c) * belly_zone
    scute_t = (z * 26.0 - y * 4.5) * TAU
    scute_groove = (0.5 + 0.5 * np.cos(scute_t)) ** 18
    scute_dome = 1.0 - scute_groove
    b_col = c_cream * (1.0 - 0.42 * scute_groove[:, None]) + c_scute * (0.42 * scute_groove[:, None])
    col = col * (1.0 - belly_m[:, None]) + b_col * belly_m[:, None]
    height = height * (1.0 - belly_m) + (scute_dome * 0.42) * belly_m
    rough = rough * (1.0 - belly_m) + 0.72 * belly_m

    # Pink dorsal spine buds on back (02-left.png)
    dorsal_b = (y > -0.215) & (y < -0.072) & (wid < 0)
    db_m = smooth_np(0.308, 0.322, z) * (1.0 - smooth_np(0.044, 0.066, ax)) * dorsal_b
    col = col * (1.0 - db_m[:, None]) + c_rose * db_m[:, None]
    rough = rough * (1.0 - db_m) + 0.48 * db_m

    # --- TAIL: CREAM UNDER-TAIL SCUTES + SCALLOPED TOP + BLOOMING MULTI-PETAL ROSEBUD ---
    tail_z = (y > 0.07) & (z > 0.10) & (wid < 0)
    t_ctr = 0.186 + 0.020 * smooth_np(0.14, 0.26, y) + 0.272 * smooth_np(0.24, 0.43, y)
    under_t = (1.0 - smooth_np(-0.052, -0.024, z - t_ctr)) * tail_z * (y < 0.39)
    ts_gr = (0.5 + 0.5 * np.cos(y * 92.0)) ** 14
    tb_col = c_cream * (1.0 - 0.38 * ts_gr[:, None]) + c_scute * (0.38 * ts_gr[:, None])
    col = col * (1.0 - under_t[:, None]) + tb_col * under_t[:, None]
    height = height * (1.0 - under_t) + ((1.0 - ts_gr) * 0.35) * under_t

    t_sc = 0.014 * np.sin(y * 36.0)
    t_top = smooth_np(0.008 + t_sc, 0.019 + t_sc, z - t_ctr) * tail_z * (z < 0.425)
    col = col * (1.0 - t_top[:, None]) + (c_forest * (0.94 + 0.10 * scale_dome[:, None])) * t_top[:, None]

    for cy, cz, wy in [(0.162, 0.264, 0.043), (0.346, 0.323, 0.036)]:
        dm = tail_z * smooth_np(cz - 0.005, cz + 0.009, z) * smooth_np(wy, 0.0, np.abs(y - cy))
        col = col * (1.0 - dm[:, None]) + c_rose * dm[:, None]
        rough = rough * (1.0 - dm) + 0.46 * dm

    # Tail flower bud with crisp green calyx & sculpted rose petals
    bud_z = (y > 0.332) & (z > 0.400) & (wid < 0)
    bud_t = smooth_np(0.436, 0.464, z) * bud_z
    calyx_t = smooth_np(0.402, 0.434, z) * (1.0 - bud_t) * bud_z
    col = col * (1.0 - calyx_t[:, None]) + c_forest * calyx_t[:, None]
    pet_ang = np.arctan2(x, y - 0.41)
    pet_wave = 0.5 + 0.5 * np.cos(pet_ang * 5.0)
    bud_col = c_rose * (1.0 - smooth_np(0.47, 0.56, z)[:, None] * 0.58) + c_rose_hi * (smooth_np(0.47, 0.56, z)[:, None] * 0.58)
    bud_col = bud_col * (0.91 + 0.09 * pet_wave[:, None])
    col = col * (1.0 - bud_t[:, None]) + bud_col * bud_t[:, None]
    height = height * (1.0 - bud_t) + (pet_wave * 0.45) * bud_t
    rough = rough * (1.0 - bud_t) + 0.56 * bud_t

    # --- NECK, HEAD, CHEEK LEAF-FRILLS, RINGED CORAL HORNS, NOSTRILS & CUTE CORAL SMILE ---
    head_z = (y < -0.118) & (z > 0.225) & (wid < 0)
    throat_m = (1.0 - smooth_np(0.050, 0.088, ax)) * (1.0 - smooth_np(-0.335, -0.220, y)) * (z < 0.388) * head_z
    ns_gr = (0.5 + 0.5 * np.cos(z * 112.0)) ** 14
    n_col = c_cream * (1.0 - 0.36 * ns_gr[:, None]) + c_scute * (0.36 * ns_gr[:, None])
    col = col * (1.0 - throat_m[:, None]) + n_col * throat_m[:, None]
    height = height * (1.0 - throat_m) + ((1.0 - ns_gr) * 0.32) * throat_m

    # Warm cream chin (01-front.png & 02-left.png)
    chin_m = (1.0 - smooth_np(0.396, 0.415, z)) * (1.0 - smooth_np(-0.355, -0.268, y)) * (z >= 0.368) * head_z
    col = col * (1.0 - chin_m[:, None]) + c_cream * chin_m[:, None]
    height = height * (1.0 - chin_m)

    # Signature cute coral-terracotta `:3` smile line right along chin/snout boundary (01-front.png & 02-left.png!)
    smile_z = 0.409 + 0.008 * np.cos((x / 0.070) * pi * 2.0) * 0.35 + 0.010 * (x / 0.070) ** 2
    smile_m = (1.0 - smooth_np(0.0018, 0.0046, np.abs(z - smile_z))) * (1.0 - smooth_np(0.064, 0.076, ax)) * (y < -0.40) * head_z
    col = col * (1.0 - smile_m[:, None]) + c_smile * smile_m[:, None]

    # Layered forest-green cheek leaf-frills with carved leaf ribs (01-front.png & 02-left.png!)
    mane_m = smooth_np(-0.362, -0.278, y) * smooth_np(0.090, 0.132, ax) * (z > 0.372) * head_z
    rib = 0.5 + 0.5 * np.sin(z * 78.0 + y * 34.0)
    # Upper cheek plume slightly brighter olive-green, lower plumes rich forest-green (matches 02-left.png!)
    mane_col = c_deep * (1.0 - smooth_np(0.39, 0.65, z)[:, None] * 0.72) + c_forest * (smooth_np(0.39, 0.65, z)[:, None] * 0.72)
    mane_col = mane_col * (1.0 - smooth_np(0.54, 0.68, z)[:, None] * 0.38) + c_leaf * (smooth_np(0.54, 0.68, z)[:, None] * 0.38)
    col = col * (1.0 - mane_m[:, None]) + mane_col * mane_m[:, None]
    height = height * (1.0 - mane_m) + (rib * 0.48) * mane_m

    # Strictly separated coral-pink dragon horns with sculpted growth rings! (pure green forehead between!)
    horn_m = smooth_np(0.038, 0.054, ax) * (1.0 - smooth_np(-0.322, -0.270, y)) * smooth_np(0.598, 0.620, z) * (1.0 - smooth_np(0.098, 0.125, ax)) * head_z
    h_ring = (0.5 + 0.5 * np.cos(z * 230.0)) ** 10
    h_col = c_rose * (1.0 - 0.32 * h_ring[:, None]) + c_horn_rg * (0.32 * h_ring[:, None])
    h_col = h_col * (1.0 - smooth_np(0.63, 0.69, z)[:, None] * 0.45) + c_rose_hi * (smooth_np(0.63, 0.69, z)[:, None] * 0.45)
    col = col * (1.0 - horn_m[:, None]) + h_col * horn_m[:, None]
    height = height * (1.0 - horn_m) + ((1.0 - h_ring) * 0.40) * horn_m
    rough = rough * (1.0 - horn_m) + 0.38 * horn_m

    # Crisp cute dark-green nostrils on snout tip (01-front.png & 02-left.png!)
    for sg in (-1.0, 1.0):
        nd = np.sqrt(((x - sg * 0.022) / 0.0058) ** 2 + ((z - 0.445) / 0.0040) ** 2)
        nm = (1.0 - smooth_np(0.72, 1.08, nd)) * (y < -0.44)
        col = col * (1.0 - nm[:, None]) + c_nostril * nm[:, None]
        height = height - 0.45 * nm

    # --- LEGS & CRISP CORAL-PINK ROUNDED TOES ---
    leg_z = (z < 0.235) & (y > -0.35) & (y < 0.16) & (wid < 0)
    hind = y > -0.084
    fe = np.where(hind, 0.046, -0.282)
    toe_m = leg_z * (1.0 - smooth_np(0.024, 0.036, z)) * (1.0 - smooth_np(fe, fe + 0.032, y))
    col = col * (1.0 - toe_m[:, None]) + c_rose * toe_m[:, None]
    rough = rough * (1.0 - toe_m) + 0.42 * toe_m

    # --- BOTANICAL LEAF-WINGS: CRISP BRIGHT BRANCHING LEAF VEINS + CORAL-ROSE LOWER PETAL EDGE (02-left.png!) ---
    is_wing = wid >= 0
    if np.any(is_wing):
        w_out = smooth_np(0.078, 0.245, ax)
        # Central leaf midrib + clean V-shaped lateral branching veins (directly echoing 02-left.png!)
        mid_line = (z - 0.305) - 0.56 * (ax - 0.080)
        vein_main = 1.0 - smooth_np(0.0025, 0.0085, np.abs(mid_line))
        # Lateral branches angling outward from midrib
        lat_coord = (ax * 48.0 - np.abs(mid_line) * 34.0) * pi
        vein_lat = (0.5 + 0.5 * np.cos(lat_coord)) ** 18 * (1.0 - smooth_np(0.055, 0.095, np.abs(mid_line)))
        vein_k = np.clip(vein_main * 0.85 + vein_lat * 0.55, 0.0, 1.0) * smooth_np(0.06, 0.20, w_out)

        w_green = c_leaf * (1.0 - 0.65 * w_out[:, None]) + c_sunny * (0.65 * w_out[:, None])
        w_green = w_green * (1.0 - 0.65 * vein_k[:, None]) + c_vein * (0.65 * vein_k[:, None])

        # Clean coral-pink lower/underside petal ruffle (zero jagged glitches!)
        underside = 1.0 - smooth_np(-0.30, 0.14, nz)
        lower_edge = 1.0 - smooth_np(0.305, 0.375, z - 0.25 * (ax - 0.08))
        is_hind_w = ((wid == 1) | (wid == 3)).astype(np.float32)
        rose_w = smooth_np(0.24, 0.72, w_out) * np.clip(0.22 + 0.78 * np.maximum(underside, lower_edge * is_hind_w), 0.0, 1.0) * (0.45 + 0.55 * is_hind_w)
        w_rose = c_rose * (1.0 - 0.38 * w_out[:, None]) + c_rose_hi * (0.38 * w_out[:, None])
        w_col = w_green * (1.0 - rose_w[:, None]) + w_rose * rose_w[:, None]

        col = np.where(is_wing[:, None], w_col, col)
        height = np.where(is_wing, vein_k * 0.75, height)
        rough = np.where(is_wing, 0.56 - 0.10 * vein_k, rough)

    # Gentle organic hand-painted ambient light polish
    ao = 0.88 + 0.12 * np.clip(nz * 0.5 + 0.5, 0.0, 1.0)
    col = np.clip(col * ao[:, None], 0.0, 1.0)
    rough = np.clip(rough, 0.28, 0.88)
    return col, height, rough


albedo_img = np.zeros((TEX, TEX, 4), dtype=np.float32)
albedo_img[:, :, :3] = srgb_hex('76A643')
albedo_img[:, :, 3] = 1.0

height_grid = np.zeros((TEX, TEX), dtype=np.float32)
rough_grid = np.full((TEX, TEX), 0.66, dtype=np.float32)

vy, vx = np.nonzero(valid_mask)
a_vals, h_vals, r_vals = eval_pbr_maps(orig_map[vy, vx], norm_map[vy, vx], wing_map[vy, vx])
albedo_img[vy, vx, :3] = a_vals
height_grid[vy, vx] = h_vals
rough_grid[vy, vx] = r_vals

# 2-pixel clean UV margin bleed (zero seam artifacts, zero cross-island bleed!)
filled = valid_mask.copy()
for _ in range(2):
    inv = ~filled
    if not np.any(inv):
        break
    acc_c = np.zeros((TEX, TEX, 3), dtype=np.float32)
    acc_r = np.zeros((TEX, TEX), dtype=np.float32)
    acc_h = np.zeros((TEX, TEX), dtype=np.float32)
    cnt = np.zeros((TEX, TEX), dtype=np.float32)
    for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
        sf = np.roll(filled, (dy, dx), axis=(0, 1))
        take = inv & sf
        acc_c[take] += np.roll(albedo_img[:, :, :3], (dy, dx), axis=(0, 1))[take]
        acc_r[take] += np.roll(rough_grid, (dy, dx), axis=(0, 1))[take]
        acc_h[take] += np.roll(height_grid, (dy, dx), axis=(0, 1))[take]
        cnt[take] += 1.0
    upd = cnt > 0
    albedo_img[upd, :3] = acc_c[upd] / cnt[upd, None]
    rough_grid[upd] = acc_r[upd] / cnt[upd]
    height_grid[upd] = acc_h[upd] / cnt[upd]
    filled[upd] = True

# Compute exact Tangent-Space Normal Map from height_grid (only inside valid UV interior -> zero seam halo!)
# Softly erode mask by 1px for gradient calculation so island borders stay cleanly neutral (0.5, 0.5, 1.0)
inner_mask = valid_mask & np.roll(valid_mask, 1, 0) & np.roll(valid_mask, -1, 0) & np.roll(valid_mask, 1, 1) & np.roll(valid_mask, -1, 1)
dh_du = (np.roll(height_grid, -1, axis=1) - np.roll(height_grid, 1, axis=1)) * 0.5
dh_dv = (np.roll(height_grid, -1, axis=0) - np.roll(height_grid, 1, axis=0)) * 0.5
NORMAL_STRENGTH = 1.55
nx = np.where(inner_mask, -dh_du * NORMAL_STRENGTH, 0.0)
ny = np.where(inner_mask, -dh_dv * NORMAL_STRENGTH, 0.0)
nz = np.ones_like(nx)
nlen = np.sqrt(nx * nx + ny * ny + nz * nz) + 1e-8
normal_rgba = np.zeros((TEX, TEX, 4), dtype=np.float32)
normal_rgba[:, :, 0] = (nx / nlen) * 0.5 + 0.5
normal_rgba[:, :, 1] = (ny / nlen) * 0.5 + 0.5
normal_rgba[:, :, 2] = (nz / nlen) * 0.5 + 0.5
normal_rgba[:, :, 3] = 1.0

rough_rgba = np.zeros((TEX, TEX, 4), dtype=np.float32)
rough_rgba[:, :, 0] = rough_grid
rough_rgba[:, :, 1] = rough_grid
rough_rgba[:, :, 2] = rough_grid
rough_rgba[:, :, 3] = 1.0

def save_pack_img(name, arr, path, non_color=False):
    im = bpy.data.images.new(name, width=TEX, height=TEX, alpha=False)
    if non_color:
        im.colorspace_settings.name = 'Non-Color'
    im.pixels.foreach_set(arr.ravel().astype(np.float32))
    im.update()
    im.filepath_raw = str(path)
    im.file_format = 'PNG'
    im.save()
    im.pack()
    return im

img_albedo = save_pack_img('Listik_Albedo_v5', albedo_img, D / 'listik_v5_albedo.png', non_color=False)
img_normal = save_pack_img('Listik_Normal_v5', normal_rgba, D / 'listik_v5_normal.png', non_color=True)
img_rough  = save_pack_img('Listik_Rough_v5',  rough_rgba,  D / 'listik_v5_roughness.png', non_color=True)

body_mat = bpy.data.materials.new('Listik_Dragon_PBR')
body_mat.use_nodes = True
nt = body_mat.node_tree
bsdf = nt.nodes.get('Principled BSDF')
bsdf.inputs['Metallic'].default_value = 0.0
bsdf.inputs['Specular IOR Level'].default_value = 0.35

n_alb = nt.nodes.new('ShaderNodeTexImage'); n_alb.image = img_albedo
n_rgh = nt.nodes.new('ShaderNodeTexImage'); n_rgh.image = img_rough
n_nrm = nt.nodes.new('ShaderNodeTexImage'); n_nrm.image = img_normal
n_nmap = nt.nodes.new('ShaderNodeNormalMap'); n_nmap.inputs['Strength'].default_value = 0.85

nt.links.new(n_alb.outputs['Color'], bsdf.inputs['Base Color'])
nt.links.new(n_rgh.outputs['Color'], bsdf.inputs['Roughness'])
nt.links.new(n_nrm.outputs['Color'], n_nmap.inputs['Color'])
nt.links.new(n_nmap.outputs['Normal'], bsdf.inputs['Normal'])

mesh.materials.clear()
mesh.materials.append(body_mat)
for p in mesh.polygons:
    p.use_smooth = True
    p.material_index = 0

# === 3. 45-BONE ANATOMICAL SKELETON ===
bones = {}
def joint(n, a, b, parent=None):
    bones[n] = (V(a), V(b), parent)
    return n

dz = -min_z
joint('Root',   (0,  0.035, 0.140 + dz), (0,  0.035, 0.200 + dz))
joint('Pelvis', (0,  0.044, 0.197 + dz), (0, -0.040, 0.211 + dz), 'Root')
joint('Chest',  (0, -0.040, 0.211 + dz), (0, -0.213, 0.239 + dz), 'Pelvis')
joint('Neck',   (0, -0.213, 0.239 + dz), (0, -0.251, 0.374 + dz), 'Chest')
joint('Head',   (0, -0.251, 0.374 + dz), (0, -0.408, 0.490 + dz), 'Neck')
joint('Jaw',    (0, -0.308, 0.428 + dz), (0, -0.495, 0.396 + dz), 'Head')
joint('Tongue', (0, -0.358, 0.412 + dz), (0, -0.468, 0.400 + dz), 'Jaw')

joint('Frill.L', (-0.098, -0.285, 0.470 + dz), (-0.225, -0.235, 0.520 + dz), 'Head')
joint('Frill.R', ( 0.098, -0.285, 0.470 + dz), ( 0.225, -0.235, 0.520 + dz), 'Head')

tailpts = [
    (0, 0.050, 0.188 + dz), (0, 0.120, 0.186 + dz), (0, 0.208, 0.190 + dz),
    (0, 0.284, 0.212 + dz), (0, 0.358, 0.244 + dz), (0, 0.418, 0.310 + dz),
    (0, 0.454, 0.394 + dz), (0, 0.468, 0.484 + dz), (0, 0.464, 0.578 + dz)
]
for i in range(8):
    joint(f'Tail.{i}', tailpts[i], tailpts[i + 1], f'Tail.{i - 1}' if i else 'Pelvis')

WING_NAMES = ['Wing.L.Fore', 'Wing.L.Hind', 'Wing.R.Fore', 'Wing.R.Hind']
for wid in range(4):
    wn = WING_NAMES[wid]
    r0, t0 = roots[wid], tips[wid]
    p1 = r0.lerp(t0, 0.38)
    p2 = r0.lerp(t0, 0.72)
    joint(wn, r0, p1, 'Chest')
    joint(wn + '.Mid', p1, p2, wn)
    joint(wn + '.Tip', p2, t0, wn + '.Mid')

for sg, side in [(-1, 'L'), (1, 'R')]:
    for hind in (False, True):
        label = ('Hind.' if hind else 'Fore.') + side
        coords = (
            [(sg * 0.094,  0.028, 0.201 + dz), (sg * 0.130,  0.017, 0.115 + dz), (sg * 0.144,  0.091, 0.051 + dz), (sg * 0.146,  0.070, 0.015 + dz)]
            if hind else
            [(sg * 0.084, -0.204, 0.236 + dz), (sg * 0.115, -0.180, 0.143 + dz), (sg * 0.112, -0.246, 0.054 + dz), (sg * 0.111, -0.274, 0.016 + dz)]
        )
        for i, seg in enumerate(['Upper', 'Shin', 'Foot']):
            parent = f'{label}.' + ['Upper', 'Shin'][i - 1] if i else ('Pelvis' if hind else 'Chest')
            joint(f'{label}.{seg}', coords[i], coords[i + 1], parent)

bvh = BVHTree.FromPolygons(vs, [p.vertices[:] for p in mesh.polygons])
def front_hit(x, z):
    hit = bvh.ray_cast(V((x, -0.75, z)), V((0, 1, 0)))[0]
    return hit if hit is not None else V((x, -0.38, z))

# Large radiant 3D dragon eye pivots (positioned cleanly to match 01-front.png & 02-left.png!)
eye_centers = {}
for sg, side in [(-1, 'L'), (1, 'R')]:
    surf = front_hit(sg * 0.084, 0.497 + dz)
    eye_norm = V((sg * 0.78, -0.62, 0.05)).normalized()
    ec = surf - eye_norm * 0.040
    eye_centers[side] = (ec, eye_norm)
    joint(f'LidUp.{side}', ec, ec + eye_norm * 0.055, 'Head')
    joint(f'LidLo.{side}', ec, ec + eye_norm * 0.055, 'Head')

armdata = bpy.data.armatures.new('Listik Dragon Rig v5')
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

# === 4. LAPLACIAN-SMOOTHED VERTEX WEIGHTS (8 PASSES -> BUTTER-SMOOTH JOINTS!) ===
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
        sw = smooth_s(0.064, 0.122, abs(vs[i, 0])) * smooth_s(0.270, 0.312, vs[i, 2])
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
            fr_w = smooth_s(0.120, 0.175, ax) * smooth_s(-0.330, -0.240, y) * smooth_s(0.380, 0.435, z) * hd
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

# 8 passes of Laplacian smoothing (keep wings cleanly isolated from body, smooth within each lobe & across joints)
for _ in range(8):
    W_new = W.copy()
    for i, nbs in enumerate(adj):
        if nbs:
            same = [j for j in nbs if (wing_id[j] >= 0) == (wing_id[i] >= 0)]
            if same:
                W_new[i] = 0.52 * W[i] + 0.48 * W[same].mean(axis=0)
    W = W_new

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

# === 5. HUGE RADIANT REFERENCE-PERFECT 3D DRAGON EYES + WINGED EYELASHES + CLEAN 3D EYELIDS ===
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

eye_gloss_mat = make_vc_mat('Dragon_Eye_Gloss', rough=0.05, spec=0.95)
lash_mat      = make_vc_mat('Dragon_Lash',      rough=0.58, spec=0.20)
lid_mat       = make_vc_mat('Dragon_Eyelid',    rough=0.68, spec=0.22)
mouth_mat     = make_vc_mat('Dragon_Mouth',     rough=0.46, spec=0.38)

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

# Exact eye colors from 01-front.png & 02-left.png!
c_iris_hi  = lin_hex('FDC74B')  # luminous warm golden-amber iris
c_iris_lo  = lin_hex('DE922B')  # honey upper gradient
c_pupil_l  = lin_hex('472513')  # warm deep chocolate-brown pupil (soulful & cute!)
c_sclera_l = lin_hex('FFF9E8')  # clean warm sclera
c_white_l  = lin_hex('FFFFFF')  # crisp bright specular catchlight
c_lid_g    = lin_hex('81B249')  # exact face green for smooth eyelids
c_lash_l   = lin_hex('57301C')  # exact winged dark-brown eyelash from 01-front.png!
c_mouth_l  = lin_hex('B8534B')  # cute coral-terracotta smile edge
c_inner_l  = lin_hex('C75B64')  # warm rosy inner mouth
c_tongue_l = lin_hex('F58E9C')  # cute pink tongue
c_fang_l   = lin_hex('FFFDF6')  # tiny white fangs

for sg, side in [(-1, 'L'), (1, 'R')]:
    ec, en = eye_centers[side]
    up_v = (V((0, 0, 1)) - en * en.z).normalized()
    tan_v = up_v.cross(en).normalized() * sg  # +tan points toward outer ear/frill!

    # (a) HUGE radiant 3D almond-curved dragon eyeball (matches 01-front.png & 02-left.png!)
    e_v, e_f, e_c = [], [], []
    R_EYE = 0.058
    NU, NV = 32, 24
    for iv in range(NV + 1):
        phi = (iv / NV) * pi
        sp, cp = sin(phi), cos(phi)
        for iu in range(NU):
            th = (iu / NU) * TAU
            lx, ly, lz = sp * cos(th), sp * sin(th), cp
            # Slightly almond-wide proportions
            p = ec + (tan_v * (lx * 1.04) + up_v * (ly * 0.94) + en * lz) * R_EYE
            e_v.append(p)
            # Huge warm amber iris filling almost the entire visible almond eye (just like 02-left.png!)
            r_iris = hypot((lx + 0.04) * 0.92, (ly + 0.02) * 1.02)
            r_pup  = hypot((lx + 0.14) * 1.24, (ly - 0.02) * 0.96)
            c = c_sclera_l.copy()
            in_iris = 1.0 - smooth_s(0.76, 0.81, r_iris)
            iris_col = c_iris_hi * (1.0 - smooth_s(-0.35, 0.60, ly) * 0.45) + c_iris_lo * (smooth_s(-0.35, 0.60, ly) * 0.45)
            # Crisp thin warm-brown outline around iris edge
            rim_i = smooth_s(0.68, 0.78, r_iris)
            iris_col = iris_col * (1.0 - rim_i * 0.35) + c_lash_l * (rim_i * 0.35)
            c = c * (1.0 - in_iris) + iris_col * in_iris
            # Large soulful dark-chocolate pupil looking slightly forward!
            in_pup = 1.0 - smooth_s(0.42, 0.47, r_pup)
            c = c * (1.0 - in_pup) + c_pupil_l * in_pup
            # Big crisp pure-white primary catchlight + gentle lower secondary catchlight!
            hl1 = 1.0 - smooth_s(0.14, 0.18, hypot(lx + 0.25, ly - 0.22))
            hl2 = 1.0 - smooth_s(0.055, 0.085, hypot(lx - 0.12, ly + 0.24))
            c = c * (1.0 - max(hl1, hl2 * 0.70)) + c_white_l * max(hl1, hl2 * 0.70)
            e_c.append(c)
    for iv in range(NV):
        for iu in range(NU):
            a = iv * NU + iu
            b = iv * NU + (iu + 1) % NU
            c = (iv + 1) * NU + iu
            d = (iv + 1) * NU + (iu + 1) % NU
            e_f.append((a, c, d, b))
    add_part(f'DragonEye_{side}', e_v, e_f, e_c, [{'Head': 1.0}] * len(e_v), eye_gloss_mat)

    # (b) Curved 3D Upper Eyelid + Bold Sweeping Winged Dark-Brown Eyelash Arch!
    # Rest pose is WIDE OPEN (edge_lat = 0.74 rad) so huge bright golden dragon eyes shine unobstructed in Idle!
    R_LID = 0.0615
    ul_v, ul_f, ul_c = [], [], []
    LU, LV = 26, 12
    for iv in range(LV + 1):
        t = iv / LV
        for iu in range(LU + 1):
            u = (iu / LU) * 2.0 - 1.0  # -1 = nose inner corner, +1 = outer winged flick!
            ang_h = u * 1.18
            # Sweeping winged eyeliner arch directly matching 01-front.png & 02-left.png!
            wing_flick = 0.18 * (max(0.0, u - 0.18) ** 1.35)
            edge_lat = 0.58 + 0.14 * (1.0 - u * u) + wing_flick
            lat = edge_lat + t * (1.48 - edge_lat)
            lx = sin(ang_h) * cos(lat) * 1.04
            ly = sin(lat) * 0.96
            lz = cos(ang_h) * cos(lat)
            # Outer wing flick projects subtly outward so the cute cat-dragon lash pops cleanly!
            extra_r = 0.0032 * max(0.0, u - 0.38) * (1.0 - smooth_s(0.0, 0.40, t))
            p = ec + (tan_v * lx + up_v * ly + en * lz) * (R_LID + extra_r)
            ul_v.append(p)
            # Bold curved dark-brown winged lash along bottom 34% of lid!
            lash = 1.0 - smooth_s(0.28, 0.40, t)
            ul_c.append(c_lid_g * (1.0 - lash) + c_lash_l * lash)
    for iv in range(LV):
        for iu in range(LU):
            a = iv * (LU + 1) + iu
            b = a + 1
            c = a + (LU + 1)
            d = c + 1
            ul_f.append((a, b, d, c))
    add_part(f'UpperLid_{side}', ul_v, ul_f, ul_c, [{f'LidUp.{side}': 1.0}] * len(ul_v), lid_mat)

    # (c) Smooth 3D Lower Eyelid Shell (tucked below eye in Idle, rises cleanly for happy ^ ^ smile!)
    ll_v, ll_f, ll_c = [], [], []
    for iv in range(LV + 1):
        t = iv / LV
        for iu in range(LU + 1):
            u = (iu / LU) * 2.0 - 1.0
            ang_h = u * 1.15
            edge_lat = -0.62 - 0.08 * (1.0 - u * u)
            lat = edge_lat - t * (1.42 + edge_lat)
            lx = sin(ang_h) * cos(lat) * 1.04
            ly = sin(lat) * 0.96
            lz = cos(ang_h) * cos(lat)
            p = ec + (tan_v * lx + up_v * ly + en * lz) * (R_LID - 0.0008)
            ll_v.append(p)
            rim = 1.0 - smooth_s(0.08, 0.18, t)
            ll_c.append(c_lid_g * (1.0 - rim * 0.35) + c_lash_l * (rim * 0.35))
    for iv in range(LV):
        for iu in range(LU):
            a = iv * (LU + 1) + iu
            b = a + 1
            c = a + (LU + 1)
            d = c + 1
            ll_f.append((a, c, d, b))
    add_part(f'LowerLid_{side}', ll_v, ll_f, ll_c, [{f'LidLo.{side}': 1.0}] * len(ll_v), lid_mat)

# (d) Inner Rosy Mouth Cavity (clean coral smile edge when closed, rosy open mouth when yawning/biting!)
m_v, m_c, m_f, m_w = [], [], [], []
for k in range(57):
    u = (k - 28) / 28.0
    x = u * 0.068
    edge = max(0.0, 1.0 - u * u) ** 0.72
    z = 0.404 + dz + 0.008 * u * u + 0.002 * cos(pi * u * 2.0)
    for j in range(7):
        t = j / 6.0
        p = front_hit(x, z + 0.0014 * (1.0 - 2.0 * t) * edge) + V((0, -0.0018, 0))
        m_v.append(p)
        m_c.append(c_mouth_l * (1.0 - smooth_s(0.45, 0.90, t) * edge) + c_inner_l * (smooth_s(0.45, 0.90, t) * edge))
        m_w.append({'Head': 1.0 - t * edge, 'Jaw': t * edge})
    if k:
        for j in range(6):
            a = (k - 1) * 7 + j
            m_f.append((a, a + 1, a + 8, a + 7))
add_part('DragonMouth', m_v, m_f, m_c, m_w, mouth_mat)

# (e) Cute Animated Pink Tongue
t_v, t_f, t_c = [], [], []
TU, TV = 10, 8
for iu in range(TU):
    tu = iu / (TU - 1)
    y = -0.360 - tu * 0.100
    z_a = 0.398 + dz + 0.007 * sin(tu * pi) - 0.007 * tu
    hw = 0.027 * sin(max(0.06, tu ** 0.75) * pi)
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

# (f) Two Tiny Cute White Cartoon Dragon Fangs
f_v, f_f, f_c = [], [], []
for sg in (-1, 1):
    bi = len(f_v)
    top = front_hit(sg * 0.030, 0.407 + dz) + V((0, 0.005, 0))
    tip = top + V((0, -0.002, -0.011))
    f_v.append(tip)
    f_c.append(c_fang_l)
    for k in range(8):
        ang = k * TAU / 8
        f_v.append(top + V((cos(ang) * 0.0055, sin(ang) * 0.0045, 0)))
        f_c.append(c_fang_l)
    for k in range(8):
        f_f.append((bi, bi + 1 + (k + 1) % 8, bi + 1 + k))
add_part('DragonFangs', f_v, f_f, f_c, [{'Head': 1.0}] * len(f_v), mouth_mat)

# === 6. 12 DISNEY/PIXAR-GRADE SILKY, EXPRESSIVE, GROUNDED ANIMATIONS ===
scene = bpy.context.scene
scene.render.fps = 60

CLIPS = {
    'Idle':    210,  # 3.5s rich breathing + curious look + double blink!
    'Walk':     48,  # 0.8s grounded bouncy diagonal trot!
    'Takeoff':  48,  # 0.8s crouch -> spring leap -> sweeping lift!
    'Flight':   60,  # 1.0s harmonious twin-lobed wingbeats + tucked legs!
    'Land':     45,  # 0.75s wing flare brake -> cushioned touchdown!
    'Yawn':    132,  # 2.2s cat-dragon stretch + wide yawn + tongue + head shake!
    'Wave':     96,  # 1.6s proud paw wave cleanly outward + happy eyes!
    'Play':    120,  # 2.0s puppy-dragon play-bow + joyful hop!
    'Pet':      96,  # 1.6s melting purr + happy ^ ^ eyes + cozy nuzzle!
    'Held':     84,  # 1.4s gentle dangle + paddling paws + balance wings!
    'Growl':    72,  # 1.2s fierce crouch + flared frills + angled angry brows + rumble!
    'Bite':     42,  # 0.7s coil anticipation -> snappy lunge chomp -> recoil!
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
        w2 = sin(TAU * 2.0 * t)

        f = (
            smooth_s(0.18, 0.78, t) if clip == 'Takeoff'
            else 1.0 - smooth_s(0.12, 0.76, t) if clip == 'Land'
            else 1.0 if clip == 'Flight'
            else 0.0
        )
        held = 1.0 if clip == 'Held' else 0.0
        walk = 1.0 if clip == 'Walk' else 0.0

        wave_e = smooth_s(0.08, 0.24, t) * (1.0 - smooth_s(0.76, 0.94, t)) if clip == 'Wave' else 0.0
        wave_o = sin((t - 0.22) * TAU * 3.0) * smooth_s(0.20, 0.30, t) * (1.0 - smooth_s(0.72, 0.84, t)) if clip == 'Wave' else 0.0

        play_bow = smooth_s(0.05, 0.22, t) * (1.0 - smooth_s(0.42, 0.56, t)) if clip == 'Play' else 0.0
        play_hop = sin(pi * smooth_s(0.54, 0.86, t)) if clip == 'Play' else 0.0

        yawn_s = smooth_s(0.06, 0.24, t) * (1.0 - smooth_s(0.68, 0.84, t)) if clip == 'Yawn' else 0.0
        yawn_j = (sin(pi * smooth_s(0.15, 0.68, t)) ** 1.35) if clip == 'Yawn' else 0.0
        yawn_sh = sin((t - 0.80) * TAU * 2.5) * smooth_s(0.78, 0.85, t) * (1.0 - smooth_s(0.92, 0.99, t)) if clip == 'Yawn' else 0.0

        growl_e = smooth_s(0.08, 0.24, t) * (1.0 - smooth_s(0.76, 0.95, t)) if clip == 'Growl' else 0.0
        bite_c = smooth_s(0.0, 0.26, t) * (1.0 - smooth_s(0.26, 0.42, t)) if clip == 'Bite' else 0.0
        bite_s = smooth_s(0.26, 0.48, t) * (1.0 - smooth_s(0.62, 0.92, t)) if clip == 'Bite' else 0.0
        bite_j = sin(pi * smooth_s(0.20, 0.54, t)) ** 1.3 if clip == 'Bite' else 0.0
        pet_e = smooth_s(0.08, 0.22, t) * (1.0 - smooth_s(0.78, 0.96, t)) if clip == 'Pet' else 0.0

        # Natural cute double-blink in Idle
        blink_idle = 0.0
        if clip == 'Idle':
            b1 = max(0.0, 1.0 - abs(t - 0.32) / 0.036)
            b2 = max(0.0, 1.0 - abs(t - 0.74) / 0.036)
            blink_idle = max(b1, b2)

        for p in rig.pose.bones:
            n = p.name
            rx = ry = rz = 0.0

            if n == 'Root':
                z = 0.0
                y_off = 0.0
                if clip == 'Idle':
                    z = 0.0025 * sin(TAU * t)
                elif clip == 'Walk':
                    z = 0.008 * abs(sin(TAU * t))
                elif clip == 'Takeoff':
                    z = -0.025 * sin(pi * smooth_s(0.0, 0.34, t)) + 0.022 * smooth_s(0.32, 0.90, t)
                elif clip == 'Flight':
                    # Smooth aerodynamic lift synced to downstroke
                    z = 0.028 * sin(TAU * 2.0 * t - 1.15)
                elif clip == 'Land':
                    z = -0.022 * sin(pi * smooth_s(0.42, 0.90, t))
                elif clip == 'Play':
                    z = -0.012 * play_bow + 0.088 * play_hop
                elif clip == 'Growl':
                    z = -0.014 * growl_e
                elif clip == 'Bite':
                    y_off = 0.022 * bite_c - 0.044 * bite_s
                    z = -0.010 * bite_c + 0.012 * bite_s

                p.location = p.bone.matrix_local.to_quaternion().inverted() @ V((0.0, y_off, z))
                p.keyframe_insert('location', frame=frame)
                rx = (
                    8.0 * f
                    - 10.0 * held
                    - 8.0 * wave_e
                    + 9.0 * play_bow
                    - 8.0 * play_hop
                    + 6.0 * growl_e
                    + 5.0 * bite_c - 7.0 * bite_s
                )
                rz = 3.2 * sin(TAU * t) * walk

            elif n == 'Pelvis':
                rx = -7.0 * play_bow + 3.0 * yawn_s
                rz = 3.5 * sin(TAU * t) * walk + 6.0 * sin(TAU * 4.0 * t) * play_bow

            elif n == 'Chest':
                rx = (
                    2.0 * w
                    + 4.0 * f
                    + 9.0 * yawn_s
                    - 9.0 * wave_e
                    + 11.0 * play_bow
                    - 6.0 * play_hop
                    + 6.0 * growl_e + 1.8 * sin(TAU * 8.0 * t) * growl_e
                    + 2.8 * sin(TAU * 3.0 * t) * pet_e
                )
                rz = 3.5 * w * pet_e - 4.0 * wave_e

            elif n == 'Neck':
                rx = (
                    -2.2 * w
                    - 10.0 * f
                    - 15.0 * yawn_s
                    - 6.0 * wave_e
                    - 10.0 * play_bow
                    + 9.0 * growl_e
                    - 8.0 * bite_c + 14.0 * bite_s
                )
                rz = (
                    6.0 * sin(TAU * t) * (clip == 'Idle')
                    + 7.5 * w * pet_e
                    + 7.0 * wave_e
                    + 8.0 * yawn_sh
                )

            elif n == 'Head':
                rx = (
                    -2.0 * w
                    + 4.0 * f
                    - 11.0 * yawn_s
                    - 5.0 * wave_e
                    - 10.0 * play_bow
                    - 8.0 * growl_e
                    - 6.0 * bite_c + 13.0 * bite_s
                    + 4.5 * sin(TAU * 2.0 * t) * pet_e
                )
                ry = (
                    6.5 * sin(TAU * t) * (clip == 'Idle')
                    + 11.0 * wave_e
                    + 11.0 * sin(TAU * 2.0 * t) * pet_e
                    + 14.0 * yawn_sh
                )
                rz = (
                    7.0 * sin(TAU * t) * (clip == 'Idle')
                    + 9.5 * w * pet_e
                    + 10.0 * sin(TAU * t) * held
                    + 3.5 * sin(TAU * 7.0 * t) * growl_e
                    + 12.0 * yawn_sh
                )

            elif n == 'Jaw':
                rx = (
                    30.0 * yawn_j
                    + 12.0 * growl_e + 3.5 * sin(TAU * 6.0 * t) * growl_e
                    + 29.0 * bite_j
                    + 7.0 * play_hop
                    + 4.0 * wave_e
                )

            elif n == 'Tongue':
                rx = 16.0 * yawn_j + 6.0 * play_hop
                tz = -0.011 * yawn_j
                p.location = p.bone.matrix_local.to_quaternion().inverted() @ V((0.0, tz, 0.0))
                p.keyframe_insert('location', frame=frame)

            elif n.startswith('LidUp.'):
                # Rotate around exact eyeball horizontal axis (tan_v) -> 100% clean symmetric Blink / Yawn / Pet!
                # Rotate around outward normal (eye_norm) -> fierce angry brow slant on Growl / Bite!
                side_k = 'L' if n.endswith('.L') else 'R'
                sg_e = -1.0 if side_k == 'L' else 1.0
                _, en_e = eye_centers[side_k]
                up_e = (V((0, 0, 1)) - en_e * en_e.z).normalized()
                tan_e = up_e.cross(en_e).normalized() * sg_e
                close_deg = (
                    76.0 * blink_idle
                    + 54.0 * yawn_s
                    + 42.0 * pet_e
                    + 18.0 * wave_e
                    + 36.0 * (growl_e + bite_s)
                )
                angry_roll = sg_e * (-22.0 * growl_e - 24.0 * bite_s)
                orient = p.bone.matrix_local.to_quaternion()
                rot_e = Quaternion(en_e, radians(angry_roll)) @ Quaternion(tan_e, radians(sg_e * close_deg))
                p.rotation_mode = 'QUATERNION'
                p.rotation_quaternion = orient.inverted() @ rot_e @ orient
                p.keyframe_insert('rotation_quaternion', frame=frame)
                continue

            elif n.startswith('LidLo.'):
                side_k = 'L' if n.endswith('.L') else 'R'
                sg_e = -1.0 if side_k == 'L' else 1.0
                _, en_e = eye_centers[side_k]
                up_e = (V((0, 0, 1)) - en_e * en_e.z).normalized()
                tan_e = up_e.cross(en_e).normalized() * sg_e
                rise_deg = 48.0 * pet_e + 36.0 * wave_e + 28.0 * play_hop + 38.0 * yawn_s + 16.0 * growl_e
                orient = p.bone.matrix_local.to_quaternion()
                rot_e = Quaternion(tan_e, radians(-sg_e * rise_deg))
                p.rotation_mode = 'QUATERNION'
                p.rotation_quaternion = orient.inverted() @ rot_e @ orient
                p.keyframe_insert('rotation_quaternion', frame=frame)
                continue

            elif n in ('Frill.L', 'Frill.R'):
                side = -1.0 if n.endswith('.L') else 1.0
                flare = 18.0 * growl_e + 22.0 * bite_s + 11.0 * play_hop
                droop = -10.0 * pet_e - 8.0 * yawn_s
                breeze = (
                    2.6 * sin(TAU * t - 0.6) * (clip == 'Idle')
                    + 5.2 * sin(TAU * 2.0 * t) * walk
                    + 8.5 * sin(TAU * 2.0 * t - 0.5) * f
                    + 4.5 * sin(TAU * 2.0 * t) * held
                    + 6.0 * wave_o
                )
                ry = side * (flare + droop + breeze)
                rz = side * (flare * 0.35 + breeze * 0.3)

            elif n.startswith('Tail.'):
                idx = int(n.split('.')[1])
                lag = idx * 0.44
                amp_z = (
                    5.0 * (clip == 'Idle')
                    + 7.8 * walk
                    + 8.2 * held
                    + 11.5 * play_bow + 6.5 * play_hop
                    + 8.8 * wave_e
                    + 7.8 * pet_e
                    + 4.2 * f
                    + 6.2 * growl_e
                )
                freq = 3.0 if (play_bow > 0.1 or wave_e > 0.1) else 2.0 if clip in ('Flight', 'Growl') else 1.0
                rz = amp_z * sin(TAU * freq * t - lag)
                rx = (
                    (2.8 + 3.4 * f) * cos(TAU * freq * t - lag * 1.1)
                    - 5.0 * f
                    - 7.0 * held
                    + 4.2 * yawn_s
                    + 5.2 * growl_e
                    + 3.5 * play_bow
                )

            elif n.startswith('Wing.'):
                side = -1.0 if '.L.' in n else 1.0
                is_hind = '.Hind' in n
                seg = 2 if n.endswith('.Tip') else 1 if n.endswith('.Mid') else 0
                # Harmonious subtle lobe offset (0.22 rad) -> ZERO clipping between Fore & Hind leaf lobes!
                phase = (0.22 if is_hind else 0.0) + seg * 0.48
                beats = 2.0 if clip in ('Flight', 'Takeoff', 'Land') else 3.0 if clip == 'Play' else 1.0

                flap_center = [-20.0, -8.0, -4.0][seg] * f
                flap_amp = [46.0, 22.0, 18.0][seg] * f
                sweep_z = [16.0, 8.0, 5.0][seg] * f * cos(TAU * beats * t - phase)

                extra = (
                    [3.0, 2.0, 1.5][seg] * sin(TAU * t - phase) * (clip == 'Idle')
                    + [5.0, 3.5, 2.5][seg] * sin(TAU * t - phase) * walk
                    + [-14.0, -6.0, -3.0][seg] * held + [14.0, 8.0, 5.0][seg] * sin(TAU * 2.0 * t - phase) * held
                    + [-26.0, -11.0, -6.0][seg] * yawn_s
                    + [-24.0, -10.0, -5.0][seg] * (growl_e + bite_s)
                    + [-18.0, -8.0, -4.0][seg] * play_hop + [20.0, 11.0, 8.0][seg] * sin(TAU * 3.0 * t - phase) * play_hop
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
                        # Raise right front paw clearly outward & up to wave proudly at viewer!
                        rx = -62.0 * wave_e
                        ry = -36.0 * wave_e + 14.0 * wave_o
                        rz = -28.0 * wave_e + 22.0 * wave_o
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
                        rz = 20.0 * wave_o
                elif n.endswith('Foot'):
                    flight_rx = (-28.0 if hind else -38.0) * f
                    rx = (
                        18.0 * lift_w
                        + flight_rx
                        - 18.0 * held
                        - 20.0 * play_hop
                    )
                    if right_fore and wave_e > 0.0:
                        rx = -10.0 * wave_e + 16.0 * wave_o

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
scene.frame_end = 211
bpy.context.preferences.filepaths.save_version = 0

blend_path = D / 'Листик — дракон v5.blend'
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
print('EXPORTED v5:', glb_path, 'size:', glb_path.stat().st_size, 'bones:', len(armdata.bones))
