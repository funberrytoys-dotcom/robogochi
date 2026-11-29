import * as T from 'three';
import {skyLife} from './sky-life.js';
import {heartwood} from './heart-tree.js';
import {islandNavigation} from './navigation.js';

// Wraps a model in a group, centres it on X/Z and puts its top (or bottom) at y=0, then scales.
export function sized(node,size,axis,ground){
  const group=new T.Group();group.add(node);
  const box=new T.Box3().setFromObject(node),extent=box.getSize(new T.Vector3()),center=box.getCenter(new T.Vector3());
  node.position.sub(new T.Vector3(center.x,ground?box.min.y:box.max.y,center.z));
  group.scale.setScalar(size/extent[axis]);
  return group;
}

export const TREE_POS=new T.Vector2(-2.55,.10);

export function buildIsland(scene,assets,{isMobile=false}={}){
  const {plateau:land,tree:treeModel,rock:rockModel,ridge,fork,plants,moss,slate}=assets;
  const plateau=sized(land.scene,10,'x',false);scene.add(plateau);scene.updateMatrixWorld(true);
  const ray=new T.Raycaster(),down=new T.Vector3(0,-1,0),probe=new T.Vector3();
  const surface=(x,z)=>{ray.set(probe.set(x,6,z),down);return ray.intersectObject(plateau,true)[0]?.point.y??-8};

  // Ground material: painted moss on top, slate on the cliffs (true three-axis projection so the
  // underside and slanted walls no longer smear into vertical stripes).
  for(const map of [moss,slate]){map.wrapS=map.wrapT=T.MirroredRepeatWrapping;map.colorSpace=T.SRGBColorSpace;map.anisotropy=isMobile?2:8}
  const rainWet={value:0};
  plateau.traverse(o=>{if(!o.isMesh)return;
    const m=o.material;m.roughness=.96;m.metalness=0;o.receiveShadow=true;
    m.onBeforeCompile=s=>{
      s.vertexShader='varying vec3 terrainPoint;\n'+s.vertexShader.replace('#include <worldpos_vertex>','#include <worldpos_vertex>\nterrainPoint=(modelMatrix*vec4(transformed,1.)).xyz;');
      s.uniforms.mossTile={value:moss};s.uniforms.slateTile={value:slate};s.uniforms.rainWet=rainWet;
      s.fragmentShader='uniform sampler2D mossTile;uniform sampler2D slateTile;uniform float rainWet;varying vec3 terrainPoint;\n'+s.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
        vec3 q=terrainPoint;
        vec3 N=normalize(cross(dFdx(q),dFdy(q)));
        vec3 w=pow(abs(N),vec3(4.));w/=(w.x+w.y+w.z+1e-4);
        vec3 cliff=texture2D(slateTile,vec2(q.z*.36,q.y*.34)).rgb*w.x
                  +texture2D(slateTile,vec2(q.x*.36,q.z*.36+.5)).rgb*w.y
                  +texture2D(slateTile,vec2(q.x*.36,q.y*.34+.34)).rgb*w.z;
        float grassPatch=.5+.5*sin(q.x*2.+sin(q.z*2.))*sin(q.z*2.8+q.x*.3);
        vec3 meadow=texture2D(mossTile,q.xz*.36+vec2(.4,.68)).rgb*1.5*mix(vec3(.86,1.08,.80),vec3(1.10,1.06,.82),grassPatch);
        float wall=smoothstep(.10,.55,-q.y)*smoothstep(.15,.6,1.-max(N.y,0.));
        diffuseColor.rgb=mix(meadow,cliff*vec3(1.18,1.22,1.32),wall);
        diffuseColor.rgb*=1.-.18*rainWet;
      `).replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
        roughnessFactor=mix(roughnessFactor,.34,rainWet*smoothstep(-.5,.15,terrainPoint.y));
      `);
    };
  });

  const tree=sized(treeModel.scene,3.65,'y',true);
  tree.position.set(TREE_POS.x,surface(TREE_POS.x,TREE_POS.y)-.04,TREE_POS.y);
  tree.rotation.y=.91;
  const heart=heartwood(tree,treeModel.scene);
  scene.add(tree);

  const rock=sized(rockModel.scene,1.15,'x',true);
  const obstacles=[{object:tree,radius:.58}];
  for(const [x,z,scale,angle] of [[-2.1,-1.25,1.2,.5],[-2.65,-.6,.62,2.2],[2.36,-.96,.95,1],[2.66,-.64,.45,4],[-1.85,1.25,.41,2],[1.75,1.15,.48,1.9]]){
    const r=rock.clone(true);r.scale.multiplyScalar(scale);r.rotation.y=angle;r.position.set(x,surface(x,z)-.055,z);
    r.traverse(n=>{if(n.isMesh){n.castShadow=n.receiveShadow=true}});
    scene.add(r);obstacles.push({object:r});
  }
  scene.updateMatrixWorld(true);

  // Plants: instanced, swaying in the wind; they leave the dragon's walking circle bare.
  let seed=19352;const random=()=>((seed=(1664525*seed+1013904223)>>>0)/4294967296);
  const shade=new T.Color(),windU={value:.55},foliageTime={value:0};
  const clusters=[];
  for(let i=0;i<58;i++){const x=(random()-.5)*8.3,z=(random()-.5)*6.8;if(Math.hypot(x*.7,z)<1.9)continue;if(surface(x,z)>-.40)clusters.push([x,z])}
  clusters.push([TREE_POS.x,TREE_POS.y],[TREE_POS.x+.5,TREE_POS.y+.2]);
  function scatter(gltf,count,maxHeight){
    const proto=gltf.scene;proto.updateMatrixWorld(true);
    const box=new T.Box3().setFromObject(proto),size=box.getSize(new T.Vector3()),center=box.getCenter(new T.Vector3());
    const shift=new T.Matrix4().makeTranslation(-center.x,-box.min.y,-center.z),sites=[],d=new T.Object3D();
    for(let i=0;i<count;i++){const [cx,cz]=clusters[i%clusters.length],x=cx+(random()-.5)*.96,z=cz+(random()-.5)*.93,h=surface(x,z);
      if(h<-.38)continue;d.position.set(x,h-.025,z);d.rotation.y=random()*6.28;d.scale.setScalar(maxHeight*(.38+.68*random())/size.y);d.updateMatrix();sites.push(d.matrix.clone())}
    proto.traverse(mesh=>{if(!mesh.isMesh)return;
      const mat=mesh.material.clone();mat.roughness=.92;mat.alphaTest=.48;mat.transparent=false;mat.side=T.DoubleSide;mat.metalness=0;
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
      for(let i=0;i<sites.length;i++){inst.setMatrixAt(i,sites[i].clone().multiply(shift).multiply(mesh.matrixWorld));inst.setColorAt(i,shade.setRGB(.80+random()*.22,.84+random()*.18,.72+random()*.23))}
      inst.receiveShadow=true;scene.add(inst);
    });
  }
  scatter(plants.grass,isMobile?86:140,.26);scatter(plants.fern,isMobile?30:46,.34);scatter(plants.flower,isMobile?44:70,.30);scatter(plants.bush,isMobile?8:12,.55);

  // Distant islets peeking through the clouds (low-poly, unlit-ish).
  const forms=[sized(ridge.scene,10,'x',false),sized(fork.scene,10,'x',false)];
  const outcrops=[[-8.4,2.05,15,.41],[6.5,2.65,14,.53],[3.95,4.25,21,.20],[-4.2,3.0,24,.27],[14.5,-.9,19,.51],[-16,-.6,19,.66]];
  const islets=[];
  for(let i=0;i<(isMobile?8:11);i++){
    const a=i*2.40+.5,r=18+i%3*5,far=forms[i%forms.length].clone(true);let s;
    if(i<outcrops.length){const [x,y,z,scale]=outcrops[i];s=scale;far.position.set(.77*x-.63*z,y,-.63*x-.77*z)}
    else{s=.26+(i%4)*.1;far.position.set(Math.sin(a)*r,.3+i%3*1.45,Math.cos(a)*r)}
    far.rotation.y=a;far.scale.multiply(new T.Vector3(s,s*(1.15+i%3*.3),s*.78));
    far.traverse(n=>{if(n.isMesh){const orig=n.material;n.material=new T.MeshStandardMaterial({map:orig.map,color:orig.map?0xc5c7d0:orig.color,roughness:1,emissive:0x444960,emissiveIntensity:.45})}});
    scene.add(far);islets.push(far);
  }
  const moveSkyLife=skyLife(scene,islets);

  // Heart embers near the tree + fireflies over the meadow.
  const count=isMobile?42:68,coords=new Float32Array(count*3),kinds=new Float32Array(count),origin=[];
  for(let i=0;i<count;i++){
    const ember=i<24;kinds[i]=ember?1:0;
    origin.push(ember?[TREE_POS.x+(random()-.5)*2.2,.6+random()*2.8,TREE_POS.y+(random()-.5)*2.2,random()*7]:[(random()-.5)*9.5,.25+random()*2.7,(random()-.5)*7.0,random()*7]);
  }
  const mg=new T.BufferGeometry();mg.setAttribute('position',new T.BufferAttribute(coords,3));mg.setAttribute('aKind',new T.BufferAttribute(kinds,1));
  const nightBoost={value:0};
  const motes=new T.Points(mg,new T.ShaderMaterial({transparent:true,depthWrite:false,blending:T.AdditiveBlending,uniforms:{t:{value:0},night:nightBoost},
    vertexShader:`attribute float aKind;uniform float t;uniform float night;varying float fade;varying float vKind;void main(){vKind=aKind;vec4 v=modelViewMatrix*vec4(position,1.);float pulse=.18+.82*pow(.5+.5*sin(t*(1.4+aKind*.7)+position.x*2.4+position.z*1.7),2.);fade=pulse*(.55+.65*night);gl_Position=projectionMatrix*v;gl_PointSize=clamp((28.+aKind*10.)/-v.z,2.0,9.5);}`,
    fragmentShader:`varying float fade;varying float vKind;void main(){float d=length(gl_PointCoord-.5);float core=1.-smoothstep(.04,.5,d);vec3 col=mix(vec3(.88,.98,.66),vec3(1.,.74,.30),vKind);gl_FragColor=vec4(col,core*core*fade);}`}));
  motes.frustumCulled=false;scene.add(motes);

  function update(t,dt,sky){
    foliageTime.value=t;windU.value=sky.wind;rainWet.value=sky.wet;nightBoost.value=sky.night;
    heart(t,dt);
    tree.rotation.z=(Math.sin(t*1.8)*.011+Math.sin(t*3.1)*.006)*sky.wind;
    moveSkyLife(t);
    for(let i=0;i<count;i++){
      const [x,y,z,k]=origin[i];
      if(kinds[i]>.5){const rise=(t*.26+k)%2.8;coords[3*i]=x+.32*Math.sin(t*.7+k);coords[3*i+1]=.5+rise;coords[3*i+2]=z+.28*Math.cos(t*.55+k)}
      else{coords[3*i]=x+.30*Math.sin(t*.28+k);coords[3*i+1]=y+.22*Math.sin(t*.65+k);coords[3*i+2]=z+.24*Math.cos(t*.38+k)}
    }
    mg.attributes.position.needsUpdate=true;motes.material.uniforms.t.value=t;
  }

  return {
    plateau,tree,heart,surface,obstacles,update,
    navFor:radius=>islandNavigation(surface,obstacles,{body:radius})
  };
}
