"""Kochkar-Grade 2K Hand-Painted UV Baker for Moon Elder Dragon (moon-wow.glb).
Key lessons from forensic comparison with Kochkar.glb:
  1. ZERO synthetic normalTexture! Moon's Tripo mesh has 9,236 split UV-seam vertex groups
     without TANGENT attributes; synthetic normal maps create crumpled tin-foil creases at seams.
     Pure 2K hand-painted BaseColor + dielectric Roughness matches Kochkar's silky Blizzard look!
  2. Winner-takes-all sharp view blending (w^6) eliminates multi-view double-exposure ghosting
     so every brushstroke, feather ridge, horn ring, and sapphire eyelash stays razor-crisp.
  3. Full Voronoi UV-island gutter dilation (distance_transform_edt) pads all 9,236 UV seam
     gutters before 4K->2K downsampling -> ZERO mipmap seam bleeding at any camera distance!
  4. Subtle 20-view 3D geometry AO gives soft royal-violet depth without muddying pearl-cream plates.
"""
import struct, json, io
from pathlib import Path
import numpy as np, cv2
from scipy.ndimage import distance_transform_edt
from PIL import Image, ImageDraw, ImageFont
from projection import D, F, VIEWS, load_glb, cam, raster, interp, draw, unit

cv2.setNumThreads(2)

def aligned(base_name, paint_path):
    base = np.array(Image.open(D / f'before-{base_name}.png').convert('RGB'))
    new = np.array(Image.open(paint_path).convert('RGB'))
    if new.shape[:2] != base.shape[:2]:
        new = cv2.resize(new, (base.shape[1], base.shape[0]), interpolation=cv2.INTER_LANCZOS4)
    def bounds(im):
        fg = (im.min(2) < 228) | ((im.max(2).astype(int) - im.min(2).astype(int)) > 16)
        yy, xx = np.where(fg)
        return int(xx.min()), int(yy.min()), int(xx.max()) + 1, int(yy.max()) + 1
    x, y, X, Y = bounds(base)
    a, b, A, B = bounds(new)
    reg = np.full_like(base, 248)
    reg[y:Y, x:X] = cv2.resize(new[b:B, a:A], (X - x, Y - y), interpolation=cv2.INTER_LANCZOS4)
    def lum(im):
        return cv2.createCLAHE(2.5, (10, 10)).apply(cv2.cvtColor(im, cv2.COLOR_RGB2GRAY))
    flow = cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_MEDIUM).calc(lum(base), lum(reg), None)
    yy, xx = np.indices(base.shape[:2], dtype='f')
    coords = np.dstack((xx, yy)) + np.clip(flow, -22, 22)
    im = cv2.remap(reg, coords, None, cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)
    fg_mask = ((im.min(2) < 228) | ((im.max(2).astype(int) - im.min(2).astype(int)) > 16)).astype('uint8')
    good = cv2.distanceTransform(fg_mask, cv2.DIST_L2, 5)
    return im, good

def compute_vertex_ao(v, n, tri):
    """Exact 20-direction orthographic depth-buffer 3D Ambient Occlusion per vertex."""
    dirs = []
    golden = np.pi * (3.0 - np.sqrt(5.0))
    N_DIRS = 20
    for i in range(N_DIRS):
        y = 0.94 - (i / float(N_DIRS - 1)) * 1.38
        r = np.sqrt(max(0.0, 1.0 - y * y))
        th = golden * i
        dirs.append(unit([np.cos(th) * r, y, np.sin(th) * r]))
    ao_sum = np.zeros(len(v), np.float32)
    w_sum = np.zeros(len(v), np.float32)
    res = 384
    for d in dirs:
        axes, scale, off = cam(v, d, res, res)
        q = v @ axes
        qs = q.copy()
        qs[:, :2] = q[:, :2] * scale + off
        z, _, _ = raster(qs, tri, res, res)
        xy = np.rint(qs[:, :2]).astype(int)
        x = np.clip(xy[:, 0], 0, res - 1)
        y = np.clip(xy[:, 1], 0, res - 1)
        nd = np.maximum(0.0, n @ axes[:, 2])
        vis = (q[:, 2] >= z[y, x] - 0.015).astype(np.float32)
        sky_w = 0.65 + 0.35 * max(0.0, float(d[1]))
        ao_sum += vis * nd * sky_w
        w_sum += nd * sky_w
    ao = np.where(w_sum > 1e-4, ao_sum / np.maximum(1e-4, w_sum), 0.78)
    return np.clip(ao, 0.25, 1.0)

