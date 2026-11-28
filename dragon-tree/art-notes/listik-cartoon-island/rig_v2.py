"""Build the upgraded cartoon-shaded, 41-bone, 12-animation Listik for the floating island."""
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
TAU = 2 * pi


def smooth(a, b, x):
    if a == b:
        return 1.0 if x >= b else 0.0
    k = min(1.0, max(0.0, (x - a) / (b - a)))
    return k * k * (3.0 - 2.0 * k)


def blend(a, b, t):
    return (1.0 - t) * a + t * b


def rgb(h):
    u = np.array([int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4)], dtype=float)
    return np.where(u <= 0.04045, u / 12.92, ((u + 0.055) / 1.055) ** 2.4)


# Vibrant cartoon palette matched directly to listik-turnaround.png
c_bright  = rgb('88BE4E')  # fresh sunny cartoon leaf green
c_leaf    = rgb('6CA542')  # rich mid leaf green
c_dark    = rgb('3E6E3B')  # deep forest scalloped saddle & cheek tips
c_shadow  = rgb('315A32')  # deepest cheek-frill crease green
c_cream   = rgb('F6E6B7')  # warm cream chest, belly, chin & under-tail
c_band    = rgb('DFC588')  # gentle warm ventral stripe tint
c_rose    = rgb('F28C84')  # coral-pink horns, paws, dorsal buds, wing underside
c_rose_hi = rgb('F9B0A6')  # soft highlight pink for flower bud tip
c_gold    = rgb('F7BC43')  # bright warm amber iris
c_amber   = rgb('CE7E22')  # deep honey iris upper gradient
c_ink     = rgb('382014')  # warm dark-chocolate eyelash & pupil
c_mouth   = rgb('5D2E25')  # closed smile line
c_inner   = rgb('C86068')  # rosy inner mouth
c_tongue  = rgb('F48E9B')  # cute pink tongue
c_fang    = rgb('FFFDF5')  # tiny cartoon fangs
c_sclera  = rgb('FFF9E6')  # warm eye sclera
c_white   = rgb('FFFFFF')  # crisp eye catchlight
c_nostril = rgb('2D5029')  # cute dark-green nostrils

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.fbx(filepath=str(FBX))
obj = next(o for o in bpy.context.scene.objects if o.type == 'MESH')
mesh = obj.data
mesh.transform(obj.matrix_world)
obj.matrix_world = Matrix.Identity(4)
obj.name = 'Listik · Cartoon Mesh'

vs = np.array([v.co[:] for v in mesh.vertices], dtype=float)
adj = [[] for _ in vs]
for edge in mesh.edges:
    a, b = edge.vertices
    adj[a].append(b)
    adj[b].append(a)

# Gently relax Tripo's slight raised shelf on the rump without disturbing tail/dorsal buds
rmask = np.array([
    smooth(0.026, 0.085, y) * (1.0 - smooth(0.205, 0.290, y))
    * smooth(0.157, 0.201, z) * (1.0 - smooth(0.260, 0.306, z))
    for x, y, z in vs
])
for _ in range(24):
    mean = np.array([vs[nb].mean(0) for nb in adj])
    vs += 0.43 * rmask[:, None] * (mean - vs)
vs[:, 2] -= 0.012 * rmask
for v, co in zip(mesh.vertices, vs):
    v.co = co
mesh.update()

# Geodesic separation of the 4 wings (2 per side)
wing_id = np.full(len(vs), -1)
roots, tips = {}, {}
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
        roots[wid] = V((sg * 0.072, -0.112 + 0.038 * blade, 0.290))
        tips[wid] = V(vs[sorted(group, key=lambda idx: sg * vs[idx, 0] + vs[idx, 2] * 0.4)[-1]])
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

# === 41-BONE FLUID CARTOON SKELETON ===
bones = {}
def joint(n, a, b, parent=None):
    bones[n] = (V(a), V(b), parent)
    return n

joint('Root',   (0,  0.035, 0.140), (0,  0.035, 0.200))
joint('Pelvis', (0,  0.044, 0.197), (0, -0.040, 0.211), 'Root')
joint('Chest',  (0, -0.040, 0.211), (0, -0.213, 0.239), 'Pelvis')
joint('Neck',   (0, -0.213, 0.239), (0, -0.251, 0.374), 'Chest')
joint('Head',   (0, -0.251, 0.374), (0, -0.399, 0.490), 'Neck')
joint('Jaw',    (0, -0.305, 0.431), (0, -0.482, 0.397), 'Head')
joint('Tongue', (0, -0.355, 0.415), (0, -0.460, 0.402), 'Jaw')

# Dynamic cheek leaf-frills (flutter in wind, flare when growling, droop softly when petted!)
joint('Frill.L', (-0.095, -0.285, 0.470), (-0.220, -0.235, 0.520), 'Head')
joint('Frill.R', ( 0.095, -0.285, 0.470), ( 0.220, -0.235, 0.520), 'Head')

# 8-bone fluid tail
tailpts = [
    (0, 0.050, 0.188), (0, 0.115, 0.186), (0, 0.200, 0.188),
    (0, 0.272, 0.208), (0, 0.339, 0.237), (0, 0.392, 0.299),
    (0, 0.422, 0.381), (0, 0.431, 0.468), (0, 0.421, 0.561)
]
for i in range(8):
    joint(f'Tail.{i}', tailpts[i], tailpts[i + 1], f'Tail.{i - 1}' if i else 'Pelvis')

