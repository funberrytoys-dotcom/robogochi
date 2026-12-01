import * as T from 'three';
import {skyLife} from './sky-life.js';
export async function dressIsland(scene,plateau,plants,treePos,surface,data,otherIslands,isMobile=false){
 let seed=19352;const random=()=>((seed=(1664525*seed+1013904223)>>>0)/4294967296);
 const shade=new T.Color();
 const loader=new T.TextureLoader(),[moss,slate]=await Promise.all(['moss','slate'].map(k=>loader.loadAsync('data:image/webp;base64,'+data[k])));
 for(const map of [moss,slate]){map.wrapS=map.wrapT=T.MirroredRepeatWrapping;map.colorSpace=T.SRGBColorSpace;map.anisotropy=isMobile?2:8}
 const rainWet={value:0},windU={value:0.55},foliageTime={value:0};
 plateau.traverse(o=>{if(!o.isMesh)return;
   const m=o.material;m.roughness=.96;m.metalness=0;o.receiveShadow=true;
   m.onBeforeCompile=s=>{
     s.vertexShader='varying vec3 terrainPoint;\n'+s.vertexShader.replace('#include <worldpos_vertex>','#include <worldpos_vertex>\nterrainPoint=(modelMatrix*vec4(transformed,1.)).xyz;');
     s.uniforms.mossTile={value:moss};s.uniforms.slateTile={value:slate};s.uniforms.rainWet=rainWet;
     s.fragmentShader='uniform sampler2D mossTile;uniform sampler2D slateTile;uniform float rainWet;varying vec3 terrainPoint;\n'+s.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
       vec3 q=terrainPoint;
       float wall=smoothstep(.18,.95,-q.y);
       float fissure=sin(q.y*10.0+q.x*1.6+sin(q.z*2.2)+0.47*sin(q.z*8.1+q.x*4.2));
       float grit=sin(q.x*51.+q.z*19.)*sin(q.y*37.+q.z*43.);
       vec3 mineral=mix(vec3(.058,.083,.132),vec3(.24,.186,.16),.49+.29*sin(q.y*1.5+q.z)+.16*fissure);
       mineral+=vec3(.06,.06,.064)*smoothstep(.86,.99,fissure);
       float grassPatch=.5+.5*sin(q.x*2.+sin(q.z*2.))*sin(q.z*2.8+q.x*.3);
       diffuseColor.rgb=mix(diffuseColor.rgb*mix(vec3(.57,.85,.68),vec3(.98,.95,.76),grassPatch),mineral,wall*.77);
       diffuseColor.rgb*=1.+.055*grit;
       vec3 lichen=texture2D(mossTile,q.xz*.36+vec2(.4,.68)).rgb;
       vec3 cliffX=texture2D(slateTile,vec2(q.z*.36,q.y*.34)).rgb;
       vec3 cliffZ=texture2D(slateTile,vec2(q.x*.36,q.y*.34+.34)).rgb;
       vec3 N=normalize(cross(dFdx(q),dFdy(q)));
       vec3 cliff=mix(cliffZ,cliffX,smoothstep(.18,.83,abs(N.x)));
       vec3 stone=mix(lichen*1.44,cliff*vec3(1.22,1.29,1.41),smoothstep(.13,.59,-q.y));
       diffuseColor.rgb=mix(diffuseColor.rgb,stone,.87);
       diffuseColor.rgb*=1.-.18*rainWet;
     `).replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
       roughnessFactor=mix(roughnessFactor,.34,rainWet*smoothstep(-.5,.15,terrainPoint.y));
     `);
   };
 });
 // Groups of plants leave the animal's habitual walking circuit bare, now swaying organically in the wind!
 const clusters=[];
 for(let i=0;i<58;i++){let x=(random()-.5)*8.3,z=(random()-.5)*6.8;if(Math.hypot(x*.78,z)<1.5)continue;
   if(surface(x,z)>-.40)clusters.push([x,z]);}
 clusters.push([treePos.x,treePos.y],[treePos.x+.5,treePos.y+.2]);
 function scatter(gltf,count,maxHeight){
   const proto=gltf.scene;proto.updateMatrixWorld(true);
   const box=new T.Box3().setFromObject(proto),size=box.getSize(new T.Vector3()),center=box.getCenter(new T.Vector3());
   const shift=new T.Matrix4().makeTranslation(-center.x,-box.min.y,-center.z),sites=[],d=new T.Object3D();
   for(let i=0;i<count;i++){let [cx,cz]=clusters[i%clusters.length],x=cx+(random()-.5)*.96,z=cz+(random()-.5)*.93,h=surface(x,z);
     if(h<-.38)continue;d.position.set(x,h-.025,z);d.rotation.y=random()*6.28;d.scale.setScalar(maxHeight*(.38+.68*random())/size.y);d.updateMatrix();sites.push(d.matrix.clone());}
   proto.traverse(mesh=>{if(!mesh.isMesh)return;
     const mat=mesh.material.clone();
     mat.roughness=.92;mat.alphaTest=.48;mat.transparent=false;mat.side=T.DoubleSide;mat.metalness=0;
     mat.onBeforeCompile=s=>{
       s.uniforms.uTime=foliageTime;s.uniforms.uWind=windU;
       s.vertexShader='uniform float uTime;uniform float uWind;\n'+s.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
         vec3 iPos=vec3(instanceMatrix[3][0],instanceMatrix[3][1],instanceMatrix[3][2]);
         float bend=max(0.,position.y);
         float gust=sin(uTime*(1.9+uWind*.9)+iPos.x*1.3+iPos.z*.9)+.45*sin(uTime*3.6+iPos.z*2.1);
         transformed.x+=gust*bend*uWind*.095;
         transformed.z+=cos(uTime*1.6+iPos.x*1.7)*bend*uWind*.055;
       `);
     };
     const inst=new T.InstancedMesh(mesh.geometry,mat,sites.length);
     for(let i=0;i<sites.length;i++){inst.setMatrixAt(i,sites[i].clone().multiply(shift).multiply(mesh.matrixWorld));inst.setColorAt(i,shade.setRGB(.75+random()*.22,.78+random()*.18,.69+random()*.23))}
     inst.receiveShadow=true;scene.add(inst);
   });
 }
 scatter(plants[0],isMobile?86:140,.31);scatter(plants[1],isMobile?36:56,.53);scatter(plants[2],isMobile?36:58,.35);
 scatter(plants[3],isMobile?9:14,.68);
 // Rock needles and other islets emerge through cloud gaps in the middle distance (low-poly only to save GPU!).
 const outcrops=[[-8.4,2.05,15,.41],[6.5,2.65,14,.53],[3.95,4.25,21,.20],[-4.2,3.0,24,.27],[14.5,-.9,19,.51],[-16,-.6,19,.66]];
 const islets=[],forms=[otherIslands[0],otherIslands[1]];
 const isletCount=isMobile?8:11;
 for(let i=0;i<isletCount;i++){
   const a=i*2.40+.5,r=18+i%3*5,far=forms[i%forms.length].clone(true);
   let s;
   if(i<outcrops.length){const [x,y,z,scale]=outcrops[i];s=scale;far.position.set(.77*x-.63*z,y,-.63*x-.77*z);}
   else{s=.26+(i%4)*.1;far.position.set(Math.sin(a)*r,.3+i%3*1.45,Math.cos(a)*r);}
   far.rotation.y=a;far.scale.multiply(new T.Vector3(s,s*(1.15+i%3*.3),s*.78));
   far.traverse(n=>{if(n.isMesh){const orig=n.material;n.material=new T.MeshStandardMaterial({map:orig.map,color:orig.map?0xc5c7d0:orig.color,roughness:1,emissive:0x444960,emissiveIntensity:.45});n.receiveShadow=false;}});
   scene.add(far);islets.push(far);
 }
 const moveFallsAndFlock=skyLife(scene,islets);
 // Dual-layer atmospheric particles: golden heart embers + twilight fireflies!
 const count=isMobile?42:68,coords=new Float32Array(count*3),kinds=new Float32Array(count),origin=[];
 for(let i=0;i<count;i++){
   const heartEmber=i<24;kinds[i]=heartEmber?1:0;
   if(heartEmber) origin.push([treePos.x+(random()-.5)*2.2,.6+random()*2.8,treePos.y+(random()-.5)*2.2,random()*7]);
   else origin.push([(random()-.5)*9.5,.25+random()*2.7,(random()-.5)*7.0,random()*7]);
 }
 const geo=new T.BufferGeometry();geo.setAttribute('position',new T.BufferAttribute(coords,3));geo.setAttribute('aKind',new T.BufferAttribute(kinds,1));
 const nightBoost={value:0};
 const motes=new T.Points(geo,new T.ShaderMaterial({transparent:true,depthWrite:false,blending:T.AdditiveBlending,uniforms:{t:{value:0},night:nightBoost},
   vertexShader:`attribute float aKind;uniform float t;uniform float night;varying float fade;varying float vKind;void main(){vKind=aKind;vec4 v=modelViewMatrix*vec4(position,1.);float pulse=.18+.82*pow(.5+.5*sin(t*(1.4+aKind*.7)+position.x*2.4+position.z*1.7),2.);fade=pulse*(.75+.65*night);gl_Position=projectionMatrix*v;gl_PointSize=clamp((28.+aKind*10.)/-v.z,2.0,9.5);}`,
   fragmentShader:`varying float fade;varying float vKind;void main(){float d=length(gl_PointCoord-.5);float core=1.-smoothstep(.04,.5,d);vec3 col=mix(vec3(.88,.98,.66),vec3(1.,.74,.30),vKind);gl_FragColor=vec4(col,core*core*fade);}`}));
 motes.frustumCulled=false;scene.add(motes);
 return (t,skyState)=>{
   foliageTime.value=t;
   if(skyState){
     windU.value=skyState.wind??.55;
     rainWet.value=skyState.wet??0;
     const h=skyState.hour??19;
     nightBoost.value=(h>19.5||h<6.2)?1:0.25;
   }
   moveFallsAndFlock(t,skyState);
   for(let i=0;i<count;i++){
     const [x,y,z,k]=origin[i];
     if(kinds[i]>.5){
       const rise=((t*.26+k)%2.8);
       coords[3*i]=x+.32*Math.sin(t*.7+k);coords[3*i+1]=.5+rise;coords[3*i+2]=z+.28*Math.cos(t*.55+k);
     } else {
       coords[3*i]=x+.30*Math.sin(t*.28+k);coords[3*i+1]=y+.22*Math.sin(t*.65+k);coords[3*i+2]=z+.24*Math.cos(t*.38+k);
     }
   }
   geo.attributes.position.needsUpdate=true;motes.material.uniforms.t.value=t;
 };
}
