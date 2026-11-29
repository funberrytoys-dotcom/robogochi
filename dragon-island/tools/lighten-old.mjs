// Re-encodes only the textures inside the old island's GLB files as WebP (same size, same
// geometry, same animation), so the single-file Kochkar page loads several times faster.
import {NodeIO} from '@gltf-transform/core';
import {ALL_EXTENSIONS,EXTTextureWebP} from '@gltf-transform/extensions';
import {prune} from '@gltf-transform/functions';
import sharp from 'sharp';
import {mkdir,stat} from 'node:fs/promises';
import {existsSync,readFileSync} from 'node:fs';
import path from 'node:path';
const island=path.resolve('../dragon-tree/art-notes/kochkar-island'),out=path.join(island,'light');
await mkdir(out,{recursive:true});
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS);
const jobs=[[path.resolve('../dragon-tree/art-notes/kochkar-motion-1129/Kochkar.glb'),'Kochkar.glb'],[path.join(island,'plateau.glb'),'plateau.glb'],[path.join(island,'heart-tree.glb'),'heart-tree.glb'],[path.join(island,'ridge.glb'),'ridge.glb'],[path.join(island,'fork.glb'),'fork.glb'],[path.resolve('art/kochkar-baby/work/baby-rigged.glb'),'baby.glb']];
for(const [from,name] of jobs){
  const doc=await io.read(from);
  if(name==='Kochkar.glb')for(const a of doc.getRoot().listAnimations())a.dispose(); // the island animates the rig in code
  await doc.transform(prune({keepAttributes:true,keepLeaves:true}));
  let any=false;
  // the baby wears the repainted texture (tools/project_texture.py) when it exists
  const repaint=name==='baby.glb'?path.resolve('art/kochkar-baby/projection/baby-albedo.png'):null;
  for(const tex of doc.getRoot().listTextures()){
    if(repaint&&existsSync(repaint)){tex.setImage(new Uint8Array(readFileSync(repaint))).setMimeType('image/png')}
    const img=tex.getImage();if(!img)continue;
    const meta=await sharp(Buffer.from(img)).metadata();
    const buf=await sharp(Buffer.from(img)).webp({quality:90,alphaQuality:95,effort:5}).toBuffer();
    if(buf.length<img.byteLength){tex.setImage(new Uint8Array(buf)).setMimeType('image/webp');any=true}
    console.log('  ',name,tex.getName()||tex.getURI(),meta.width+'x'+meta.height,(img.byteLength/1e3|0)+'KB ->',(Math.min(buf.length,img.byteLength)/1e3|0)+'KB');
  }
  if(any)doc.createExtension(EXTTextureWebP).setRequired(true);
  await io.write(path.join(out,name),doc);
  console.log(name,((await stat(from)).size/1e6).toFixed(2),'->',((await stat(path.join(out,name))).size/1e6).toFixed(2),'MB');
}
