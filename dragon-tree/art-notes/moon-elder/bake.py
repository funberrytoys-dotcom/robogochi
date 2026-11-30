"""AAA 4-View Optical-Flow UV Baker + 3D Depth-Buffer Ambient Occlusion + Normal Map Baker
for the Moon Elder Dragon (moon-wow.glb).
Projects clean Blizzard/WoW plates (portrait, left, right, back) with strict edge-erosion
to eliminate all border smudges, bakes exact 20-view 3D hemisphere AO into rich royal-violet
crevice shading, synthesizes a crisp tangent-space Normal Map + satin gold/matte feather
Roughness Map, and packs all 3 maps into moon-wow.glb.
"""
import struct, json, io
from pathlib import Path
import numpy as np, cv2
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
    im = cv2.remap(reg, coords, None, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    fg_mask = ((im.min(2) < 228) | ((im.max(2).astype(int) - im.min(2).astype(int)) > 16)).astype('uint8')
    good = cv2.distanceTransform(fg_mask, cv2.DIST_L2, 5)
    return im, good

def compute_vertex_ao(v, n, tri):
    """Exact 20-direction orthographic depth-buffer 3D Ambient Occlusion per vertex."""
    dirs = []
    golden = np.pi * (3.0 - np.sqrt(5.0))
    N_DIRS = 20
    for i in range(N_DIRS):
        y = 0.94 - (i / float(N_DIRS - 1)) * 1.38  # never collinear with [0, 1, 0], emphasizes upper sky hemisphere!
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
    ao = np.where(w_sum > 1e-4, ao_sum / np.maximum(1e-4, w_sum), 0.72)
    return np.clip(ao, 0.18, 1.0)

def build_normal_map(rgb_2k):
    """Synthesize clean stylized Blizzard/WoW tangent-space normal map from feather & scale brushwork."""
    gray = cv2.cvtColor(rgb_2k, cv2.COLOR_RGB2GRAY).astype(np.float32) / 255.0
    # Extract crisp mid-to-fine brushwork height while removing broad lighting gradients
    broad = cv2.GaussianBlur(gray, (0, 0), 9.0)
    fine = cv2.GaussianBlur(gray, (0, 0), 1.1)
    height = fine - broad
    # Mask out glossy blue eyes so corneas remain mirror-smooth!
    r, g, b = rgb_2k[:, :, 0].astype(np.float32), rgb_2k[:, :, 1].astype(np.float32), rgb_2k[:, :, 2].astype(np.float32)
    eye_mask = np.clip((b - r - 25.0) / 45.0, 0.0, 1.0)
    height *= (1.0 - eye_mask * 0.92)
    strength = 4.6
    gx = cv2.Sobel(height, cv2.CV_32F, 1, 0, ksize=3) * strength
    gy = cv2.Sobel(height, cv2.CV_32F, 0, 1, ksize=3) * strength
    nz = np.ones_like(gx)
    nx = -gx
    ny = -gy
    norm = np.sqrt(nx * nx + ny * ny + nz * nz) + 1e-6
    nmap = np.dstack(((nx / norm) * 0.5 + 0.5, (ny / norm) * 0.5 + 0.5, (nz / norm) * 0.5 + 0.5))
    return np.clip(nmap * 255.0, 0, 255).astype(np.uint8)

def pack_glb(base_glb_path, out_glb_path, color_webp_bytes, rough_webp_bytes, normal_webp_bytes):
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

    def add_tex(data_bytes, name):
        bv_idx = len(j['bufferViews'])
        j['bufferViews'].append({'buffer': 0, 'byteOffset': len(result), 'byteLength': len(data_bytes)})
        result.extend(data_bytes)
        result.extend(bytes(-len(result) % 4))
        img_idx = len(j['images'])
        j['images'].append({'bufferView': bv_idx, 'mimeType': 'image/webp', 'name': name})
        tex_idx = len(j['textures'])
        j['textures'].append({'sampler': 0, 'source': img_idx})
        return tex_idx

    rough_tex_idx = add_tex(rough_webp_bytes, 'Moon-Roughness.webp')
    norm_tex_idx  = add_tex(normal_webp_bytes, 'Moon-Normal-2K.webp')

    mat0 = j['materials'][0]
    pbr = mat0.setdefault('pbrMetallicRoughness', {})
    pbr['metallicFactor'] = 0.0
    pbr['roughnessFactor'] = 1.0
    pbr['metallicRoughnessTexture'] = {'index': rough_tex_idx}
    mat0['normalTexture'] = {'index': norm_tex_idx, 'scale': 0.78}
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
    print(f'Packed {out_glb_path.name}: {len(out)/1e6:.2f} MB')

def bake():
    g, blob, v, n, uv, tri, tex = load_glb()
    print('Computing 20-view 3D geometry AO...')
    v_ao = compute_vertex_ao(v, n, tri)
    v_y_norm = np.clip((v[:, 1] - v[:, 1].min()) / max(1e-4, np.ptp(v[:, 1])), 0.0, 1.0).astype(np.float32)

    S = 4096
    result = cv2.resize(tex, (S, S), interpolation=cv2.INTER_CUBIC)
    arr = []
    use_views = [
        ('portrait', D / 'paint-v2-portrait.png', 1.30),
        ('left',     D / 'paint-v2-left.png',     1.05),
        ('right',    D / 'paint-v2-right.png',    1.00),
        ('back',     D / 'paint-v2-back.png',     1.10),
    ]
    for name, ppath, prio in use_views:
        direction = VIEWS[name]
        axes, scale, off = cam(v, direction, 1024, 1024)
        q = v @ axes
        qs = q.copy()
        qs[:, :2] = q[:, :2] * scale + off
        z, _, _ = raster(qs, tri, 1024, 1024)
        im, good = aligned(name, ppath)
        arr.append((axes, scale, off, z, im, good, prio))

    uvp = np.column_stack((uv * (S - 1), np.zeros(len(uv), np.float32)))
    painted = 0
    for row in range(0, S, 128):
        pos = uvp.copy()
        pos[:, 1] -= row
        _, idx, bary = raster(pos, tri, S, 128)
        mask = idx >= 0
        if not np.any(mask):
            continue
        ids = idx[mask]
        barys = bary[mask]
        world = interp(v, ids, barys, tri)
        normal = interp(n, ids, barys, tri)
        ao_px = interp(v_ao[:, None], ids, barys, tri)
        yn_px = interp(v_y_norm[:, None], ids, barys, tri)
        weights = np.zeros((len(ids), 1), 'f')
        total = np.zeros((len(ids), 3), 'f')
        for axes, scale, off, z, img, good, prio in arr:
            q = world @ axes
            xy = np.rint(q[:, :2] * scale + off).astype(int)
            x = np.clip(xy[:, 0], 0, 1023)
            y = np.clip(xy[:, 1], 0, 1023)
            # Stricter grazing & eroded-edge mask -> ZERO dark border bleed or wing-tip smudges!
            ndot = np.clip((normal @ axes[:, 2] - 0.22) / 0.70, 0, 1) ** 1.60
            zvis = np.clip((0.011 - np.abs(q[:, 2] - z[y, x])) / 0.006, 0, 1)
            edge = np.clip((good[y, x] - 3.2) / 6.0, 0, 1)
            w = ndot * zvis * edge * prio
            total += w[:, None] * img[y, x]
            weights += w[:, None]
        base = result[row:row + 128][mask].astype('f')
        blend = np.clip(weights * 2.4, 0.0, 0.96)
        col = base * (1.0 - blend) + (total / np.maximum(1e-5, weights)) * blend
        # Bake rich royal-violet 3D Ambient Occlusion + subtle WoW top-to-bottom sculptural gradient!
        ao_tint = np.array([0.62, 0.50, 0.82], np.float32) * (1.0 - ao_px) + np.array([1.03, 1.01, 1.00], np.float32) * ao_px
        grad_tint = np.array([0.84, 0.80, 0.94], np.float32) * (1.0 - yn_px) + np.array([1.04, 1.02, 1.01], np.float32) * yn_px
        col = col * (0.62 + 0.38 * ao_tint) * (0.78 + 0.22 * grad_tint)
        result[row:row + 128][mask] = np.clip(col, 0, 255).astype(np.uint8)
        painted += int(np.count_nonzero(blend > 0.3))

    # Crisp 2K BaseColor (JPEG archive + high-quality WebP for GLB)
    rgb2k = cv2.resize(result, (2048, 2048), interpolation=cv2.INTER_AREA)
    im2k = Image.fromarray(rgb2k)
    im2k.save(D / 'Moon-BaseColor-2K.jpg', quality=95, subsampling=0)
    color_buf = io.BytesIO()
    im2k.save(color_buf, format='WEBP', quality=92, method=5)

    # Crisp 1024x1024 Tangent-Space Normal Map (high brushwork relief, tiny GLB footprint!)
    norm_arr = cv2.resize(build_normal_map(rgb2k), (1024, 1024), interpolation=cv2.INTER_AREA)
    norm_im = Image.fromarray(norm_arr)
    norm_im.save(D / 'Moon-Normal.png')
    norm_buf = io.BytesIO()
    norm_im.save(norm_buf, format='WEBP', quality=90, method=5)

    # Dielectric roughness: satin moon-gold (0.40), velvety matte feathers/scales (0.90)
    small = cv2.resize(rgb2k, (1024, 1024), interpolation=cv2.INTER_AREA)
    hsv = cv2.cvtColor(small, cv2.COLOR_RGB2HSV).astype('f')
    h, sat, bright = cv2.split(hsv)
    gold = np.clip((sat - 45) / 80, 0, 1) * np.clip((bright - 140) / 80, 0, 1) * np.clip((35 - np.abs(h - 22)) / 14, 0, 1)
    rough = np.clip(0.90 - 0.46 * gold, 0.36, 0.95)
    packed = np.dstack((np.full_like(rough, 255), rough * 255, np.zeros_like(rough))).astype(np.uint8)
    rough_im = Image.fromarray(packed)
    rough_im.save(D / 'Moon-Roughness.png')
    rough_buf = io.BytesIO()
    rough_im.save(rough_buf, format='WEBP', quality=88, method=5)

    pack_glb(F, D / 'moon-wow.glb', color_buf.getvalue(), rough_buf.getvalue(), norm_buf.getvalue())

    # Render clean after views (portrait, left, right, back) & Before vs After comparison sheet!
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
    d.text((800, 16), 'Лунная v2 · 4-view WoW + 3D AO + Normal Map', fill=(50, 48, 56), font=font)
    sheet.save(D / 'moon-texture-compare.jpg', quality=92)
    print(f'Projected texels >30% blend: {painted} | saved moon-texture-compare.jpg')

if __name__ == '__main__':
    bake()