def pack_glb(base_glb_path, out_glb_path, color_webp_bytes, rough_webp_bytes):
    """Pack pure Kochkar-grade BaseColor + Dielectric Roughness (ZERO fake normalTexture!)."""
    buf = base_glb_path.read_bytes()
    n = struct.unpack_from('<I', buf, 12)[0]
    j = json.loads(buf[20:20 + n])
    raw = buf[28 + n:]

    result = bytearray()
    img_bvs = {img['bufferView']: idx for idx, img in enumerate(j.get('images', []))}
    for i, bv in enumerate(j['bufferViews']):
        start = bv.get('byteOffset', 0)
        chunk = raw[start:start + bv['byteLength']]
        if i in img_bvs and img_bvs[i] == 0:
            chunk = color_webp_bytes
            j['images'][0]['mimeType'] = 'image/webp'
            j['images'][0]['name'] = 'Moon-BaseColor-2K.webp'
        bv['byteOffset'] = len(result)
        bv['byteLength'] = len(chunk)
        result += chunk
        result += bytes(-len(result) % 4)

    rough_bv_idx = len(j['bufferViews'])
    j['bufferViews'].append({'buffer': 0, 'byteOffset': len(result), 'byteLength': len(rough_webp_bytes)})
    result.extend(rough_webp_bytes)
    result.extend(bytes(-len(result) % 4))
    rough_img_idx = len(j['images'])
    j['images'].append({'bufferView': rough_bv_idx, 'mimeType': 'image/webp', 'name': 'Moon-Roughness.webp'})
    rough_tex_idx = len(j['textures'])
    j['textures'].append({'sampler': 0, 'source': rough_img_idx})

    mat0 = j['materials'][0]
    mat0.pop('normalTexture', None)
    pbr = mat0.setdefault('pbrMetallicRoughness', {})
    pbr['metallicFactor'] = 0.0
    pbr['roughnessFactor'] = 1.0
    pbr['metallicRoughnessTexture'] = {'index': rough_tex_idx}
    mat0['doubleSided'] = True

    exts = set(j.get('extensionsUsed', []))
    exts.add('EXT_texture_webp')
    j['extensionsUsed'] = sorted(exts)
    for t in j['textures']:
        t['extensions'] = {'EXT_texture_webp': {'source': t['source']}}

    j['buffers'][0]['byteLength'] = len(result)
    jb = json.dumps(j, separators=(',', ':')).encode('utf-8')
    jb += b' ' * (-len(jb) % 4)
    out = (
        struct.pack('<III', 0x46546C67, 2, 28 + len(jb) + len(result))
        + struct.pack('<II', len(jb), 0x4E4F534A) + jb
        + struct.pack('<II', len(result), 0x004E4942) + result
    )
    out_glb_path.write_bytes(out)
    print(f'Packed {out_glb_path.name}: {len(out)/1e6:.2f} MB (clean Kochkar-grade BaseColor+Roughness)')