# 3-segment silky ribbon wings (4 wings × 3 bones = 12 wing bones)
WING_NAMES = ['Wing.L.Fore', 'Wing.L.Hind', 'Wing.R.Fore', 'Wing.R.Hind']
for wid, root in roots.items():
    wn = WING_NAMES[wid]
    p1 = root.lerp(tips[wid], 0.38)
    p2 = root.lerp(tips[wid], 0.72)
    joint(wn, root, p1, 'Chest')
    joint(wn + '.Mid', p1, p2, wn)
    joint(wn + '.Tip', p2, tips[wid], wn + '.Mid')

# 4 full 3-bone legs (12 bones)
for sg, side in [(-1, 'L'), (1, 'R')]:
    for hind in (False, True):
        label = ('Hind.' if hind else 'Fore.') + side
        coords = (
            [(sg * 0.094,  0.028, 0.201), (sg * 0.132,  0.017, 0.115), (sg * 0.146,  0.091, 0.051), (sg * 0.149,  0.070, 0.015)]
            if hind else
            [(sg * 0.083, -0.204, 0.236), (sg * 0.116, -0.180, 0.143), (sg * 0.112, -0.246, 0.054), (sg * 0.111, -0.274, 0.016)]
        )
        for i, seg in enumerate(['Upper', 'Shin', 'Foot']):
            parent = f'{label}.' + ['Upper', 'Shin'][i - 1] if i else ('Pelvis' if hind else 'Chest')
            joint(f'{label}.{seg}', coords[i], coords[i + 1], parent)

armdata = bpy.data.armatures.new('Listik Cartoon Rig')
rig = bpy.data.objects.new('Listik · Rig', armdata)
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


def linear_pair(a, b, t):
    return {a: 1.0 - t, b: t}


def paint_material(name):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    tree = m.node_tree
    bs = tree.nodes.get('Principled BSDF')
    bs.inputs['Roughness'].default_value = 0.85
    bs.inputs['Specular IOR Level'].default_value = 0.12
    c = tree.nodes.new('ShaderNodeVertexColor')
    c.layer_name = 'Pigment'
    tree.links.new(c.outputs[0], bs.inputs['Base Color'])
    return m


paint = paint_material('Listik Cartoon Pigment')
mesh.materials.clear()
mesh.materials.append(paint)
groups = {n: obj.vertex_groups.new(name=n) for n in bones}


def bind(o):
    o.parent = rig
    m = o.modifiers.new('Skin', 'ARMATURE')
    m.object = rig


bind(obj)


