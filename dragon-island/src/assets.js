import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';

const BASE=import.meta.env.BASE_URL+'assets/';

// Loads everything the island needs, reporting a 0..1 progress (weighted by file size).
export async function loadAssets(onProgress=()=>{}){
  const manager=new T.LoadingManager();
  const gltf=new GLTFLoader(manager).setMeshoptDecoder(MeshoptDecoder);
  const tex=new T.TextureLoader(manager);
  const jobs=[];const weights=[];let done=0,total=0;
  const track=(w,p)=>{total+=w;jobs.push(p.then(v=>{done+=w;onProgress(done/total);return v}));return jobs.at(-1)};
  const model=(path,w)=>track(w,gltf.loadAsync(BASE+path));
  const image=(path,w=1)=>track(w,tex.loadAsync(BASE+path));
  const text=(path,w=1)=>track(w,fetch(BASE+path).then(r=>{if(!r.ok)throw Error(path);return r.text()}));

  const out={
    dragon:model('dragons/kochkar-elder.glb',12),
    plateau:model('world/plateau.glb',3),
    tree:model('world/heart-tree.glb',6),
    rock:model('world/rock.glb',1),
    ridge:model('world/ridge.glb',1),
    fork:model('world/fork.glb',1),
    grass:model('world/grass.glb',1),fern:model('world/fern.glb',1),flower:model('world/flower.glb',1),bush:model('world/bush.glb',1),
    moss:image('world/moss.webp',2),slate:image('world/slate.webp',2),
    horizon:image('sky/horizon.webp',3),noise:image('sky/noise.png',1),
    clouds:Promise.all(['03','09','12'].map(k=>image('sky/cloud'+k+'.webp',1))),
    frag:text('sky/sky.frag'),palette:text('sky/palette.json').then(JSON.parse)
  };
  const keys=Object.keys(out),values=await Promise.all(Object.values(out));
  const a=Object.fromEntries(keys.map((k,i)=>[k,values[i]]));
  return {
    dragon:a.dragon,
    sky:{frag:a.frag,palette:a.palette,noise:a.noise,clouds:a.clouds,horizon:a.horizon},
    island:{plateau:a.plateau,tree:a.tree,rock:a.rock,ridge:a.ridge,fork:a.fork,moss:a.moss,slate:a.slate,plants:{grass:a.grass,fern:a.fern,flower:a.flower,bush:a.bush}}
  };
}
export const audioUrl=name=>BASE+'audio/'+name+'.mp3';
