"""Bundle the rig and local artwork into a double-clickable offline preview."""
import base64
import json
from pathlib import Path
import sys

folder=Path(__file__).resolve().parent
work=Path(sys.argv[1])
assets={name:base64.b64encode(path.read_bytes()).decode() for name,path in {
    'atlas':work/'atlas.webp','perch':work/'perch.webp',
    'valley':folder.parents[2]/'assets/depth/valley.webp'}.items()}
markup='''<!doctype html><html lang="ru"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Листик · Полёт</title>
<style>*{box-sizing:border-box}body{margin:0;min-height:100svh;background:#142a2a;color:#edf4e7;display:grid;place-items:center;font:16px system-ui}main{width:min(100%,1200px)}canvas{width:100%;height:auto;display:block;touch-action:none;user-select:none}canvas[data-can-grab]{cursor:grab}canvas[data-grabbing]{cursor:grabbing}footer{display:flex;gap:12px;align-items:center;justify-content:space-between;padding:14px 20px}button{font:600 16px system-ui;padding:10px 22px;border:0;border-radius:99px;color:#18362c;background:#e3eab8;cursor:pointer;flex:none}button:disabled{opacity:.65;cursor:default}</style>
<main><canvas width="1200" height="720" aria-label="Листик. Возьмитесь за его корпус, чтобы поднять."></canvas><footer><output aria-live="polite">Загрузка…</output><button disabled>Взлететь</button></footer></main>'''
scripts=["const pictures="+json.dumps(assets)+";",(work/'preview-rig.js').read_text('utf-8'),
         (folder.parents[2]/'waterfalls.js').read_text('utf-8'),
         (folder/'rig-renderer.js').read_text('utf-8'),(folder/'grab.js').read_text('utf-8'),(folder/'player.js').read_text('utf-8')]
(folder/'Listik-Takeoff-v4.html').write_text(markup+'<script>'+'\n'.join(scripts)+'</script></html>',encoding='utf-8')
