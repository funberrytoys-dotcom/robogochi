"""Builds the standalone Moon Elder Dragon showcase HTML (dragon-tree/moon/index.html & docs/dragons/moon/index.html)."""
from pathlib import Path
import os, subprocess, json, base64, struct, io
from PIL import Image

here = Path(__file__).resolve().parent
game = here.parents[1]
bp = Path.home() / 'Documents/Playground/Biplanes'
enc = lambda b: base64.b64encode(b).decode()

# Extract original Tripo texture as a compact 1024px JPEG so the user can toggle Before/After LIVE!
orig = (here / 'moon-original.glb').read_bytes()
k = struct.unpack_from('<I', orig, 12)[0]
gj = json.loads(orig[20:20 + k])
blob = orig[28 + k:]
bv = gj['bufferViews'][gj['images'][0]['bufferView']]
raw_im = Image.open(io.BytesIO(blob[bv.get('byteOffset', 0):bv.get('byteOffset', 0) + bv['byteLength']])).convert('RGB')
raw_im.thumbnail((1024, 1024), Image.LANCZOS)
raw_buf = io.BytesIO()
raw_im.save(raw_buf, format='JPEG', quality=86)

data = {
    'moon': enc((here / 'moon-wow.glb').read_bytes()),
    'rawTex': enc(raw_buf.getvalue()),
}
nova = here / 'fx-lunar-nova.webp'
if nova.exists():
    data['nova'] = enc(nova.read_bytes())

bundle = subprocess.check_output(
    [str(bp / 'node_modules/@esbuild/win32-x64/esbuild.exe'), str(here / 'moon-scene.js'), '--bundle', '--minify', '--format=iife'],
    env=dict(os.environ, NODE_PATH=str(bp / 'airship-destruction-review-v1/node_modules'))
).decode('utf-8')

html = (here / 'moon.html').read_text('utf-8') \
    .replace('/*BUNDLE*/', bundle.replace('</script', r'<\/script')) \
    .replace('/*ASSETS*/', json.dumps(data, separators=(',', ':')))

for target in [game / 'moon', game.parent / 'docs/dragons/moon']:
    target.mkdir(parents=True, exist_ok=True)
    (target / 'index.html').write_text(html, 'utf-8')
print('Moon Standalone MB:', round(len(html) / 1e6, 2))