def color_weights(i):
    x, y, z = vs[i]
    ax = abs(x)
    sg = 1 if x > 0 else -1
    base = linear_pair('Pelvis', 'Chest', 1.0 - smooth(-0.14, 0.065, y))
    tone = blend(c_bright, c_leaf, 0.15 + 0.30 * smooth(0.16, 0.42, z))

    def colored_belly(u, h):
        band = (0.5 + 0.5 * cos(u * TAU)) ** 10
        return blend(c_cream, c_band, band * 0.42 * h)

    # 1. WINGS (3-segment silky ribbon weighting + crisp cartoon leaf-vein & rose petal underside!)
    if wing_id[i] >= 0:
        idx = wing_id[i]
        start = roots[idx]
        vec = tips[idx] - start
        t = max(0.0, min(1.0, (V(vs[i]) - start).dot(vec) / vec.length_squared))
        wn = WING_NAMES[idx]
        sw = smooth(0.064, 0.118, ax) * smooth(0.274, 0.308, z)
        w_mid = smooth(0.26, 0.55, t)
        w_tip = smooth(0.58, 0.86, t)
        base = {
            'Chest': 1.0 - sw,
            wn: sw * (1.0 - w_mid),
            wn + '.Mid': sw * w_mid * (1.0 - w_tip),
            wn + '.Tip': sw * w_mid * w_tip
        }
        # Crisp bright-green upper leaf blade with subtle midrib line, coral-pink underside petal!
        vein = exp_vein = (1.0 - smooth(0.0, 0.014, abs(y - (-0.095 + 0.038 * (idx % 2) + 0.07 * t)))) * 0.25
        wing = blend(c_leaf, c_bright, 0.45 + 0.40 * t + vein)
        underside = 1.0 - smooth(-0.34, 0.16, mesh.vertices[i].normal.z)
        rose_edge = smooth(0.26, 0.78, t) * (0.22 + 0.78 * underside) * (1.0 if idx % 2 else 0.72)
        return blend(wing, c_rose, rose_edge), base

    # 2. TAIL + BLOOMING ROSE BUD TIP + SCALLOPED DORSAL SADDLE
    if y > 0.07 and z > 0.101:
        pt = V(vs[i])
        best = (9.0, 0, 0.0)
        for j in range(8):
            a = V(tailpts[j])
            v = V(tailpts[j + 1]) - a
            tt = max(0.0, min(1.0, (pt - a).dot(v) / v.length_squared))
            err = (pt - a - tt * v).length
            if err < best[0]:
                best = (err, j, tt)
        _, j, tt = best
        k = smooth(0.066, 0.153, y) * (1.0 - smooth(0.066, 0.122, ax) * (1.0 - smooth(0.10, 0.20, z)))
        if k > 0.001:
            first = f'Tail.{j}'
            second = f'Tail.{min(7, j + 1)}'
            base = {'Pelvis': 1.0 - k, first: k * (1.0 - tt)}
            base[second] = base.get(second, 0.0) + k * tt
        center = blend(tailpts[j][2], tailpts[j + 1][2], tt)
        # Cream under-tail, crisp dark-green dorsal stripe along top of tail
        tone = blend(c_bright, c_cream, (1.0 - smooth(-0.062, -0.032, z - center)) * 0.98)
        scallop = 0.012 * sin(y * 36.0)
        tone = blend(tone, c_dark, smooth(0.008 + scallop, 0.030 + scallop, z - center) * 0.92)
        if y > 0.335 and z > 0.405:
            # Blooming rosebud wrapped by crisp dark-green calyx leaves at its base!
            bud_t = smooth(0.432, 0.505, z)
            calyx = smooth(0.405, 0.440, z) * (1.0 - bud_t)
            tone = blend(tone, c_dark, calyx * 0.85)
            tone = blend(tone, blend(c_rose, c_rose_hi, smooth(0.48, 0.56, z)), bud_t)
        else:
            for cy, cz, wy in [(0.162, 0.267, 0.044), (0.346, 0.325, 0.035)]:
                if abs(y - cy) < wy:
                    tone = blend(tone, c_rose, smooth(cz - 0.008, cz + 0.014, z) * smooth(wy, 0.0, abs(y - cy)))

    # 3. NECK, HEAD, JAW & DYNAMIC CHEEK LEAF-FRILLS
    if y < -0.118 and z > 0.225:
        neck = smooth(0.218, 0.300, z)
        hd = smooth(0.330, 0.400, z)
        base = {'Chest': 1.0 - neck, 'Neck': neck * (1.0 - hd), 'Head': neck * hd}
        throat = 1.0 - smooth(0.050, 0.095, ax)
        if z < 0.385:
            tone = blend(c_bright, colored_belly((z - 0.16) * 22.0, 0.75), throat * (1.0 - smooth(-0.324, -0.225, y)))
        else:
            # Cream lower jaw & chin matching turnaround
            chin = (1.0 - smooth(0.395, 0.428, z)) * (1.0 - smooth(-0.340, -0.268, y))
            tone = blend(c_bright, c_cream, chin)
            # Layered dark-green cheek leaf-frills!
            mane = smooth(-0.365, -0.275, y) * smooth(0.088, 0.145, ax)
            frill_col = blend(c_shadow, c_dark, 0.55 + 0.35 * smooth(0.43, 0.65, z))
            tone = blend(tone, frill_col, mane * 0.96)
            # Soft Frill.L / Frill.R bone weight ONLY on the outer leaf-plumes (never pulling eyes/snout!)
            frill_w = smooth(0.112, 0.168, ax) * smooth(-0.335, -0.245, y) * smooth(0.375, 0.425, z) * hd
            if frill_w > 0.005:
                fname = 'Frill.R' if sg == 1 else 'Frill.L'
                base['Head'] *= (1.0 - frill_w)
                base[fname] = frill_w
            # Coral-pink stubby horns on top of head!
            horn = (1.0 - smooth(-0.320, -0.268, y)) * smooth(0.605, 0.648, z) * (1.0 - smooth(0.095, 0.130, ax))
            tone = blend(tone, c_rose, horn)
            # Jaw weight on lower muzzle
            jaw = (1.0 - smooth(-0.409, -0.303, y)) * (1.0 - smooth(0.397, 0.428, z)) * hd
            if jaw > 0.0:
                base['Head'] *= (1.0 - jaw)
                base['Jaw'] = jaw

    # 4. TORSO: CREAM BELLY + CRISP SCALLOPED DARK-GREEN BACK MANTLE + DORSAL BUDS
    if y <= 0.10 and z < 0.33:
        cream_amt = (1.0 - smooth(0.048, 0.092, ax)) * (1.0 - smooth(0.165, 0.235, z))
        front = (1.0 - smooth(-0.332, -0.242, y)) * (1.0 - smooth(0.054, 0.106, ax)) * smooth(0.125, 0.225, z)
        tone = blend(tone, colored_belly(z * 23.0 - y * 3.0, 0.85), max(cream_amt, front))
        # Signature scalloped dark-green back pattern from listik-turnaround.png!
        scallop_z = 0.222 + 0.018 * sin(y * 34.0 + ax * 14.0)
        if y > -0.195:
            tone = blend(tone, c_dark, smooth(scallop_z, scallop_z + 0.028, z) * 0.92)
        if -0.214 < y < -0.075:
            tone = blend(tone, c_rose, smooth(0.310, 0.338, z) * (1.0 - smooth(0.046, 0.078, ax)))

    # 5. FOUR INDEPENDENT LEGS + CORAL-PINK PAW TOES
    if z < 0.237 and -0.349 < y < 0.159:
        hind = y > -0.084
        ln = ('Hind.' if hind else 'Fore.') + ('R' if sg == 1 else 'L')
        leg = (1.0 - smooth(0.107, 0.231 if not hind else 0.211, z)) * (0.12 + 0.88 * smooth(0.050, 0.100, ax))
        if z < 0.105:
            leg = 1.0
        if y > 0.09:
            leg *= 1.0 - smooth(0.097, 0.149, z)
        if leg > 0.0:
            base = {k: v * (1.0 - leg) for k, v in base.items()}
            foot = 1.0 - smooth(0.028, 0.072, z)
            upper = smooth(0.092, 0.166, z)
            base.update({
                f'{ln}.Upper': leg * upper,
                f'{ln}.Shin': leg * (1.0 - foot) * (1.0 - upper),
                f'{ln}.Foot': leg * foot
            })
            tone = blend(tone, c_bright, leg * 0.94)
            frontedge = 0.046 if hind else -0.284
            toe = (1.0 - smooth(0.026, 0.044, z)) * (1.0 - smooth(frontedge, frontedge + 0.042, y))
            tone = blend(tone, c_rose, toe)

    return tone, base


