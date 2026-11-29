from pathlib import Path
import json, struct, io
import numpy as np
from PIL import Image
from numba import njit

D = Path(__file__).resolve().parent
F = D / 'moon-original.glb'

def load_glb(path=F):
    b = path.read_bytes()
    k = struct.unpack_from('<I', b, 12)[0]
    g = json.loads(b[20:20 + k])
    blob = b[28 + k:]
    def attr(i):
        a = g['accessors'][i]
        bv = g['bufferViews'][a['bufferView']]
        dim = {'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'SCALAR': 1, 'MAT4': 16}[a['type']]
        dt = {5126: '<f4', 5123: '<u2', 5125: '<u4', 5121: 'u1'}[a['componentType']]
        arr = np.frombuffer(blob, dt, a['count'] * dim, bv.get('byteOffset', 0) + a.get('byteOffset', 0))
        return arr.reshape(-1, dim) if dim > 1 else arr
    pr = g['meshes'][0]['primitives'][0]
    v = attr(pr['attributes']['POSITION']).astype(np.float32)
    n = attr(pr['attributes']['NORMAL']).astype(np.float32)
    uv = attr(pr['attributes']['TEXCOORD_0']).astype(np.float32)
    tri = attr(pr['indices']).reshape(-1, 3).astype(np.int32)
    bv = g['bufferViews'][g['images'][0]['bufferView']]
    tex = np.array(Image.open(io.BytesIO(blob[bv.get('byteOffset', 0):bv.get('byteOffset', 0) + bv['byteLength']])).convert('RGB'))
    return g, blob, v, n, uv, tri, tex

@njit(cache=True)
def raster(screen, tri, w, h):
    z = np.full((h, w), -1e6, np.float32)
    ids = np.full((h, w), -1, np.int32)
    bc = np.zeros((h, w, 2), np.float32)
    for i in range(len(tri)):
        a, b2, c = screen[tri[i, 0]], screen[tri[i, 1]], screen[tri[i, 2]]
        ux, uy = b2[0] - a[0], b2[1] - a[1]
        vx, vy = c[0] - a[0], c[1] - a[1]
        det = ux * vy - uy * vx
        if abs(det) < 1e-10:
            continue
        y0 = max(0, int(np.floor(min(a[1], b2[1], c[1]))))
        y1 = min(h, int(np.ceil(max(a[1], b2[1], c[1]))) + 1)
        x0 = max(0, int(np.floor(min(a[0], b2[0], c[0]))))
        x1 = min(w, int(np.ceil(max(a[0], b2[0], c[0]))) + 1)
        for y in range(y0, y1):
            for x in range(x0, x1):
                t = ((x - a[0]) * vy - (y - a[1]) * vx) / det
                s = (ux * (y - a[1]) - uy * (x - a[0])) / det
                if t < -1e-5 or s < -1e-5 or t + s > 1.00001:
                    continue
                zz = a[2] + t * (b2[2] - a[2]) + s * (c[2] - a[2])
                if zz > z[y, x]:
                    z[y, x] = zz
                    ids[y, x] = i
                    bc[y, x, 0] = t
                    bc[y, x, 1] = s
    return z, ids, bc

def unit(x):
    x = np.asarray(x, np.float32)
    return x / np.linalg.norm(x)

def interp(data, ids, bc, tri):
    t = tri[ids]
    return data[t[:, 0]] + (data[t[:, 1]] - data[t[:, 0]]) * bc[:, 0:1] + (data[t[:, 2]] - data[t[:, 0]]) * bc[:, 1:2]

def cam(v, direction, w=1024, h=1024):
    f = unit(direction)
    right = unit(np.cross([0, 1, 0], f))
    up = np.cross(f, right)
    axes = np.array([right, -up, f], np.float32).T
    q = v @ axes
    scale = min(w * 0.86 / np.ptp(q[:, 0]), h * 0.86 / np.ptp(q[:, 1]))
    center = (q[:, :2].min(0) + q[:, :2].max(0)) / 2
    off = np.array([w / 2, h / 2], np.float32) - center * scale
    return axes, scale, off

def draw(v, n, uv, tri, tex, direction, name, w=1024, h=1024):
    axes, scale, off = cam(v, direction, w, h)
    q = v @ axes
    qs = q.copy()
    qs[:, :2] = q[:, :2] * scale + off
    z, ids, bc = raster(qs, tri, w, h)
    mask = ids >= 0
    u = interp(uv, ids[mask], bc[mask], tri) * [tex.shape[1] - 1, tex.shape[0] - 1]
    nrm = interp(n, ids[mask], bc[mask], tri)
    light = unit(axes[:, 2] * 0.55 - axes[:, 1] * 0.60 - axes[:, 0] * 0.30)
    out = np.full((h, w, 3), 248, np.uint8)
    ux = np.clip(np.rint(u[:, 0]).astype(int), 0, tex.shape[1] - 1)
    uy = np.clip(np.rint(u[:, 1]).astype(int), 0, tex.shape[0] - 1)
    out[mask] = np.clip(tex[uy, ux].astype(float) * (0.88 + 0.16 * np.maximum(0, nrm @ light)[:, None]), 0, 255).astype(np.uint8)
    Image.fromarray(out).save(D / f'{name}.png')
    return z

VIEWS = {
    'front':    [0.0, 0.08, 1.0],
    'portrait': [0.65, 0.20, 0.76],
    'left':     [1.0, 0.05, 0.0],
    'right':    [-1.0, 0.05, 0.0],
    'back':     [0.0, 0.10, -1.0],
}

if __name__ == '__main__':
    g, blob, v, n, uv, tri, tex = load_glb()
    for name, d in VIEWS.items():
        draw(v, n, uv, tri, tex, d, 'before-' + name)
        print('saved before-' + name + '.png')
