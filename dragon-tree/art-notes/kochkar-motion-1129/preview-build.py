from pathlib import Path
import base64,subprocess,os
D=Path(__file__).resolve().parent;bp=Path.home()/'Documents/Playground/Biplanes';dep=bp/'airship-destruction-review-v1/node_modules';env=dict(os.environ,NODE_PATH=str(dep))
bundle=subprocess.check_output([str(bp/'node_modules/@esbuild/win32-x64/esbuild.exe'),str(D/'viewer.js'),'--bundle','--minify','--format=iife','--legal-comments=inline'],env=env).decode()
def enc(f):return base64.b64encode(f.read_bytes()).decode()
html="""<!doctype html><html lang=ru><meta charset=utf-8><meta name=viewport content="width=device-width, initial-scale=1"><title>Кочкарь · Проба движения</title><style>*{box-sizing:border-box}body{margin:0;color:#ffedce;background:radial-gradient(ellipse at 58% 34%,#49514e,#232b29 63%,#151c1b);font:16px system-ui;height:100dvh;display:grid;grid-template-rows:auto minmax(0,1fr) auto}header{padding:18px 5vw 0;display:flex;align-items:baseline;gap:16px}h1{font:normal clamp(26px,5vw,48px) Georgia;margin:0}#status{color:#d6c5a1}canvas{width:100%;height:100%;touch-action:none}nav{display:flex;gap:8px;flex-wrap:wrap;justify-content:center;padding:6px 10px 18px}button{background:#38433c;color:#f8ead1;border:1px solid #8a8873;border-radius:20px;font:inherit;padding:8px 14px;cursor:pointer}button[aria-pressed=true]{background:#e7b56f;color:#29241c}</style><header><h1>Кочкарь</h1><span id="status">Загрузка…</span></header><canvas></canvas><nav></nav>"""
html+='<audio src="data:audio/mpeg;base64,'+enc(D.parent.parent/'assets/audio-soft/dragon-growl.mp3')+'"></audio><script id="glb" type="application/octet-stream">'+enc(D/'Kochkar.glb')+'</script><script>'+bundle.replace('</script','<\\/script')+'</script></html>'
(D/'Кочкарь — посмотреть.html').write_text(html,encoding='utf-8')