col_attr = mesh.color_attributes.new(name='Pigment', type='FLOAT_COLOR', domain='POINT')
colors = []
for i in range(len(vs)):
    c, w = color_weights(i)
    colors.extend((*c, 1.0))
    w = sorted(((k, v) for k, v in w.items() if v > 1e-5), key=lambda p: -p[1])[:4]
    total = sum(v for _, v in w)
    for n, a in w:
        groups[n].add([i], a / total, 'REPLACE')
col_attr.data.foreach_set('color', colors)
for p in mesh.polygons:
    p.use_smooth = True
    p.material_index = 0

# === CRISP SCULPTED CARTOON FACE DETAILS (EYES + WINGED LASHES, NOSTRILS, MOUTH, TONGUE, FANGS) ===
bvh = BVHTree.FromPolygons(vs, [p.vertices[:] for p in mesh.polygons])


def front_hit(x, z):
    hit = bvh.ray_cast(V((x, -0.65, z)), V((0, 1, 0)))[0]
    return hit if hit is not None else V((x, -0.32, z))


def detail(name, verts, faces, cols, weights):
    m = bpy.data.meshes.new(name)
    m.from_pydata(verts, [], faces)
    m.update()
    o = bpy.data.objects.new(name, m)
    bpy.context.collection.objects.link(o)
    m.materials.append(paint)
    for p in m.polygons:
        p.use_smooth = True
    collect = {}
    for idx, w in enumerate(weights):
        for n, a in w.items():
            if n not in collect:
                collect[n] = o.vertex_groups.new(name=n)
            if a > 0.0:
                collect[n].add([idx], a, 'REPLACE')
    attr = m.color_attributes.new(name='Pigment', type='FLOAT_COLOR', domain='POINT')
    attr.data.foreach_set('color', [v for c in cols for v in (*c, 1.0)])
    bind(o)
    return o


# 1. EXPRESSIVE CARTOON AMBER EYES WITH WINGED EYELASHES + 3 SHAPE KEYS (Blink, Happy, Angry)
for sg in (-1, 1):
    verts, cols, faces = [], [], []
    sk_blink, sk_happy, sk_angry = [], [], []
    normal = V((sg * 0.83, -0.55, 0.04)).normalized()
    tangent = V((sg * 0.55, 0.83, 0.0)).normalized()
    center = front_hit(sg * 0.087, 0.498)

    def orbit(u, v, lift=0.0024):
        # Slightly winged almond contour matching listik-turnaround.png
        wing = 0.015 * max(0.0, u - 0.35) * max(0.0, v + 0.15)
        target = center + tangent * (0.072 * u) + V((0, 0, 0.044 * v * (1.0 - 0.10 * u * u) + 0.010 * u + wing))
        pt = bvh.ray_cast(target + normal * 0.16, -normal)[0]
        return (pt if pt is not None else target) + normal * lift

    R_RINGS = 32
    K_SEGS = 84
    for j in range(R_RINGS):
        r = max(0.0001, j / (R_RINGS - 1))
        for k in range(K_SEGS):
            ang = k * TAU / K_SEGS
            u = r * cos(ang)
            v = r * sin(ang)
            verts.append(orbit(u, v))

            # Crisp iris, pupil, sclera, dual catchlights, bold winged upper eyelash!
            ix = (u + 0.14) / 0.74
            iy = (v - 0.01) / 0.90
            rc = hypot(ix, iy)
            c = blend(c_gold, c_amber, smooth(-0.45, 0.68, iy) * 0.65)
            # Crisp dark chocolate pupil
            c = blend(c, c_ink, 1.0 - smooth(0.54, 0.60, hypot(ix + 0.04, iy - 0.03)))
            # Warm cream sclera outside iris
            c = blend(c, c_sclera, smooth(0.95, 1.03, rc))
            # Bold curved dark-brown upper lash & eyeliner flick!
            upper_rim = smooth(0.76, 0.96, r) * (0.30 + 0.70 * smooth(-0.15, 0.55, sin(ang)))
            lash_wing = smooth(0.60, 0.95, u) * smooth(0.10, 0.55, v) * smooth(0.70, 0.90, r)
            c = blend(c, c_ink, min(1.0, max(upper_rim, lash_wing * 0.95)))
            # Crisp primary & secondary white specular catchlights
            hl1 = 1.0 - smooth(0.13, 0.18, hypot(u + 0.25, v - 0.30))
            hl2 = 1.0 - smooth(0.06, 0.095, hypot(u - 0.18, v + 0.26))
            c = blend(c, c_white, max(hl1, hl2 * 0.80))
            cols.append(c)

            # Shape key 1: Clean natural closed blink (upper lid descends; inner iris tucks cleanly behind dark lash)
            is_lash = smooth(0.76, 0.90, r)
            v_blink = -0.32 + 0.10 * (1.0 - u * u) + v * 0.03
            sk_blink.append(orbit(u, v_blink, lift=0.0024 if is_lash > 0.5 else 0.0010))

            # Shape key 2: Happy cute ^ ^ curved smile-squint (clean dark-brown curved arc, zero yellow bleed!)
            v_happy = 0.24 * (1.0 - 1.38 * u * u) + v * 0.035
            sk_happy.append(orbit(u, v_happy, lift=0.0026 if is_lash > 0.5 else 0.0009))

            # Shape key 3: Angry furrowed brow (upper inner corner presses down sharply!)
            brow_press = max(0.0, v) * (0.48 - 0.42 * u)
            v_angry = v - brow_press * 0.72
            sk_angry.append(orbit(u, v_angry))

    for j in range(R_RINGS - 1):
        for k in range(K_SEGS):
            a = j * K_SEGS + k
            b = j * K_SEGS + (k + 1) % K_SEGS
            faces.append((a, a + K_SEGS, b + K_SEGS, b) if sg == 1 else (a, b, b + K_SEGS, a + K_SEGS))

    eye = detail(f'Cartoon Eye {"R" if sg == 1 else "L"}', verts, faces, cols, [{'Head': 1.0}] * len(verts))
    eye.shape_key_add(name='Basis')
    for sk_name, coords in [('Blink', sk_blink), ('Happy', sk_happy), ('Angry', sk_angry)]:
        sk = eye.shape_key_add(name=sk_name)
        for vtx, p in zip(sk.data, coords):
            vtx.co = p