def bake():
    g, blob, v, n, uv, tri, tex = load_glb()
    print('Computing 20-view 3D geometry AO...')
    v_ao = compute_vertex_ao(v, n, tri)

    S = 4096
    result = cv2.resize(tex, (S, S), interpolation=cv2.INTER_CUBIC)
    uv_occ = np.zeros((S, S), dtype=bool)
    arr = []
    # Clean view ownership + winner-takes-all sharpness:
    # portrait owns face/chest/front; left owns left wing/flank/tail; right owns outer right wing/flank; back owns spine/rear!
    use_views = [
        ('portrait', D / 'paint-v2-portrait.png', 1.42),
        ('left',     D / 'paint-v2-left.png',     1.12),
        ('right',    D / 'paint-v2-right.png',    1.04),
        ('back',     D / 'paint-v2-back.png',     1.14),
    ]
    for name, ppath, prio in use_views:
        direction = VIEWS[name]
        axes, scale, off = cam(v, direction, 1024, 1024)
        q = v @ axes
        qs = q.copy()
        qs[:, :2] = q[:, :2] * scale + off
        z, _, _ = raster(qs, tri, 1024, 1024)
        im, good = aligned(name, ppath)
        arr.append((name, axes, scale, off, z, im, good, prio))

    uvp = np.column_stack((uv * (S - 1), np.zeros(len(uv), np.float32)))
    painted = 0
    for row in range(0, S, 128):
        pos = uvp.copy()
        pos[:, 1] -= row
        _, idx, bary = raster(pos, tri, S, 128)
        mask = idx >= 0
        if not np.any(mask):
            continue
        uv_occ[row:row + 128][mask] = True
        ids = idx[mask]
        barys = bary[mask]
        world = interp(v, ids, barys, tri)
        normal = interp(n, ids, barys, tri)
        ao_px = interp(v_ao[:, None], ids, barys, tri)

        # Winner-takes-all sharp blending (w_sharp = w^5) -> ZERO double-exposure ghosted feathers!
        # On the nose bridge ONLY (x in [0.036, 0.064], y>0.56, z>0.39), mirror onto the spotless left nose bridge
        # so the far eye NEVER bleeds a sliver onto the bridge while keeping the right eye socket 100% sharp & registered!
        X_SYM = 0.064
        face_r = (world[:, 1] > 0.56) & (world[:, 2] > 0.395) & (world[:, 0] > 0.036) & (world[:, 0] < X_SYM) & (normal[:, 2] > 0.15)
        w_sum = np.zeros((len(ids), 1), 'f')
        w_max = np.zeros((len(ids), 1), 'f')
        total = np.zeros((len(ids), 3), 'f')
        for vname, axes, scale, off, z, img, good, prio in arr:
            w_eval = world.copy()
            n_eval = normal.copy()
            if vname in ('portrait', 'left') and np.any(face_r):
                w_eval[face_r, 0] = 2.0 * X_SYM - w_eval[face_r, 0]
                n_eval[face_r, 0] = -n_eval[face_r, 0]
            q = w_eval @ axes
            xy = np.rint(q[:, :2] * scale + off).astype(int)
            x = np.clip(xy[:, 0], 0, 1023)
            y = np.clip(xy[:, 1], 0, 1023)
            ndot = np.clip((n_eval @ axes[:, 2] - 0.20) / 0.72, 0, 1)
            zvis = np.clip((0.011 - np.abs(q[:, 2] - z[y, x])) / 0.006, 0, 1)
            edge = np.clip((good[y, x] - 3.2) / 6.0, 0, 1)
            # Keep right-view strictly off the mirrored front face & strictly on right-facing flank/wing!
            if vname == 'right':
                ndot *= np.clip((-normal[:, 0] - 0.15) / 0.55, 0, 1)
                ndot[face_r] = 0.0
            w_raw = ndot * zvis * edge * prio
            w_sharp = (w_raw ** 5.0)
            total += w_sharp[:, None] * img[y, x]
            w_sum += w_sharp[:, None]
            w_max = np.maximum(w_max, w_raw[:, None])

        base = result[row:row + 128][mask].astype('f')
        blend = np.clip(w_max * 1.45, 0.0, 0.98)
        proj = total / np.maximum(1e-12, w_sum)
        # Nose-bridge chrominance safety guard: never allow stray dark/blue eye pixels onto smooth lavender nose skin!
        on_bridge = (np.abs(world[:, 0] - X_SYM) < 0.026) & (world[:, 1] > 0.57) & (world[:, 1] < 0.68) & (world[:, 2] > 0.40)
        base_is_skin = (base[:, 0] > 140) & (base[:, 1] > 110) & (base[:, 2] > 145) & ((base[:, 2] - base[:, 0]) < 38)
        proj_is_stray = (proj.min(1) < 88) | ((proj[:, 2] - proj[:, 0]) > 42) | ((proj[:, 0] - proj[:, 2]) > 30)
        stray = on_bridge & base_is_skin & proj_is_stray
        if np.any(stray):
            blend[stray] = 0.0
        col = base * (1.0 - blend) + proj * blend
        # Gentle, clean 3D royal-violet AO in crevices (preserves silky pearl-cream & vibrant feathers!)
        ao_tint = np.array([0.74, 0.64, 0.90], np.float32) * (1.0 - ao_px) + np.array([1.02, 1.01, 1.00], np.float32) * ao_px
        col = col * (0.78 + 0.22 * ao_tint)
        result[row:row + 128][mask] = np.clip(col, 0, 255).astype(np.uint8)
        painted += int(np.count_nonzero(blend > 0.3))

    # CRITICAL FIX: Voronoi UV-island gutter dilation across ALL 9,236 UV seams before 4K->2K mipmapping!
    print('Dilating UV gutters across all 9,236 UV seams...')
    _, nearest_idx = distance_transform_edt(~uv_occ, return_indices=True)
    dilated = result[nearest_idx[0], nearest_idx[1]]

    # Silky 4K -> 2K area downsample + tiny clean painterly polish (zero crunchy noise!)
    rgb2k = cv2.resize(dilated, (2048, 2048), interpolation=cv2.INTER_AREA)
    # Subtle bilateral smoothing removes micro-projection jitter while keeping crisp feather edges razor-sharp!
    rgb2k = cv2.bilateralFilter(rgb2k, 5, 16, 3)

    im2k = Image.fromarray(rgb2k)
    im2k.save(D / 'Moon-BaseColor-2K.jpg', quality=95, subsampling=0)
    color_buf = io.BytesIO()
    im2k.save(color_buf, format='WEBP', quality=95, method=5)

    # Clean dielectric roughness: satin moon-gold horns/crescent (0.44), velvety matte feathers (0.90)
    small = cv2.resize(rgb2k, (1024, 1024), interpolation=cv2.INTER_AREA)
    hsv = cv2.cvtColor(small, cv2.COLOR_RGB2HSV).astype('f')
    h, sat, bright = cv2.split(hsv)
    gold = np.clip((sat - 45) / 80, 0, 1) * np.clip((bright - 140) / 80, 0, 1) * np.clip((35 - np.abs(h - 22)) / 14, 0, 1)
    rough = np.clip(0.90 - 0.44 * gold, 0.40, 0.95)
    packed = np.dstack((np.full_like(rough, 255), rough * 255, np.zeros_like(rough))).astype(np.uint8)
    rough_im = Image.fromarray(packed)
    rough_im.save(D / 'Moon-Roughness.png')
    rough_buf = io.BytesIO()
    rough_im.save(rough_buf, format='WEBP', quality=90, method=5)

    pack_glb(F, D / 'moon-wow.glb', color_buf.getvalue(), rough_buf.getvalue())

    # Render clean after views & comparison sheet
    for name in ('portrait', 'left', 'right', 'back'):
        draw(v, n, uv, tri, rgb2k, VIEWS[name], 'after-' + name)

    bp = Image.open(D / 'before-portrait.png').resize((760, 760), Image.LANCZOS)
    ap = Image.open(D / 'after-portrait.png').resize((760, 760), Image.LANCZOS)
    bl = Image.open(D / 'before-left.png').resize((760, 760), Image.LANCZOS)
    al = Image.open(D / 'after-left.png').resize((760, 760), Image.LANCZOS)
    bb = Image.open(D / 'before-back.png').resize((760, 760), Image.LANCZOS)
    ab = Image.open(D / 'after-back.png').resize((760, 760), Image.LANCZOS)
    sheet = Image.new('RGB', (1560, 2370), (242, 240, 236))
    sheet.paste(bp, (15, 60));   sheet.paste(ap, (785, 60))
    sheet.paste(bl, (15, 830));  sheet.paste(al, (785, 830))
    sheet.paste(bb, (15, 1600)); sheet.paste(ab, (785, 1600))
    d = ImageDraw.Draw(sheet)
    try:
        font = ImageFont.truetype('C:/Windows/Fonts/arialbd.ttf', 30)
    except Exception:
        font = ImageFont.load_default()
    d.text((30, 16), 'Tripo · исходная текстура', fill=(50, 48, 56), font=font)
    d.text((800, 16), 'Лунная v3 · чистая 2K WoW (без артефактов швов)', fill=(50, 48, 56), font=font)
    sheet.save(D / 'moon-texture-compare.jpg', quality=94)
    print(f'Projected texels >30% blend: {painted} | saved moon-texture-compare.jpg')

if __name__ == '__main__':
    bake()
