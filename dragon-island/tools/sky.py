"""Converts the Godot sky shader + palettes (kochkar-island/sky-source) into WebGL assets."""
from pathlib import Path
import re, json, io
import numpy as np
from scipy.ndimage import gaussian_filter, distance_transform_edt
from PIL import Image
root=Path(__file__).resolve().parents[1]
src=root.parent/'dragon-tree/art-notes/kochkar-island/sky-source'
out=root/'public/assets/sky'; out.mkdir(parents=True,exist_ok=True)
shader=(src/'dynamic_sky.gdshader').read_text('utf-8')
uniforms=[f'uniform {t} {k};' for t,k in re.findall(r'^uniform (\w+) (\w+)',shader,re.M)]
body=shader[shader.index('vec2 hash22'):].replace('void sky()','void main()').replace('EYEDIR','vDir').replace('smoothstep(0.0, -0.25, y)','smoothstep(0.0, 0.25, -y)').replace('COLOR = col;','''if (y < 0.0) {
      vec2 lowerUV=dir.xz/(0.3-y)*0.37 + cloud_drift*0.6;
      float depth=sample_cumulus(lowerUV,cloud_morph);
      vec3 bank=mix(cloud_shadow_col*0.75, mix(cloud_shadow_col,cloud_lit_col,0.65),smoothstep(0.33,0.73,depth));
      col=mix(col,bank, smoothstep(0.01,0.23,-y)*0.87);
    }
    gl_FragColor=vec4(col,1.);
    #include <colorspace_fragment>
''')
body=body.replace('sample_sky_gradient(max(y, 0.0))','sample_sky_gradient(pow(max(y,0.0),0.58))')
(out/'sky.frag').write_text('\n'.join(uniforms)+'\nuniform float TIME; varying vec3 vDir; const float PI=3.14159265;const float TAU=6.28318531;\n'+body,'utf-8')
weather=(src/'courtyard_weather.gd').read_text('utf-8')
raw=weather.split('const SKY_KEYS := [')[1].split('\n]')[0]
pal=[json.loads(re.sub(r'Color\("(#[0-9a-fA-F]+)"\)',r'"\1"',p).replace(',\n\t}','\n}')) for p in re.findall(r'\{[^{}]+\}',raw)]
(out/'palette.json').write_text(json.dumps(pal),'utf-8')
rng=np.random.default_rng(1983)
def smooth(k):
    n=gaussian_filter(rng.normal(size=(256,256)),k,mode='wrap');return np.clip(.5+.20*n/n.std(),0,1)
r=.73*smooth(9)+.19*smooth(4)+.08*smooth(1)
seed=np.ones((256,256));seed[rng.integers(0,256,130),rng.integers(0,256,130)]=0
dist=distance_transform_edt(np.tile(seed,(3,3)))[256:512,256:512]
g=.45*r+.55*(1-np.clip(dist/25,0,1));b=smooth(4)
Image.fromarray((np.dstack((r,g,b,r*.65+b*.35))*255).astype('uint8')).save(out/'noise.png')
print('sky ok',len(pal),'palette keys')
