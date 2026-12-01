"""Build the standalone local scene and its Pages distribution."""
from pathlib import Path
import os, subprocess, re, struct, json, base64, io
import numpy as np
from scipy.ndimage import gaussian_filter, distance_transform_edt
from PIL import Image
here=Path(__file__).resolve().parent
game=here.parents[1]
bp=Path.home()/'Documents/Playground/Biplanes'
sky=game.parents[1]/'borodino/game/nestor/lab/sky'
def encode(data): return base64.b64encode(data).decode()
def light(path):
    # Same model with WebP textures (dragon-island/tools/lighten-old.mjs), if it has been made.
    alt=here/'light'/path.name
    return alt if alt.exists() else path
def compact(file):
    buf=file.read_bytes()
    n=struct.unpack_from('<I',buf,12)[0]
    j=json.loads(buf[20:20+n])
    raw=buf[28+n:]
    result=bytearray()
    pics={a['bufferView']:a for a in j.get('images',[])}
    for i,v in enumerate(j['bufferViews']):
        start=v.get('byteOffset',0)
        data=raw[start:start+v['byteLength']]
        if i in pics:
            im=Image.open(io.BytesIO(data)).convert('RGBA')
            im.thumbnail((768,768))
            alpha=im.getchannel('A')
            out=io.BytesIO()
            if alpha.getextrema()[0]<250:
                im=im.quantize(256,method=Image.Quantize.FASTOCTREE)
                im.save(out,format='PNG',optimize=True);mime='image/png'
            else:
                im.convert('RGB').save(out,format='JPEG',quality=88);mime='image/jpeg'
            data=out.getvalue();pics[i]['mimeType']=mime
        v['byteOffset']=len(result);v['byteLength']=len(data)
        result+=data;result+=bytes(-len(result)%4)
    j['buffers'][0]['byteLength']=len(result)
    jb=json.dumps(j,separators=(',',':')).encode();jb+=b' '*(-len(jb)%4)
    return struct.pack('<III',0x46546c67,2,28+len(jb)+len(result))+struct.pack('<II',len(jb),0x4e4f534a)+jb+struct.pack('<II',len(result),0x004e4942)+result
shader=(sky/'dynamic_sky.gdshader').read_text('utf-8')
uniforms=[]
for typ,key in re.findall(r'^uniform (\w+) (\w+)',shader,re.M):uniforms.append(f'uniform {typ} {key};')
body=shader[shader.index('vec2 hash22'):].replace('void sky()', 'void main()').replace('EYEDIR','vDir').replace('smoothstep(0.0, -0.25, y)','smoothstep(0.0, 0.25, -y)').replace('COLOR = col;', '''if (y < 0.0) {
      vec2 lowerUV=dir.xz/(0.3-y)*0.37 + cloud_drift*0.6;
      float depth=sample_cumulus(lowerUV,cloud_morph);
      vec3 bank=mix(cloud_shadow_col,cloud_lit_col,smoothstep(0.33,0.73,depth));
      col=mix(col,bank, smoothstep(0.01,0.27,-y)*0.68);
    }
    gl_FragColor=vec4(col,1.);
    #include <colorspace_fragment>
''')
body=body.replace('sample_sky_gradient(max(y, 0.0))','sample_sky_gradient(pow(max(y,0.0),0.58))')
body=body.replace('vec3 bank=mix(cloud_shadow_col,cloud_lit_col,smoothstep(0.33,0.73,depth));','vec3 bank=mix(cloud_shadow_col*0.75, mix(cloud_shadow_col,cloud_lit_col,0.65),smoothstep(0.33,0.73,depth));')
body=body.replace('smoothstep(0.01,0.27,-y)*0.68','smoothstep(0.01,0.23,-y)*0.87')
frag='\n'.join(uniforms)+'\nuniform float TIME; varying vec3 vDir; const float PI=3.14159265;const float TAU=6.28318531;\n'+body
weather=(sky/'courtyard_weather.gd').read_text('utf-8')
raw=weather.split('const SKY_KEYS := [')[1].split('\n]')[0]
pal=[json.loads(re.sub(r'Color\("(#[0-9a-fA-F]+)"\)',r'"\1"',p).replace(',\n\t}', '\n}')) for p in re.findall(r'\{[^{}]+\}',raw)]
rng=np.random.default_rng(1983)
N=384
def smooth(k):
    n=gaussian_filter(rng.normal(size=(N,N)),k,mode='wrap')
    return np.clip(.5+.20*n/n.std(),0,1)