# 2. CUTE DARK-GREEN NOSTRILS ON SNOUT TIP
n_verts, n_faces, n_cols = [], [], []
for sg in (-1, 1):
    base_idx = len(n_verts)
    nc = front_hit(sg * 0.023, 0.448) + V((0, -0.0022, 0))
    n_verts.append(nc)
    n_cols.append(c_nostril)
    for k in range(12):
        ang = k * TAU / 12
        dx = cos(ang) * 0.0055
        dz = sin(ang) * 0.0040
        p = front_hit(sg * 0.023 + dx, 0.448 + dz) + V((0, -0.0022, 0))
        n_verts.append(p)
        n_cols.append(c_nostril)
    for k in range(12):
        n_faces.append((base_idx, base_idx + 1 + k, base_idx + 1 + (k + 1) % 12))
detail('Cartoon Nostrils', n_verts, n_faces, n_cols, [{'Head': 1.0}] * len(n_verts))

# 3. SMILE LINE & ROSY INNER MOUTH
m_verts, m_cols, m_faces, m_weights = [], [], [], []
for k in range(57):
    u = (k - 28) / 28.0
    x = u * 0.074
    edge = max(0.0, 1.0 - u * u) ** 0.72
    z = 0.408 + 0.008 * u * u + 0.002 * cos(pi * u * 2.0)
    for j in range(7):
        t = j / 6.0
        p = front_hit(x, z + 0.0014 * (1.0 - 2.0 * t) * edge) + V((0, -0.0023, 0))
        m_verts.append(p)
        m_cols.append(blend(c_mouth, c_inner, smooth(0.52, 0.95, t) * edge))
        m_weights.append(linear_pair('Head', 'Jaw', t * edge))
    if k:
        for j in range(6):
            a = (k - 1) * 7 + j
            m_faces.append((a, a + 1, a + 8, a + 7))
detail('Cartoon Mouth', m_verts, m_faces, m_cols, m_weights)

# 4. ANIMATED PINK TONGUE INSIDE MOUTH (peeks out warmly during Yawn / Play / Pant!)
t_verts, t_faces, t_cols = [], [], []
T_U, T_V = 10, 8
for iu in range(T_U):
    tu = iu / (T_U - 1)  # 0=back of mouth, 1=tip of tongue
    y = -0.355 - tu * 0.095
    z_arch = 0.402 + 0.008 * sin(tu * pi) - 0.008 * tu
    half_w = 0.032 * sin(max(0.05, tu ** 0.75) * pi)
    for iv in range(T_V):
        ang = iv / T_V * TAU
        x = cos(ang) * half_w
        z = z_arch + sin(ang) * 0.007 * (1.0 - 0.4 * tu)
        t_verts.append(V((x, y, z)))
        t_cols.append(blend(c_inner, c_tongue, 0.45 + 0.55 * tu))
for iu in range(T_U - 1):
    for iv in range(T_V):
        a = iu * T_V + iv
        b = iu * T_V + (iv + 1) % T_V
        c = (iu + 1) * T_V + iv
        d = (iu + 1) * T_V + (iv + 1) % T_V
        t_faces.append((a, b, d, c))
detail('Cartoon Tongue', t_verts, t_faces, t_cols, [{'Tongue': 1.0}] * len(t_verts))

