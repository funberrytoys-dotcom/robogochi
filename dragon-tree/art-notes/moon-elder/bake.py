"""Multi-view optical-flow depth-checked UV texture baker for Moon Elder Dragon:
   Projects paint-portrait.png, paint-left.png, paint-right.png onto 4K UV -> 2K WebP,
   packs moon-wow.glb (and moon-wow-2k.jpg + moon-roughness.png), and renders a side-by-side comparison sheet.
"""
import struct, json, io
from pathlib import Path
import numpy as np, cv2
from PIL import Image, ImageDraw, ImageFont
from projection import D, F, VIEWS, load_glb, cam, raster, interp, draw

cv2.setNumThreads(2)

def aligned(name):
    base = np.array(Image.open(D / f'before-{name}.png').convert('RGB'))
    new = np.array(Image.open(D / f'paint-{name}.png').convert('RGB'))
    if new.shape[:2] != base.shape[:2]:
        new = cv2.resize(new, (base.shape[1], base.shape[0]), interpolation=cv2.INTER_LANCZOS4)
    def bounds(im):
        # Foreground mask: anything clearly darker/more colorful than the #F8F8F8 background
        fg = (im.min(2) < 232) | ((im.max(2).astype(int) - im.min(2).astype(int)) > 14)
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
    coords = np.dstack((xx, yy)) + np.clip(flow, -24, 24)
    im = cv2.remap(reg, coords, None, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    fg_mask = ((im.min(2) < 234) | ((im.max(2).astype(int) - im.min(2).astype(int)) > 14)).astype('uint8')
    good = cv2.distanceTransform(fg_mask, cv2.DIST_L2, 3)
    return im, good

def pack_glb(base_glb_path, out_glb_path, color_webp_bytes, rough_webp_bytes):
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

    # Append roughness texture bufferView + image + texture and bind to mat 0
    rough_bv_idx = len(j['bufferViews'])
    j['bufferViews'].append({'buffer': 0, 'byteOffset': len(result), 'byteLength': len(rough_webp_bytes)})
    result += rough_webp_bytes
    result += bytes(-len(result) % 4)

    rough_img_idx = len(j['images'])
    j['images'].append({'bufferView': rough_bv_idx, 'mimeType': 'image/webp', 'name': 'Moon-Roughness.webp'})
    rough_tex_idx = len(j['textures'])
    j['textures'].append({'sampler': 0, 'source': rough_img_idx})

    mat0 = j['materials'][0]
    pbr = mat0.setdefault('pbrMetallicRoughness', {})
    pbr['metallicFactor'] = 0.0
    pbr['roughnessFactor'] = 1.0
    pbr['metallicRoughnessTexture'] = {'index': rough_tex_idx}
    mat0['doubleSided'] = True

    exts = set(j.get('extensionsUsed', []))
    exts.add('EXT_texture_webp')
    j['extensionsUsed'] = sorted(exts)
    # Use standard source + EXT_texture_webp fallback for maximum Three.js compatibility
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
    S = 4096
    result = cv2.resize(tex, (S, S), interpolation=cv2.INTER_CUBIC)
    arr = []
    use_views = ['portrait', 'left', 'right']
    for name in use_views:
        direction = VIEWS[name]
        axes, scale, off = cam(v, direction, 1024, 1024)
        q = v @ axes
        qs = q.copy()
        qs[:, :2] = q[:, :2] * scale + off
        z, _, _ = raster(qs, tri, 1024, 1024)
        im, good = aligned(name)
        # Portrait gets slightly higher priority on the face & front chest
        prio = 1.25 if name == 'portrait' else 1.0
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
        weights = np.zeros((len(ids), 1), 'f')
        total = np.zeros((len(ids), 3), 'f')
        for axes, scale, off, z, img, good, prio in arr:
            q = world @ axes
            xy = np.rint(q[:, :2] * scale + off).astype(int)
            x = np.clip(xy[:, 0], 0, 1023)
            y = np.clip(xy[:, 1], 0, 1023)
            ndot = np.clip((normal @ axes[:, 2] - 0.12) / 0.78, 0, 1) ** 1.45
            zvis = np.clip((0.012 - np.abs(q[:, 2] - z[y, x])) / 0.007, 0, 1)
            edge = np.clip((good[y, x] - 1.2) / 4.5, 0, 1)
            w = ndot * zvis * edge * prio
            total += w[:, None] * img[y, x]
            weights += w[:, None]
        base = result[row:row + 128][mask].astype('f')
        blend = np.clip(weights * 2.2, 0.0, 0.94)
        result[row:row + 128][mask] = np.clip(
            base * (1.0 - blend) + (total / np.maximum(1e-5, weights)) * blend, 0, 255
        ).astype(np.uint8)
        painted += int(np.count_nonzero(blend > 0.3))

    # Crisp 2K color texture + WebP for game
    im2k = Image.fromarray(cv2.resize(result, (2048, 2048), interpolation=cv2.INTER_AREA))
    im2k.save(D / 'Moon-BaseColor-2K.jpg', quality=94, subsampling=0)
    color_buf = io.BytesIO()
    im2k.save(color_buf, format='WEBP', quality=90, method=5)

    # Dielectric roughness: golden horns/moon crescent slightly pearlescent (0.48), lavender feathers/scales velvety matte (0.88)
    small = cv2.resize(result, (1024, 1024), interpolation=cv2.INTER_AREA)
    hsv = cv2.cvtColor(small, cv2.COLOR_RGB2HSV).astype('f')
    h, sat, bright = cv2.split(hsv)
    gold = np.clip((sat - 45) / 80, 0, 1) * np.clip((bright - 140) / 80, 0, 1) * np.clip((35 - np.abs(h - 22)) / 14, 0, 1)
    rough = np.clip(0.88 - 0.36 * gold, 0.42, 0.95)
    packed = np.dstack((np.full_like(rough, 255), rough * 255, np.zeros_like(rough))).astype(np.uint8)
    rough_im = Image.fromarray(packed)
    rough_im.save(D / 'Moon-Roughness.png')
    rough_buf = io.BytesIO()
    rough_im.save(rough_buf, format='WEBP', quality=88, method=5)

    pack_glb(F, D / 'moon-wow.glb', color_buf.getvalue(), rough_buf.getvalue())

    # Render after views & side-by-side comparison sheet!
    tex2k = np.array(im2k)
    for name in ('portrait', 'left', 'right', 'front'):
        draw(v, n, uv, tri, tex2k, VIEWS[name], 'after-' + name)

    # Build clean Before vs After comparison image
    bp = Image.open(D / 'before-portrait.png').resize((760, 760), Image.LANCZOS)
    ap = Image.open(D / 'after-portrait.png').resize((760, 760), Image.LANCZOS)
    bl = Image.open(D / 'before-left.png').resize((760, 760), Image.LANCZOS)
    al = Image.open(D / 'after-left.png').resize((760, 760), Image.LANCZOS)
    sheet = Image.new('RGB', (1560, 1600), (242, 240, 236))
    sheet.paste(bp, (15, 60))
    sheet.paste(ap, (785, 60))
    sheet.paste(bl, (15, 830))
    sheet.paste(al, (785, 830))
    d = ImageDraw.Draw(sheet)
    try:
        font = ImageFont.truetype('C:/Windows/Fonts/arialbd.ttf', 30)
    except Exception:
        font = ImageFont.load_default()
    d.text((30, 16), 'Tripo · исходная текстура', fill=(50, 48, 56), font=font)
    d.text((800, 16), 'Лунный дракон · WoW перекраска (2K UV)', fill=(50, 48, 56), font=font)
    sheet.save(D / 'moon-texture-compare.jpg', quality=92)
    print(f'Projected texels >30% blend: {painted} | saved moon-texture-compare.jpg')

if __name__ == '__main__':
    bake()