r=.68*smooth(13)+.21*smooth(5.5)+.08*smooth(2.0)+.03*smooth(.8)
seed=np.ones((N,N));seed[rng.integers(0,N,240),rng.integers(0,N,240)]=0
dist=distance_transform_edt(np.tile(seed,(3,3)))[N:2*N,N:2*N]
g=.45*r+.55*(1-np.clip(dist/34,0,1));b=smooth(5.5)
noise=Image.fromarray((np.dstack((r,g,b,r*.65+b*.35))*255).astype('uint8'))
out=io.BytesIO();noise.save(out,format='PNG')
data={'shader':frag,'pal':pal,'noise':encode(out.getvalue()),'dragon':encode(light(here.parent/'kochkar-motion-1129/Kochkar.glb').read_bytes()),'plateau':encode(light(here/'plateau.glb').read_bytes())}
data['rock']=encode(compact(here/'rock.glb'))
kit=bp/'.3dwork/kit/megakit'
def pack_kit(name):
    source=json.loads((kit/(name+'.gltf')).read_text())
    for buf in source['buffers']:
        buf['uri']='data:application/octet-stream;base64,'+encode((kit/buf['uri']).read_bytes())
    for pic in source.get('images',[]):
        im=Image.open(kit/pic['uri']).convert('RGBA');im.thumbnail((600,600))
        out=io.BytesIO()
        if im.getchannel('A').getextrema()[0]<250:
            im.quantize(256,method=Image.Quantize.FASTOCTREE).save(out,'PNG');mime='image/png'
        else:
            im.convert('RGB').save(out,'JPEG',quality=86);mime='image/jpeg'
        pic['mimeType']=mime;pic['uri']='data:'+mime+';base64,'+encode(out.getvalue())
    return encode(json.dumps(source,separators=(',',':')).encode())
for key,name in [('grass','Grass_Common_Short'),('fern','Fern_1'),('flower','Flower_4_Group'),('bush','Bush_Common_Flowers')]:
    data[key]=pack_kit(name)
data['elderTree']=encode(light(here/'heart-tree.glb').read_bytes())
if (here/'light'/'baby.glb').exists():
    data['baby']=encode((here/'light'/'baby.glb').read_bytes())   # baby Kochkar, rigged with the elder's bone names
moon_glb=here.parent/'moon-elder'/'moon-wow.glb'
if moon_glb.exists():
    data['moon']=encode(moon_glb.read_bytes())   # neighboring Moon Elder Dragon (2K WoW texture + 102 bones)
for key in ('ridge','fork'):
    data[key]=encode((here/(key+'.glb')).read_bytes())
for key in ('horizon','moss','slate'):
    data[key]=encode((here/(key+'.webp')).read_bytes())
for key in ['03','09','12']:
    image=bp/f'apps/web/public/assets/clouds-3d/cloud_{key}.webp'
    data['cloud'+key]=encode(image.read_bytes())
for key in ('fx-fireball','fx-fireburst','fx-flamethrower'):
    fp=here/'light'/(key+'.webp')
    if fp.exists():
        data[key]=encode(fp.read_bytes())
for key in ('lighthouse','pier','flag','lantern','tent','arch','chest','statue','eagle','tower','crystal'):
    fp=here/'light'/f'decor-{key}.glb'
    if fp.exists():
        data['decor_'+key]=encode(fp.read_bytes())
if (here/'light'/'island-spire.glb').exists():
    data['island_spire']=encode((here/'light'/'island-spire.glb').read_bytes())
for key in ['roar','grumble','purr']:
    data[key]=encode((here/('kochkar-'+key+'.mp3')).read_bytes())
for f in sorted((here/'baby-voice').glob('baby-*.mp3')):
    data[f.stem]=encode(f.read_bytes())   # baby Kochkar's voice (ElevenLabs sound effects)
bgm=here/'kochkar-music.mp3'
if bgm.exists():
    data['bgm']=encode(bgm.read_bytes())
bundle=subprocess.check_output([str(bp/'node_modules/@esbuild/win32-x64/esbuild.exe'),str(here/'island.js'),'--bundle','--minify','--format=iife','--legal-comments=inline'],env=dict(os.environ,NODE_PATH=str(bp/'airship-destruction-review-v1/node_modules'))).decode()
html=(here/'scene.html').read_text('utf-8').replace('/*BUNDLE*/',bundle.replace('</script','<\\/script')).replace('/*ASSETS*/',json.dumps(data,separators=(',',':')))
notice=(game/'island/THREE-LICENSE.txt').read_text('utf-8')+'\n\n'+(game/'assets/audio-soft/CREDITS.txt').read_text('utf-8')
html=html.replace('</body>','<script type="text/plain" id="credits">'+notice+'</script></body>')
for target in [game/'kochkar',game.parent/'docs/dragons/kochkar']:
    target.mkdir(exist_ok=True,parents=True)
    (target/'index.html').write_text(html,'utf-8')
print('Standalone MB:',round(len(html)/1e6,2))