# 5. TWO TINY ADORABLE CARTOON FANGS (tucked cleanly inside upper lip; visible in Growl & Bite!)
f_verts, f_faces, f_cols = [], [], []
for sg in (-1, 1):
    bi = len(f_verts)
    top = front_hit(sg * 0.034, 0.411) + V((0, 0.004, 0))
    tip = top + V((0, -0.002, -0.013))
    f_verts.append(tip)
    f_cols.append(c_fang)
    for k in range(8):
        ang = k * TAU / 8
        f_verts.append(top + V((cos(ang) * 0.0065, sin(ang) * 0.005, 0)))
        f_cols.append(c_fang)
    for k in range(8):
        f_faces.append((bi, bi + 1 + (k + 1) % 8, bi + 1 + k))
detail('Cartoon Fangs', f_verts, f_faces, f_cols, [{'Head': 1.0}] * len(f_verts))

# === 12 SILKY CARTOON ANIMATIONS (ALL 41 BONES FLUIDLY MOVING!) ===
scene = bpy.context.scene
scene.render.fps = 60

CLIPS = {
    'Idle':    180,  # 3.0s loop
    'Walk':     48,  # 0.8s loop
    'Takeoff':  48,  # 0.8s one-shot
    'Flight':   60,  # 1.0s loop (lush broad strokes!)
    'Land':     45,  # 0.75s one-shot
    'Yawn':    126,  # 2.1s one-shot (stretch + tongue + shake!)
    'Wave':     96,  # 1.6s one-shot (NEW: raises front paw & waves!)
    'Play':    120,  # 2.0s one-shot (NEW: puppy play-bow + joyful hop!)
    'Pet':      90,  # 1.5s one-shot (cozy purr + nuzzle!)
    'Held':     84,  # 1.4s loop (cute dangling/paddling paws!)
    'Growl':    72,  # 1.2s one-shot (fierce flare + rumble!)
    'Bite':     42,  # 0.7s one-shot (anticipation + snappy chomp!)
}

rig.animation_data_create()

