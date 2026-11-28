"""Pack the HyperFrames scene and all media for offline playback."""
import base64
import json
from pathlib import Path
import sys

scene = Path(__file__).resolve().parent
root = scene.parents[1]
motion = scene.parent / 'listik-motion'
target, gsap, rig, atlas, *music = map(Path, sys.argv[1:])

def data_url(file):
    types={'.webp':'image/webp','.png':'image/png','.mp3':'audio/mpeg'}
    return 'data:'+types[file.suffix]+';base64,'+base64.b64encode(file.read_bytes()).decode()

depth = root / 'assets/depth'
names = ['valley','mid','biplanes-green-04','biplanes-green-01','biplanes-spectre-03',
         'biplanes-green-00','biplanes-green-02','biplanes-snow-03','biplanes-storm-02',
         'biplanes-spectre-01','biplanes-lava-04','biplanes-cloud-03','biplanes-cloud-09','biplanes-cloud-12']
scenery={f'assets/depth/{name}.webp':data_url(depth / f'{name}.webp') for name in names}
actors={name:data_url(file) for name,file in {
    'tree':depth/'trunk.webp',
    'rim':root/'assets/ancient-tree/front.webp',
    'baby':motion/'listik-hatchling.png',
    'flutter0':root/'assets/wildlife/0.webp',
    'flutter1':root/'assets/wildlife/1.webp',
    'flutter2':root/'assets/wildlife/3.webp',
    'atlas':atlas,
    'waves':scene/'water-maps/ocean_waves.png',
    'swell':scene/'water-maps/ocean_swell.png'
}.items()}
if music:
    actors['soundtrack']=data_url(music[0])
assets='const sceneScenery='+json.dumps(scenery)+';window.groveAsset=name=>sceneScenery[name]||name;'
assets+='const sunsetAssets='+json.dumps(actors)+';'
sources=[gsap,rig,root/'waterfalls.js',root/'valley-scene.js',motion/'takeoff/rig-renderer.js',root/'listik-passage.js',
         motion/'hatchling.js',scene/'vine-title.js',scene/'sequence.js']
script=(assets+'\n'+'\n'.join(file.read_text(encoding='utf-8') for file in sources)).replace('</script','<\\/script')
license_text=(scene/'water-maps/LICENSE.txt').read_text(encoding='utf-8')
page=(scene/'index.html').read_text(encoding='utf-8')
target.write_text(page.replace('<!-- SUNSET_SCRIPTS -->','<script>'+script+'</script>\n'
    +'<script type="text/plain" id="water-texture-notice">'+license_text+'</script>'
    +'<script type="text/plain" id="sound-notice">Cartoon vocal yawn — Mixkit, SFX 2268, Mixkit Free License.</script>'),encoding='utf-8')
