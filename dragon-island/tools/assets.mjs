// Copies the island sources from dragon-tree/art-notes into public/assets,
// compressing meshes (meshopt) and textures (WebP) for phones.
import {NodeIO} from '@gltf-transform/core';
import {ALL_EXTENSIONS} from '@gltf-transform/extensions';
import {dedup,prune,resample,textureCompress,meshopt,weld} from '@gltf-transform/functions';
import {MeshoptEncoder,MeshoptDecoder} from 'meshoptimizer';
import sharp from 'sharp';
import {copyFile,mkdir,stat} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const src=path.resolve(root,'../dragon-tree/art-notes');
const island=path.join(src,'kochkar-island');
const out=path.join(root,'public/assets');
await MeshoptEncoder.ready;await MeshoptDecoder.ready;
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.encoder':MeshoptEncoder,'meshopt.decoder':MeshoptDecoder});

async function model(from,to,size=1024){
  const doc=await io.read(from);
  await doc.transform(
    dedup(),prune({keepAttributes:false}),weld(),resample(),
    meshopt({encoder:MeshoptEncoder,level:'medium'})
  );
  for(const tex of doc.getRoot().listTextures()){
    const img=tex.getImage();if(!img)continue;
    try{
      const buf=await sharp(Buffer.from(img)).resize(size,size,{fit:'inside',withoutEnlargement:true}).webp({quality:86,alphaQuality:90}).toBuffer();
      tex.setImage(new Uint8Array(buf)).setMimeType('image/webp');
    }catch(e){console.warn('  texture kept as is:',tex.getName()||tex.getURI(),e.message)}
  }
  doc.createExtension(doc.getRoot().listExtensionsUsed().find(x=>x.extensionName==='EXT_texture_webp')?.constructor||(await import('@gltf-transform/extensions')).EXTTextureWebP).setRequired(true);
  await mkdir(path.dirname(to),{recursive:true});
  await io.write(to,doc);
  const a=(await stat(from)).size,b=(await stat(to)).size;
  console.log(path.basename(to).padEnd(22),(a/1e6).toFixed(2),'MB ->',(b/1e6).toFixed(2),'MB');
}
async function copy(from,to){await mkdir(path.dirname(to),{recursive:true});await copyFile(from,to)}

const only=process.argv[2];
const jobs={
  dragon:()=>model(path.join(src,'kochkar-motion-1129/Kochkar.glb'),path.join(out,'dragons/kochkar-elder.glb'),2048),
  world:async()=>{
    await model(path.join(island,'plateau.glb'),path.join(out,'world/plateau.glb'),1024);
    await model(path.join(island,'heart-tree.glb'),path.join(out,'world/heart-tree.glb'),1024);
    await model(path.join(island,'rock.glb'),path.join(out,'world/rock.glb'),512);
    await model(path.join(island,'ridge.glb'),path.join(out,'world/ridge.glb'),512);
    await model(path.join(island,'fork.glb'),path.join(out,'world/fork.glb'),512);
    for(const p of ['grass','fern','flower','bush'])await model(path.join(island,'habitat-assets',p+'.gltf'),path.join(out,'world/'+p+'.glb'),512);
    for(const k of ['03','09','12'])await copy(path.join(island,'habitat-assets/cloud'+k+'.webp'),path.join(out,'sky/cloud'+k+'.webp'));
    for(const k of ['horizon','moss','slate'])await copy(path.join(island,k+'.webp'),path.join(out,(k==='horizon'?'sky/':'world/')+k+'.webp'));
  },
  audio:async()=>{
    for(const k of ['roar','grumble','purr'])await copy(path.join(island,'kochkar-'+k+'.mp3'),path.join(out,'audio/'+k+'.mp3'));
    await copy(path.join(island,'kochkar-music.mp3'),path.join(out,'audio/music.mp3'));
  }
};
for(const [name,job] of Object.entries(jobs))if(!only||only===name)await job();