for clip, length in CLIPS.items():
    action = bpy.data.actions.new(clip)
    rig.animation_data.action = action
    step = 1 if clip in ('Flight', 'Takeoff', 'Land', 'Bite', 'Wave', 'Play') else 2
    frames = sorted({1, length + 1, *range(1, length + 2, step)})

    for frame in frames:
        t = (frame - 1) / length
        w = sin(TAU * t)
        w2 = sin(TAU * t * 2.0)
        lift = sin(pi * t) ** 2

        # Flight blend factor
        f = (
            smooth(0.18, 0.76, t) if clip == 'Takeoff'
            else 1.0 - smooth(0.12, 0.74, t) if clip == 'Land'
            else 1.0 if clip == 'Flight'
            else 0.0
        )
        held = 1.0 if clip == 'Held' else 0.0
        walk = 1.0 if clip == 'Walk' else 0.0

        # Specialized smooth envelopes for new expressive clips
        wave_env = smooth(0.08, 0.24, t) * (1.0 - smooth(0.76, 0.94, t)) if clip == 'Wave' else 0.0
        wave_osc = sin((t - 0.22) * TAU * 3.0) * smooth(0.20, 0.30, t) * (1.0 - smooth(0.72, 0.84, t)) if clip == 'Wave' else 0.0

        play_bow = smooth(0.05, 0.20, t) * (1.0 - smooth(0.42, 0.54, t)) if clip == 'Play' else 0.0
        play_hop = sin(pi * smooth(0.52, 0.86, t)) if clip == 'Play' else 0.0

        yawn_stretch = smooth(0.06, 0.26, t) * (1.0 - smooth(0.68, 0.86, t)) if clip == 'Yawn' else 0.0
        yawn_jaw = (sin(pi * smooth(0.18, 0.72, t)) ** 1.6) if clip == 'Yawn' else 0.0
        yawn_shake = sin((t - 0.82) * TAU * 3.0) * smooth(0.80, 0.86, t) * (1.0 - smooth(0.92, 0.99, t)) if clip == 'Yawn' else 0.0

        growl_env = smooth(0.08, 0.24, t) * (1.0 - smooth(0.76, 0.95, t)) if clip == 'Growl' else 0.0
        bite_coil = smooth(0.0, 0.28, t) * (1.0 - smooth(0.28, 0.42, t)) if clip == 'Bite' else 0.0
        bite_snap = smooth(0.28, 0.48, t) * (1.0 - smooth(0.62, 0.92, t)) if clip == 'Bite' else 0.0
        bite_jaw = sin(pi * smooth(0.22, 0.56, t)) ** 1.4 if clip == 'Bite' else 0.0

        for p in rig.pose.bones:
            n = p.name
            rx = ry = rz = 0.0

            if n == 'Root':
                z = 0.0
                y_off = 0.0
                if clip == 'Idle':
                    z = 0.004 * sin(TAU * t)
                elif clip == 'Walk':
                    z = 0.009 * abs(sin(TAU * t))
                elif clip == 'Takeoff':
                    z = -0.036 * sin(pi * smooth(0.0, 0.35, t)) + 0.025 * smooth(0.32, 0.90, t)
                elif clip == 'Flight':
                    # Smooth vertical hover sync with wing downstroke!
                    z = 0.022 * sin(TAU * 2.0 * t - 0.9)
                elif clip == 'Land':
                    z = -0.028 * sin(pi * smooth(0.40, 0.92, t))
                elif clip == 'Yawn':
                    z = -0.016 * yawn_stretch
                elif clip == 'Wave':
                    z = 0.018 * wave_env
                elif clip == 'Play':
                    z = -0.022 * play_bow + 0.095 * play_hop
                elif clip == 'Growl':
                    z = -0.022 * growl_env
                elif clip == 'Bite':
                    y_off = 0.028 * bite_coil - 0.048 * bite_snap
                    z = -0.014 * bite_coil + 0.018 * bite_snap

                p.location = p.bone.matrix_local.to_quaternion().inverted() @ V((0.0, y_off, z))
                p.keyframe_insert('location', frame=frame)
                rx = (
                    -8.0 * f
                    - 14.0 * held
                    - 14.0 * wave_env
                    + 13.0 * play_bow
                    - 10.0 * play_hop
                    + 9.0 * growl_env
                    + 7.0 * bite_coil - 10.0 * bite_snap
                )
                rz = 4.0 * sin(TAU * t) * walk + 10.0 * sin(pi * smooth(0.52, 0.86, t)) * (clip == 'Play')

            elif n == 'Pelvis':
                rx = -10.0 * play_bow + 4.0 * yawn_stretch
                rz = 4.0 * sin(TAU * t) * walk + 6.0 * sin(TAU * 4.0 * t) * play_bow

            elif n == 'Chest':
                rx = (
                    1.8 * w
                    + 4.0 * f
                    + 12.0 * yawn_stretch
                    - 12.0 * wave_env
                    + 14.0 * play_bow
                    - 8.0 * play_hop
                    + 8.0 * growl_env + 2.0 * sin(TAU * 8.0 * t) * growl_env
                    + 3.0 * sin(TAU * 3.0 * t) * (clip == 'Pet')
                )
                rz = 4.0 * w * (clip == 'Pet') - 5.0 * wave_env

            elif n == 'Neck':
                rx = (
                    -2.5 * w
                    + 6.0 * f
                    - 20.0 * yawn_stretch
                    - 8.0 * wave_env
                    - 14.0 * play_bow
                    + 12.0 * growl_env
                    - 10.0 * bite_coil + 18.0 * bite_snap
                )
                rz = (
                    5.0 * sin(TAU * t) * (clip == 'Idle')
                    + 8.0 * w * (clip == 'Pet')
                    + 8.0 * wave_env
                    + 10.0 * yawn_shake
                )

            elif n == 'Head':
                rx = (
                    -2.0 * w
                    - 12.0 * yawn_stretch
                    - 6.0 * wave_env
                    - 12.0 * play_bow
                    - 10.0 * growl_env
                    - 8.0 * bite_coil + 16.0 * bite_snap
                    + 5.0 * sin(TAU * 2.0 * t) * (clip == 'Pet')
                )
                ry = (
                    7.0 * sin(TAU * t) * (clip == 'Idle')
                    + 14.0 * wave_env
                    + 12.0 * sin(TAU * 2.0 * t) * (clip == 'Pet')
                    + 18.0 * yawn_shake
                )
                rz = (
                    8.0 * sin(TAU * t) * (clip == 'Idle')
                    + 11.0 * w * (clip == 'Pet')
                    + 12.0 * sin(TAU * t) * held
                    + 5.0 * sin(TAU * 7.0 * t) * growl_env
                    + 14.0 * yawn_shake
                )

            elif n == 'Jaw':
                rx = (
                    29.0 * yawn_jaw
                    + 13.0 * growl_env + 4.0 * sin(TAU * 6.0 * t) * growl_env
                    + 30.0 * bite_jaw
                    + 8.0 * play_hop
                    + 4.0 * wave_env
                )

            elif n == 'Tongue':
                # Cute tongue curls out slightly when yawning or joyfully hopping!
                rx = 16.0 * yawn_jaw + 8.0 * play_hop
                tz = -0.012 * yawn_jaw
                p.location = p.bone.matrix_local.to_quaternion().inverted() @ V((0.0, tz, 0.0))
                p.keyframe_insert('location', frame=frame)

            elif n in ('Frill.L', 'Frill.R'):
                side = -1.0 if n.endswith('.L') else 1.0
                # Cheek leaf-frills flutter smoothly in wind, droop softly on Pet/Yawn, FLARE on Growl/Bite!
                flare = 22.0 * growl_env + 26.0 * bite_snap + 14.0 * play_hop
                droop = -14.0 * (clip == 'Pet') * lift - 10.0 * yawn_stretch
                breeze = (
                    3.2 * sin(TAU * t - 0.6) * (clip == 'Idle')
                    + 6.5 * sin(TAU * 2.0 * t) * walk
                    + 10.0 * sin(TAU * 2.0 * t - 0.5) * f
                    + 5.0 * sin(TAU * 2.0 * t) * held
                    + 8.0 * wave_osc
                )
                ry = side * (flare + droop + breeze)
                rz = side * (flare * 0.45 + breeze * 0.35)

            elif n.startswith('Tail.'):
                idx = int(n.split('.')[1])
                phase_lag = idx * 0.46
                amp_z = (
                    5.2 * (clip == 'Idle')
                    + 8.5 * walk
                    + 9.0 * held
                    + 12.0 * play_bow + 7.0 * play_hop
                    + 9.5 * wave_env
                    + 8.0 * (clip == 'Pet')
                    + 4.5 * f
                    + 7.0 * growl_env
                )
                freq = 3.0 if (play_bow > 0.1 or wave_env > 0.1) else 2.0 if (clip in ('Flight', 'Growl')) else 1.0
                rz = amp_z * sin(TAU * freq * t - phase_lag)
                rx = (
                    (3.2 + 3.0 * f) * cos(TAU * freq * t - phase_lag * 1.1)
                    - 8.0 * held
                    + 4.5 * yawn_stretch
                    + 5.5 * growl_env
                    + 4.0 * play_bow
                )

            elif n.startswith('Wing.'):
                side = -1.0 if '.L.' in n else 1.0
                is_hind = '.Hind' in n
                seg = 2 if n.endswith('.Tip') else 1 if n.endswith('.Mid') else 0
                # Dragonfly-like 4-wing silky wave: hind wings trail fore wings, Mid/Tip trail Base!
                phase = (1.35 if is_hind else 0.0) + seg * 0.52
                beats = 2.0 if clip == 'Flight' else 2.0 if clip in ('Takeoff', 'Land') else 3.0 if clip == 'Play' else 1.0

                # Majestic broad flap amplitude in Flight / Takeoff / Land (negative side*ry lifts +X wing HIGH UP!)
                flap_amp = [54.0, 24.0, 20.0][seg] * f
                flap_lift = [-34.0, -14.0, -8.0][seg] * f
                # Playful flutters in Wave, Play, Pet, Held, Yawn stretch, Growl threat flare!
                extra = (
                    [3.5, 2.5, 2.0][seg] * sin(TAU * t - phase) * (clip == 'Idle')
                    + [6.0, 4.0, 3.0][seg] * sin(TAU * t - phase) * walk
                    + [-18.0, -8.0, -4.0][seg] * held + [16.0, 9.0, 6.0][seg] * sin(TAU * 2.0 * t - phase) * held
                    + [-32.0, -14.0, -8.0][seg] * yawn_stretch
                    + [-28.0, -12.0, -6.0][seg] * (growl_env + bite_snap)
                    + [-24.0, -10.0, -6.0][seg] * play_hop + [26.0, 14.0, 10.0][seg] * sin(TAU * 3.0 * t - phase) * play_hop
                    + [-14.0, -6.0, -4.0][seg] * wave_env + [12.0, 7.0, 5.0][seg] * sin(TAU * 3.0 * t - phase) * wave_env
                    + [9.0, 5.0, 4.0][seg] * sin(TAU * 2.0 * t - phase) * (clip == 'Pet')
                )
                ry = side * (flap_lift + flap_amp * sin(TAU * beats * t - phase) + extra)
                rz = side * (
                    [16.0, 9.0, 6.0][seg] * f * cos(TAU * beats * t - phase)
                    + [14.0, 6.0, 4.0][seg] * (growl_env + bite_snap)
                )
                rx = [12.0, 6.0, 4.0][seg] * f * sin(TAU * beats * t - phase + 0.5)

            elif n.startswith(('Fore.', 'Hind.')):
                hind = n.startswith('Hind.')
                left = '.L.' in n
                right_fore = (not hind) and (not left)
                phase = TAU * t + (pi if left ^ hind else 0.0)
                swing = sin(phase) * walk
                paddle = sin(TAU * 2.0 * t + (pi if left ^ hind else 0.0)) * held

                if n.endswith('Upper'):
                    rx = (
                        26.0 * swing
                        + (26.0 if hind else -28.0) * f
                        + (18.0 if hind else -12.0) * held + 14.0 * paddle
                        + (-28.0 if not hind else 10.0) * yawn_stretch
                        + (-26.0 if not hind else 16.0) * play_bow
                        + (24.0 if hind else -24.0) * play_hop
                        + (-14.0 if not hind else 14.0) * growl_env
                    )
                    if right_fore and wave_env > 0.0:
                        # Raise right front paw cleanly outward & forward (zero chest overlap!) and wave cheerfully
                        rx = -54.0 * wave_env
                        ry = -26.0 * wave_env + 18.0 * wave_osc
                        rz = -24.0 * wave_env + 22.0 * wave_osc
                elif n.endswith('Shin'):
                    rx = (
                        -20.0 * max(0.0, swing)
                        + (46.0 if hind else 52.0) * f
                        + 26.0 * held + 12.0 * paddle
                        + (18.0 if not hind else -10.0) * yawn_stretch
                        + (36.0 if not hind else -10.0) * play_bow
                        + 38.0 * play_hop
                    )
                    if right_fore and wave_env > 0.0:
                        rx = -22.0 * wave_env
                        rz = 20.0 * wave_osc
                elif n.endswith('Foot'):
                    rx = (
                        16.0 * max(0.0, swing)
                        - 28.0 * f
                        - 20.0 * held
                        - 16.0 * play_hop
                    )
                    if right_fore and wave_env > 0.0:
                        rx = -14.0 * wave_env + 18.0 * wave_osc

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

# Save editable Blender file
blend_path = D / 'Листик — мультяшный v2.blend'
bpy.ops.wm.save_as_mainfile(filepath=str(blend_path), compress=True)

# Export game-ready GLB directly to island/listik.glb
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
    export_morph=True
)
print('EXPORTED:', glb_path, 'size:', glb_path.stat().st_size, 'bones:', len(armdata.bones), 'clips:', list(CLIPS.keys()))
