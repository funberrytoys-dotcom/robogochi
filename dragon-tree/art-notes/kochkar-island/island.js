import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {clone as cloneSkinned} from 'three/addons/utils/SkeletonUtils.js';
import {makeWeather} from './weather.js';
import {makeVoice} from './voice.js';
import {dressIsland} from './habitat.js';
import {heartwood} from './heart.js';
import {islandNavigation} from './navigation.js';
import {createMiniGames} from './minigames.js';
import {createDragonMotion} from './dragon-motion.js';
import {b64bytes} from './bytes.js';
import {enhanceDragonLook} from './dragon-look.js';
import {createMoonMotion} from '../moon-elder/moon-motion.js';
import {enhanceMoonLook} from '../moon-elder/moon-look.js';
import {createUpgrades} from './upgrades.js';
import {createBuilder} from './builder.js';
import {createTreeTricks} from './tree-tricks.js';
import {createDewIsland,DEW_COST} from './dew-island.js';
import {createEgg} from './egg.js';
import {createGuide} from './guide.js';

const canvas=document.querySelector('canvas'),loading=document.querySelector('#loading');
const mood=document.querySelector('#mood'),hint=document.querySelector('#hint'),feed=document.querySelector('#feed');
const fireBtn=document.querySelector('#fire-btn'),flameBtn=document.querySelector('#flame-btn'),sleepBtn=document.querySelector('#sleep-btn'),camBtn=document.querySelector('#cam-view');
const data=JSON.parse(document.querySelector('#assets').textContent);document.querySelector('#assets').remove();
const smooth=x=>{x=T.MathUtils.clamp(x,0,1);return x*x*(3-2*x)};
const voice=makeVoice(data);
const names={
  idle:'Дремлет на ветру',
  walk:'Обходит свои владения',
  grumble:'Ворчит себе под нос',
  takeoff:'Расправляет крылья',
  fly:'Облетает остров',
  land:'Заходит на посадку',
  fall:'Больное крыло подвело',
  recover:'Переводит дух',
  dig:'Зарывается в землю',
  sleep:'Спит в земле · Zzz…',
  wake:'Выбирается из земли',
  eat:'Жуёт ягоды',
  purr:'Довольно урчит',
  seek:'Унюхал ягоды',
  angry:'Предупреждающе рычит',
  fire:'Выдыхает золотое пламя',
  egg:'Тёплое яйцо у Древа'
};

function makeDustCloudTex(){
  const c=document.createElement('canvas');c.width=c.height=128;
  const x=c.getContext('2d');
  // Soft multi-lobe volumetric earth dust puff
  const lobes=[[64,64,54],[46,58,36],[82,60,34],[60,46,32],[70,78,34]];
  for(const [cx,cy,r] of lobes){
    const g=x.createRadialGradient(cx,cy,4,cx,cy,r);
    g.addColorStop(0,'rgba(176,150,118,.52)');
    g.addColorStop(.52,'rgba(138,116,92,.26)');
    g.addColorStop(1,'rgba(110,92,74,0)');
    x.fillStyle=g;x.beginPath();x.arc(cx,cy,r,0,Math.PI*2);x.fill();
  }
  return new T.CanvasTexture(c);
}

function makeZzzTex(ch='Z'){
  const c=document.createElement('canvas');c.width=c.height=128;
  const x=c.getContext('2d');
  x.clearRect(0,0,128,128);
  const g=x.createRadialGradient(64,64,8,64,64,58);
  g.addColorStop(0,'rgba(110,242,190,.36)');
  g.addColorStop(.55,'rgba(255,212,120,.14)');
  g.addColorStop(1,'rgba(255,212,120,0)');
  x.fillStyle=g;x.fillRect(0,0,128,128);
  x.font='700 76px Georgia,"Times New Roman",serif';
  x.textAlign='center';x.textBaseline='middle';
  x.lineWidth=8;x.strokeStyle='rgba(26,38,32,.82)';
  x.strokeText(ch,64,68);
  const tg=x.createLinearGradient(0,26,0,104);
  tg.addColorStop(0,'#fff8dc');tg.addColorStop(.55,'#ffd87a');tg.addColorStop(1,'#84f0bd');
  x.fillStyle=tg;x.fillText(ch,64,68);
  return new T.CanvasTexture(c);
}

// Moves one band of hues (from ± width, in 0..1) to another hue, keeping light and shade.
// `on` is a shared {value} so the change can be switched on and off live. Wraps existing shader hooks.
function hueShift(obj,on,{from,to,width=.12,sat=1}){
  obj.traverse(n=>{
    if(!n.isMesh)return;
    for(const m of Array.isArray(n.material)?n.material:[n.material]){
      if(!m||m.userData.hue||!m.isMeshStandardMaterial)continue;
      m.userData.hue=true;
      const prev=m.onBeforeCompile,prevKey=m.customProgramCacheKey?.bind(m);
      m.onBeforeCompile=(sh,r)=>{
        prev?.call(m,sh,r);
        Object.assign(sh.uniforms,{hueOn:on,hueFrom:{value:from},hueTo:{value:to},hueWidth:{value:width},hueSat:{value:sat}});
        sh.fragmentShader=`uniform float hueOn,hueFrom,hueTo,hueWidth,hueSat;
vec3 hsvOf(vec3 c){vec4 K=vec4(0.,-1./3.,2./3.,-1.);vec4 p=mix(vec4(c.bg,K.wz),vec4(c.gb,K.xy),step(c.b,c.g));vec4 q=mix(vec4(p.xyw,c.r),vec4(c.r,p.yzx),step(p.x,c.r));float d=q.x-min(q.w,q.y);return vec3(abs(q.z+(q.w-q.y)/(6.*d+1e-10)),d/(q.x+1e-10),q.x);}
vec3 rgbOf(vec3 c){vec3 p=abs(fract(c.xxx+vec3(1.,2./3.,1./3.))*6.-3.);return c.z*mix(vec3(1.),clamp(p-1.,0.,1.),c.y);}
`+sh.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
          if(hueOn>.001){vec3 hsv=hsvOf(diffuseColor.rgb);float dh=abs(fract(hsv.x-hueFrom+.5)-.5);
            float k=hueOn*(1.-smoothstep(hueWidth*.6,hueWidth,dh))*smoothstep(.06,.2,hsv.y);
            vec3 moved=rgbOf(vec3(fract(hueTo+(hsv.x-hueFrom)),min(1.,hsv.y*hueSat),hsv.z));
            diffuseColor.rgb=mix(diffuseColor.rgb,moved,k);}`);
      };
      m.customProgramCacheKey=()=>(prevKey?prevKey():'')+'|hue'+from+to+width+sat;
      m.needsUpdate=true;
    }
  });
}

// Ground height looked up every frame: raycasting the whole island mesh each time is expensive on phones,
// so heights are sampled once on a fine grid (cached as they are first needed) and blended between samples.
function cachedHeight(fn,step=.05){
  const m=new Map(),g=(a,b)=>{const k=a*65536+b;let v=m.get(k);if(v===undefined){v=fn(a*step,b*step);m.set(k,v)}return v};
  return (x,z)=>{const fx=x/step,fz=z/step,i=Math.floor(fx),j=Math.floor(fz),u=fx-i,w=fz-j;
    const a=g(i,j),b=g(i+1,j),c=g(i,j+1),d=g(i+1,j+1);
    if(Math.min(a,b,c,d)<-7||Math.max(a,b,c,d)-Math.min(a,b,c,d)>.25)return fn(x,z);   // island edge or a step: exact
    return (a*(1-u)+b*u)*(1-w)+(c*(1-u)+d*u)*w};
}

async function main(){
  const isMobile=/Android|iPhone|iPad|iPod/i.test(navigator.userAgent)||(matchMedia('(pointer:coarse)').matches&&innerWidth<900);
  const renderer=new T.WebGLRenderer({canvas,antialias:true,powerPreference:isMobile?'default':'high-performance'});
  renderer.setPixelRatio(Math.min(devicePixelRatio,isMobile?1.25:1.75));   // adapted at run time in frame()
  renderer.outputColorSpace=T.SRGBColorSpace;
  renderer.toneMapping=T.ACESFilmicToneMapping;
  renderer.toneMappingExposure=1.06;
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.type=isMobile?T.PCFShadowMap:T.PCFSoftShadowMap;
  renderer.localClippingEnabled=true;
  if(isMobile)renderer.shadowMap.autoUpdate=false;

  const scene=new T.Scene(),camera=new T.PerspectiveCamera(38,1,.07,180),controls=new OrbitControls(camera,canvas);
  const gltf=new GLTFLoader(),read=k=>gltf.parseAsync(b64bytes(data[k]).buffer,'');
  const decorKeys=['lighthouse','pier','flag','lantern','tent','arch','chest','statue','eagle','tower','crystal'];
  const [dragon,land,treeModel,rockModel,sky,ridge,fork,grassM,fernM,flowerM,bushM,baby,moonGltf,spireGltf,...decorRaw]=await Promise.all([
    read('dragon'),read('plateau'),read('elderTree'),read('rock'),makeWeather(scene,data,isMobile),
    read('ridge'),read('fork'),read('grass'),read('fern'),read('flower'),read('bush'),data.baby?read('baby'):null,data.moon?read('moon'):null,
    data.island_spire?read('island_spire'):null,
    ...decorKeys.map(k=>data['decor_'+k]?read('decor_'+k):null)
  ]);
  const decorModels={};
  decorKeys.forEach((k,i)=>{if(decorRaw[i]?.scene)decorModels[k]=decorRaw[i].scene});
  // Phones: 2K textures are cut to 1K before they reach the GPU (a quarter of the video memory; on a phone screen
  // the difference does not show). Five 2K maps alone took over 100 MB of GPU memory.
  if(isMobile){
    const done=new Set(),small=new Map(),cap=1024;
    for(const g of [dragon,land,treeModel,rockModel,ridge,fork,grassM,fernM,flowerM,bushM,baby,moonGltf,spireGltf,...decorRaw])g?.scene?.traverse(n=>{
      if(!n.isMesh)return;for(const m of [].concat(n.material))for(const key in m){const tx=m[key];
        if(!tx||!tx.isTexture||done.has(tx))continue;done.add(tx);const im=tx.image;if(!im||!(im.width>cap))continue;
        let c=small.get(im);   // textures can share one picture
        if(!c){c=document.createElement('canvas');const k=cap/Math.max(im.width,im.height);c.width=Math.round(im.width*k);c.height=Math.round(im.height*k);
          c.getContext('2d').drawImage(im,0,0,c.width,c.height);small.set(im,c)}
        tx.image=c;tx.needsUpdate=true}});
  }
  const plants=[grassM,fernM,flowerM,bushM];

  function sized(node,size,axis,ground){
    const group=new T.Group();group.add(node);
    const box=new T.Box3().setFromObject(node),extent=box.getSize(new T.Vector3()),center=box.getCenter(new T.Vector3());
    node.position.sub(new T.Vector3(center.x,ground?box.min.y:box.max.y,center.z));
    group.scale.setScalar(size/extent[axis]);
    return group;
  }

  const plateau=sized(land.scene,10,'x',false);scene.add(plateau);scene.updateMatrixWorld(true);
  const groundRay=new T.Raycaster(),down=new T.Vector3(0,-1,0);
  function surface(x,z){groundRay.set(new T.Vector3(x,6,z),down);return groundRay.intersectObject(plateau,true)[0]?.point.y??-8}
  const surfaceFast=cachedHeight(surface);

  const moonTreeRaw=moonGltf?treeModel.scene.clone(true):null;
  const dewTreeRaw=treeModel.scene.clone(true);
  const dewBabyRaw=baby?cloneSkinned(baby.scene):null;
  const tree=sized(treeModel.scene,3.65,'y',true);
  const treePos=new T.Vector2(-2.55,.10);
  tree.position.set(treePos.x,surface(treePos.x,treePos.y)-.04,treePos.y);
  tree.rotation.y=.91;
  const pulseHeart=heartwood(tree,treeModel.scene);
  scene.add(tree);

  const islandProto=sized(ridge.scene,10,'x',false);
  const forkProto=sized(fork.scene,10,'x',false);
  const spireProto=spireGltf?.scene?sized(spireGltf.scene,10,'x',false):islandProto;
  const moveMotes=await dressIsland(scene,plateau,plants,treePos,surface,data,[islandProto,forkProto],isMobile);
  const rock=sized(rockModel.scene,1.15,'x',true);
  const obstacles=[{object:tree,radius:.58}];
  for(const [x,z,scale,angle] of [[-2.1,-1.25,1.2,.5],[-2.65,-.6,.62,2.2],[2.36,-.96,.95,1],[2.66,-.64,.45,4],[-1.85,1.25,.41,2],[1.75,1.15,.48,1.9]]){
    const r=rock.clone(true);r.scale.multiplyScalar(scale);r.rotation.y=angle;r.position.set(x,surface(x,z)-.055,z);scene.add(r);obstacles.push({object:r});
  }
  const nav=islandNavigation(surface,obstacles);

  const carrier=new T.Group(),pose=new T.Group();scene.add(carrier);carrier.add(pose);
  const burial={value:0},contactPoint=new T.Vector3();let clearance=0;

  // Growth stages. The baby and the elder share bone names, so one motion system drives both.
  const STAGES={
    baby:{model:baby?'baby':'dragon',scale:.85,stride:.22,walk:.19,bury:.95,fly:true,flyH:.85,loopK:.5,flap:2.3,flyTime:7,title:'Малыш Кочкарь',rank:'Малыш каменного дракона'},
    teen:{model:baby?'baby':'dragon',scale:1.6,stride:.40,walk:.29,bury:.95,fly:true,flyH:1.35,loopK:.72,flap:1.6,flyTime:8,title:'Кочкарь-подросток',rank:'Подросток каменного дракона'},
    elder:{model:'dragon',scale:3.55,stride:.88,walk:.48,bury:.325,fly:true,flyH:3.15,loopK:2.05,flap:1.18,flyTime:10.6,title:'Кочкарь',rank:'Древний каменный дракон'}
  };
  const STAGE_ORDER=['baby','teen','elder'];
  const models={dragon:dragon.scene,baby:baby?.scene};
  const kits={};   // per model: rig, look, skin, feet...
  // Soft rim light on the dragons so they read against grass and sky on a small screen.
  // Wraps any existing shader hook (the elder's material look-dev keeps working).
  const rimTint={value:new T.Color(1,.88,.72)};
  const cartoonMode={value:localStorage.getItem('toysberry.kochkar.style')==='toon'?1:0};
  const buryClip=new T.Plane(new T.Vector3(0,1,0),100);
  const dragonClips=[buryClip];
  function addRim(sceneObj,strength,fill){
    sceneObj.traverse(n=>{
      if(!n.isMesh)return;
      for(const m of Array.isArray(n.material)?n.material:[n.material]){
        if(!m||m.userData.rim||!m.isMeshStandardMaterial)continue;
        m.userData.rim=true;
        m.clippingPlanes=dragonClips;
        const prev=m.onBeforeCompile,prevKey=m.customProgramCacheKey?.bind(m);
        m.onBeforeCompile=(sh,r)=>{
          prev?.call(m,sh,r);
          sh.uniforms.rimTint=rimTint;sh.uniforms.rimStrength={value:strength};sh.uniforms.rimFill={value:fill};sh.uniforms.cartoonMode=cartoonMode;
          sh.fragmentShader='uniform vec3 rimTint;uniform float rimStrength;uniform float rimFill;uniform float cartoonMode;'+String.fromCharCode(10)+sh.fragmentShader.replace('#include <opaque_fragment>',`
            float rimF=pow(1.-clamp(dot(normalize(normal),normalize(vViewPosition)),0.,1.),2.6);
            vec3 brightBase=pow(clamp(diffuseColor.rgb,0.,1.),vec3(.84))*1.12;
            outgoingLight=mix(outgoingLight,outgoingLight*.45+brightBase*.68,cartoonMode*.65);
            outgoingLight+=rimTint*rimF*rimStrength+diffuseColor.rgb*(rimFill+cartoonMode*.14);
            #include <opaque_fragment>`);
        };
        m.customProgramCacheKey=()=>(prevKey?prevKey():'')+'|rim'+strength+fill+'toon';
        m.needsUpdate=true;
      }
    });
  }
  function kit(name){
    if(kits[name])return kits[name];
    const sceneObj=models[name];sceneObj.traverse(n=>{if(n.isMesh){n.castShadow=true;n.frustumCulled=false}});
    const rig=createDragonMotion(sceneObj,{weakHindFoot:name==='dragon'}); // only the elder's skin needs the damped foot
    const look=name==='dragon'?enhanceDragonLook(sceneObj,burial,rig.nodes,{cartoonMode,clipPlanes:dragonClips}):{update(){}};
    if(name!=='dragon')addRim(sceneObj,.22,.14);   // baby gets clean painterly fill; elder already has stylized WoW/toon shader in enhanceDragonLook
    const skin=sceneObj.getObjectByProperty('isSkinnedMesh',true),points=skin.geometry.getAttribute('position'),feet=new Map();
    for(let i=0;i<points.count;i++){
      const x=points.getX(i),y=points.getY(i),z=points.getZ(i);
      if(y>.048)continue;
      const cell=Math.round(x*12)+','+Math.round(z*12);
      if(!feet.has(cell)||y<points.getY(feet.get(cell)))feet.set(cell,i);
    }
    const skeleton=new T.SkeletonHelper(sceneObj);
    skeleton.material.depthTest=false;skeleton.material.depthWrite=false;skeleton.material.transparent=true;skeleton.material.opacity=.87;skeleton.renderOrder=50;skeleton.visible=false;scene.add(skeleton);
    // Baby: the little sprout on the head peeks out of the moss while he sleeps underground.
    let sprout=null;const sb=sceneObj.getObjectByName('sprout');
    if(sb){sceneObj.updateMatrixWorld(true);const rootQ=sceneObj.getWorldQuaternion(new T.Quaternion()).invert();
      sprout={bone:sb,restPos:sb.position.clone(),restQuat:sb.quaternion.clone(),restModelQuat:rootQ.multiply(sb.getWorldQuaternion(new T.Quaternion()))}}
    return kits[name]={scene:sceneObj,rig,look,skin,points,feet,skeleton,sprout};
  }
  let stageKey=STAGES[localStorage.getItem('toysberry.kochkar.stage')]?localStorage.getItem('toysberry.kochkar.stage'):(baby?'baby':'elder');
  let stage,rig,look,skin,points,feet,skeleton,scale;
  function useStage(key){
    stageKey=key;stage=STAGES[key];try{localStorage.setItem('toysberry.kochkar.stage',key)}catch{}
    const k=kit(stage.model);
    for(const c of [...pose.children])pose.remove(c);
    pose.add(k.scene);
    if(skeleton&&skeleton!==k.skeleton)skeleton.visible=false;
    ({rig,look,skin,points,feet,skeleton}=k);
    scale=stage.scale;pose.scale.setScalar(scale);rig.setStride?.(stage.stride);rig.setFlap?.(stage.flap);rig.setPlayful?.(key==='baby'?1:key==='teen'?.55:0);rig.setBody?.(key==='baby'?{neck:.45,tuck:.85}:key==='teen'?{neck:.65,tuck:.92}:{});voice.setVoice?.(key);
    document.body.dataset.stage=key;
  }
  useStage(stageKey);

  // First visit: an egg in a nest by the Heart Tree. Three taps and the baby hatches.
  const eggSpot=new T.Vector2(treePos.x+1.05,treePos.y+.8);
  const egg=createEgg({scene,surface,at:eggSpot});
  let eggMode=Boolean(baby)&&stageKey==='baby'&&localStorage.getItem('toysberry.kochkar.hatched')!=='1';
  egg.group.visible=eggMode;pose.visible=!eggMode;

  // Paw vertices per leg (model +X = left, +Z = forward) for the per-leg ground feedback.
  const pawOf=i=>(points.getZ(i)>.08?(points.getX(i)>0?'LF':'RF'):(points.getX(i)>0?'LH':'RH'));
  const pawGap={LF:0,RF:0,LH:0,RH:0};
  const sproutQ1=new T.Quaternion(),sproutQ2=new T.Quaternion(),sproutV=new T.Vector3(),sproutE=new T.Euler();
  const bones=document.createElement('label'),toggle=document.createElement('input');
  toggle.type='checkbox';toggle.id='bones';bones.style.cssText='display:flex;align-items:center;gap:8px;cursor:pointer';
  bones.append(toggle,'Показать кости');
  const musicLbl=document.createElement('label'),musicCb=document.createElement('input');
  musicCb.type='checkbox';musicCb.id='music';musicCb.checked=true;musicLbl.style.cssText='display:flex;align-items:center;gap:8px;cursor:pointer';
  musicLbl.append(musicCb,'🎵 Музыка рощи');
  musicCb.onchange=()=>voice.setMusic(musicCb.checked);
  document.querySelector('details>div').append(musicLbl,bones);
  toggle.onchange=()=>skeleton.visible=toggle.checked;
  const stageRow=document.createElement('div');stageRow.className='sky-chips';stageRow.setAttribute('role','group');stageRow.setAttribute('aria-label','Стадия дракона');
  const stageChips={};
  for(const [key,label] of [['egg','Яйцо'],['baby','Малыш'],['teen','Подросток'],['elder','Высший']]){
    const b=document.createElement('button');b.type='button';b.className='sky-chip';b.textContent=label;
    b.onclick=()=>key==='egg'?backToEgg():(eggMode?(hatch(),evolve(key)):evolve(key));stageRow.append(b);stageChips[key]=b;
  }
  const stageLbl=document.createElement('label');stageLbl.textContent='Стадия дракона';stageLbl.append(stageRow);
  const styleRow=document.createElement('div');styleRow.className='sky-chips';styleRow.setAttribute('role','group');styleRow.setAttribute('aria-label','Стиль дракона');
  const styleChips={};
  function setDragonStyle(mode){
    const k=mode==='toon'?'toon':'wow';
    cartoonMode.value=k==='toon'?1:0;
    try{localStorage.setItem('toysberry.kochkar.style',k)}catch{}
    for(const [id,btn] of Object.entries(styleChips))btn.setAttribute('aria-pressed',String(id===k));
  }
  for(const [k,label] of [['wow','Текущий (WoW)'],['toon','Яркий мульт']]){
    const b=document.createElement('button');b.type='button';b.className='sky-chip';b.textContent=label;
    b.onclick=()=>setDragonStyle(k);styleRow.append(b);styleChips[k]=b;
  }
  const styleLbl=document.createElement('label');styleLbl.textContent='Стиль дракона';styleLbl.append(styleRow);
  document.querySelector('details>div').prepend(stageLbl,styleLbl);
  setDragonStyle(cartoonMode.value>.5?'toon':'wow');
  const markStage=()=>{for(const [k,b] of Object.entries(stageChips))b.setAttribute('aria-pressed',String(eggMode?k==='egg':k===stageKey))};

  // Quick Sky Preset Chips inside the single Sky <details>
  const hourSel=document.querySelector('#hour'),weatherSel=document.querySelector('#weather');
  document.querySelectorAll('[data-sky]').forEach(chip=>{
    chip.onclick=()=>{
      const [h,w]=chip.getAttribute('data-sky').split(',');
      if(hourSel){hourSel.value=h;hourSel.dispatchEvent(new Event('change'))}
      if(weatherSel){weatherSel.value=w;weatherSel.dispatchEvent(new Event('change'))}
    };
  });

  const shadowTex=document.createElement('canvas');shadowTex.width=shadowTex.height=128;
  const ctx=shadowTex.getContext('2d'),gradient=ctx.createRadialGradient(64,64,4,64,64,64);
  gradient.addColorStop(0,'rgba(29,21,25,.75)');gradient.addColorStop(.5,'rgba(30,22,22,.36)');gradient.addColorStop(1,'rgba(24,16,24,0)');
  ctx.fillStyle=gradient;ctx.fillRect(0,0,128,128);
  const shadow=new T.Mesh(new T.PlaneGeometry(2.65,3.55),new T.MeshBasicMaterial({map:new T.CanvasTexture(shadowTex),transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2}));
  shadow.rotation.x=-Math.PI/2;scene.add(shadow);

  // =========================================================================
  // VOLUMETRIC DUST CLOUDS + FLYING EARTH CLODS + FLOATING SLEEPING Zzz
  // =========================================================================
  const grit=new T.InstancedMesh(new T.IcosahedronGeometry(.058,0),new T.MeshStandardMaterial({color:0x7e5f47,roughness:1}),48);
  grit.frustumCulled=false;scene.add(grit);const clods=[];const dummy=new T.Object3D();grit.count=0;

  const dustTex=makeDustCloudTex();
  const zBigTex=makeZzzTex('Z'),zSmallTex=makeZzzTex('z');
  const dustClouds=[];
  const zSprites=[];
  let zTimer=0;

  function puff(power=1,originX=carrier.position.x,originY=groundY+.05,originZ=carrier.position.z){
    const k=scale/3.55;   // a small dragon kicks up small dust
    // 1. Flying earth clods & mossy pebbles
    const clodCount=Math.min(26,Math.floor(10+power*11));
    for(let i=0;i<clodCount;i++){
      if(clods.length>=48)clods.shift();
      const a=Math.random()*Math.PI*2,r=(.15+Math.random()*.75)*k;
      clods.push({
        x:originX+Math.cos(a)*r,y:originY,z:originZ+Math.sin(a)*r,
        dx:Math.cos(a)*power*(.55+Math.random()*1.1)*k,
        dz:Math.sin(a)*power*(.55+Math.random()*1.1)*k,
        dy:power*(.85+Math.random()*1.45)*k,
        size:(.35+Math.random()*.85)*k,t:0,max:1.05+Math.random()*.35
      });
    }
    // 2. Billowing swirling dust clouds ("чтоб пыль стояла!")
    const cloudCount=Math.min(14,Math.floor(4+power*6));
    for(let i=0;i<cloudCount;i++){
      const a=Math.random()*Math.PI*2,r=(.18+Math.random()*.72)*k;
      const mat=new T.SpriteMaterial({map:dustTex,transparent:true,depthWrite:false,opacity:.72});
      const sp=new T.Sprite(mat);
      sp.position.set(originX+Math.cos(a)*r,originY+(.12+Math.random()*.18)*k,originZ+Math.sin(a)*r);
      const s0=(.55+Math.random()*.45*power)*k;
      sp.scale.setScalar(s0);
      scene.add(sp);
      dustClouds.push({
        sp,mat,
        vx:Math.cos(a)*power*(.45+Math.random()*.65)*k,
        vy:(.42+power*(.32+Math.random()*.45))*k,
        vz:Math.sin(a)*power*(.45+Math.random()*.65)*k,
        s0,s1:s0*(2.4+Math.random()*1.1),
        t:0,max:1.15+Math.random()*.75
      });
    }
  }

  function spawnZzz(){
    const big=zSprites.length%2===0;
    const mat=new T.SpriteMaterial({map:big?zBigTex:zSmallTex,transparent:true,depthWrite:false,opacity:0});
    mat.rotation=(Math.random()-.5)*.28;
    const sp=new T.Sprite(mat);
    const dir=fromYaw(),k=Math.pow(scale/3.55,.6);   // smaller Zzz for a smaller dragon
    const sx=pos.x+dir.x*.32*k+(Math.random()-.5)*.18*k;
    const sz=pos.y+dir.y*.32*k+(Math.random()-.5)*.18*k;
    const sy=groundY+.44*k;
    sp.position.set(sx,sy,sz);
    sp.scale.setScalar(.24*k);
    scene.add(sp);
    zSprites.push({
      sp,mat,baseX:sx,baseZ:sz,
      phase:Math.random()*6.28,
      driftX:(Math.random()-.5)*.16*k,
      driftZ:(Math.random()-.5)*.16*k,
      maxScale:(big?.68:.50)*k,rise:k,
      t:0,max:3.25
    });
  }

  const berries=new T.Group();scene.add(berries);berries.visible=false;
  const berryMat=new T.MeshStandardMaterial({color:0xd52e4f,roughness:.38,emissive:0x420a18,emissiveIntensity:.35});
  for(let i=0;i<7;i++){const b=new T.Mesh(new T.SphereGeometry(.09,12,8),berryMat);b.position.set(Math.cos(i*2.4)*.135,.07+i%2*.09,Math.sin(i*2.4)*.14);berries.add(b)}
  const leaf=new T.Mesh(new T.SphereGeometry(.1,9,6),new T.MeshStandardMaterial({color:0x589744}));leaf.scale.set(.6,.25,1.5);leaf.position.set(0,.23,0);berries.add(leaf);

  const stops=[[0,.12],[1.05,-.48],[-.77,-.50],[.38,.58],[-.85,.41]].filter(([x,z])=>surface(x,z)>-1.65);
  if(stops.length<2)throw new Error('Не найдена тропа на плато');
  const pos=nav.nearest(new T.Vector2(...stops[0])),prevPos=pos.clone(),from=pos.clone(),dest=pos.clone(),mealStand=pos.clone();
  let route=[],lengths=[],walkLength=0;
  let groundY=surface(pos.x,pos.y),facing=-.43,prevFacing=-.43,yawVel=0,desiredFacing=null,smoothAdj=0;
  markStage();
  if(eggMode)pos.copy(eggSpot);
  let phase='idle',age=0,limit=3,clock=0,nextStep=0,walkTurn=0,visits=0,flightWait=11,sleepWait=32,pending=false,queuedWake=false,wingSlip=0;
  let fireIntensity=0,aimYaw=0,aimPitch=0,interactionUntil=0;
  let skyState={wind:.6,weather:0,hour:13.8,flash:0,wet:0};

  // =========================================================================
  // LIVE DRAGON PARAMETERS (Health, Satiety, Mood, Energy, Flame) + UI SHEET
  // =========================================================================
  const STATS_KEY='toysberry.kochkar.stats.v1';
  const MOON_STATS_KEY='toysberry.moon.stats.v1';
  const loadStats=(key,def)=>{
    try{
      const s=JSON.parse(localStorage.getItem(key)||'{}');
      return {
        health:Number.isFinite(s.health)?s.health:def.health,
        satiety:Number.isFinite(s.satiety)?s.satiety:def.satiety,
        mood:Number.isFinite(s.mood)?s.mood:def.mood,
        energy:Number.isFinite(s.energy)?s.energy:def.energy,
        flame:Number.isFinite(s.flame)?s.flame:def.flame
      };
    }catch{return {...def}}
  };
  const stats=loadStats(STATS_KEY,{health:88,satiety:76,mood:84,energy:82,flame:74});
  const moonStats=loadStats(MOON_STATS_KEY,{health:92,satiety:80,mood:88,energy:86,flame:82});
  let statsSaveTimer=0,activeIsland='kochkar';
  function tweakStats(delta,target='kochkar'){
    const bag=target==='moon'?moonStats:stats;
    for(const [k,v] of Object.entries(delta)){
      if(k in bag)bag[k]=clamp(bag[k]+v,5,100);
    }
    renderStatsUI();
  }
  const statsSheet=document.querySelector('#stats-sheet');
  const bondPill=document.querySelector('#bond-pill');
  const closeStats=document.querySelector('#close-stats');
  const stFeedBtn=document.querySelector('#st-feed-btn');
  const stSleepBtn=document.querySelector('#st-sleep-btn');
  const moonNames={
    idle:'Нежится в сиянии Лунного Древа',
    walk:'Грациозно обходит Лунный остров',
    seek:'Учуяла лунные ягоды',
    eat:'Лакомится звёздными ягодами',
    takeoff:'Расправляет перьевые крылья',
    fly:'Парит над Лунным островом',
    land:'Мягко опускается на поляну',
    cast:'Выпускает Лунный звёздный залп!'
  };
  function renderStatsUI(){
    if(!statsSheet||statsSheet.hidden)return;
    const isMoon=activeIsland==='moon'&&Boolean(moonNeighbor);
    const bag=isMoon?moonStats:stats;
    const titleEl=document.querySelector('#stats-title');
    if(titleEl)titleEl.textContent=isMoon?'Параметры Лунной':'Параметры Кочкаря';
    for(const k of ['health','satiety','mood','energy','flame']){
      const val=Math.round(bag[k]);
      const vEl=document.querySelector('#sv-'+k),fEl=document.querySelector('#sf-'+k);
      if(vEl)vEl.textContent=val+'%';
      if(fEl)fEl.style.width=val+'%';
    }
    const prog=games.progress();
    const spEl=document.querySelector('#st-sparks');
    if(spEl)spEl.textContent='✦ '+prog.sparks;
    const rankEl=document.querySelector('#st-rank');
    if(rankEl){
      const lvl=Math.min(6,1+Math.floor(prog.bond/45));
      rankEl.textContent=isMoon
        ?`Лунный высший дракон · Ур. ${lvl} · ${moonNames[moonNeighbor.phase]||'Спокойна'}`
        :`${stage.rank} · Ур. ${lvl} · ${names[phase]||'Спокоен'}`;
    }
    const wingEl=document.querySelector('#st-wing');
    if(wingEl){
      if(isMoon){
        wingEl.textContent=bag.satiety<45
          ?'Проголодалась — угости звёздными ягодами'
          :'Лунное Древо питает её звёздной силой';
      }else{
        wingEl.textContent=phase==='sleep'
          ?'Крепко спит под мхом — восстанавливает силы'
          :bag.satiety<45?'Проголодался — пора угостить лесными ягодами'
          :'Правое крыло заживает · береги его';
      }
    }
    if(stSleepBtn)stSleepBtn.textContent=isMoon?'🕊 Отправить в полёт':'💤 Уложить спать';
  }
  if(bondPill&&statsSheet){
    const openStats=()=>{voice.start();statsSheet.hidden=false;renderStatsUI()};
    bondPill.onclick=openStats;
    document.querySelector('.crest-card')?.addEventListener('click',e=>{if(!e.target.closest('#bond-pill'))openStats()});
    statsSheet.addEventListener('click',e=>{if(e.target===statsSheet)statsSheet.hidden=true});
  }
  if(closeStats&&statsSheet)closeStats.onclick=()=>{statsSheet.hidden=true};
  if(stFeedBtn&&statsSheet)stFeedBtn.onclick=()=>{
    statsSheet.hidden=true;
    if(activeIsland==='moon'&&moonNeighbor)feedMoon();
    else feed.click();
  };
  if(stSleepBtn&&statsSheet)stSleepBtn.onclick=()=>{
    statsSheet.hidden=true;
    if(activeIsland==='moon'&&moonNeighbor)flyMoon();
    else sleepBtn?.click();
  };

  function sampleRouteAt(dist){
    if(!route.length)return pos.clone();
    const d=clamp(dist,0,walkLength);
    let j=1;while(j<route.length-1&&lengths[j]<d)j++;
    const segLen=Math.max(1e-5,lengths[j]-lengths[j-1]);
    return new T.Vector2().lerpVectors(route[j-1],route[j],(d-lengths[j-1])/segLen);
  }
  const fromYaw=()=>new T.Vector2(Math.sin(facing),Math.cos(facing));
  const flightOrigin=new T.Vector2(),flightGoal=new T.Vector2(),landFrom=new T.Vector2(),landSpot=new T.Vector2();
  // Flight loop: an oval over the open half of the plateau, well clear of the Heart Tree.
  const loop={c:new T.Vector2(1.1,.15),rx:2.1,rz:1.55,a0:0,dir:1,height:2.05};
  const loopPoint=(a,out=new T.Vector2())=>out.set(loop.c.x+loop.rx*Math.cos(a),loop.c.y+loop.rz*Math.sin(a));
  let bank=0,landHeight=0,touchedDown=false,flightHeight=0,dive=0,diveRoar=0,diveWhooshed=false,diveRoared=false,divePuffT=0;

  function getMuzzlePos(){
    carrier.updateMatrixWorld(true);
    const {pos:mp}=rig.getMouthWorld(new T.Vector3(),new T.Vector3());
    if(mp.lengthSq()>.001)return mp;
    const dir=fromYaw();
    return new T.Vector3(pos.x+dir.x*.9,groundY+.92,pos.y+dir.y*.9);
  }
  function getMuzzlePose(pitchBias=.04){
    const origin=getMuzzlePos();
    const f=fromYaw();
    const pitch=T.MathUtils.clamp(pitchBias+aimPitch-(phase==='fly'?tilt*.55:0),-.45,.65);
    const cp=Math.cos(pitch);
    const dir=new T.Vector3(f.x*cp,Math.sin(pitch),f.y*cp).normalize();
    origin.addScaledVector(dir,.18*(scale/3.55));
    return {origin,dir};
  }

  let camGoal=null,camPresetIdx=0;
  const camLabels=['Вид','Портрет','Древо'];
  function setCameraGoal(camPos,targetPos){camGoal={pos:camPos.clone(),target:targetPos.clone()}}
  controls.addEventListener('start',()=>{camGoal=null});

  // ---- Full-Fledged Neighboring Moon Sanctuary Island + Lunar Heart Tree + Live 102-bone Moon Elder Dragon ----
  // Owned by the SAME player: switch seamlessly between Kochkar's Emerald Island & Moon's Lunar Island!
  let moonNeighbor=null;
  if(moonGltf){
    const moonCenter=new T.Vector3(14.0,.85,-11.5);
    const moonIsle=plateau.clone(true);
    moonIsle.scale.copy(plateau.scale);
    moonIsle.position.copy(moonCenter);
    moonIsle.rotation.y=.18;
    // Moonlit silver-lavender tint over the full plateau rock & moss terrain
    moonIsle.traverse(n=>{
      if(!n.isMesh)return;
      const src=n.material;
      if(src&&src.isMeshStandardMaterial){
        const m=src.clone();
        m.color.multiply(new T.Color(.80,.78,1.10));
        m.emissive=new T.Color(0x16102c);
        m.emissiveIntensity=.28;
        n.material=m;
      }
      n.receiveShadow=true;
    });
    scene.add(moonIsle);
    moonIsle.updateMatrixWorld(true);
    const moonRay=new T.Raycaster();
    const moonSurface=(x,z)=>{moonRay.set(new T.Vector3(x,moonCenter.y+6,z),down);return moonRay.intersectObject(moonIsle,true)[0]?.point.y??(moonCenter.y-8)};
    const moonBaseY=moonSurface(moonCenter.x,moonCenter.z);

    // Own Full-Sized Lunar Heart Tree with glowing sapphire-violet Heartwood & moonblossom canopy!
    const moonTree=sized(moonTreeRaw,3.65,'y',true);
    const moonTreePos=new T.Vector2(moonCenter.x-2.45,moonCenter.z+.15);
    const mtY=moonSurface(moonTreePos.x,moonTreePos.y);
    moonTree.position.set(moonTreePos.x,(mtY>moonCenter.y-1?mtY:moonBaseY)-.04,moonTreePos.y);
    moonTree.rotation.y=.82;
    const moonHeart=heartwood(moonTree,moonTreeRaw,{lunar:true});
    hueShift(moonTree,{value:1},{from:.30,to:.74,width:.18,sat:1.22});
    scene.add(moonTree);

    // Sculpted boulders around the Moon Island perimeter (leaving a spacious central plaza!)
    const moonRockOffsets=[[-1.95,-1.35,1.15,.8],[-2.65,-.45,.62,2.4],[2.35,-.98,.95,1.15],[2.68,-.48,.48,3.9],[1.85,1.22,.50,2.1],[-1.80,1.30,.44,1.6]];
    for(const [rx,rz,sc,ang] of moonRockOffsets){
      const wx=moonCenter.x+rx,wz=moonCenter.z+rz,ry=moonSurface(wx,wz);
      if(ry<moonCenter.y-.9)continue;
      const r=rock.clone(true);
      r.scale.multiplyScalar(sc);r.rotation.y=ang;r.position.set(wx,ry-.055,wz);
      r.traverse(n=>{if(n.isMesh&&n.material?.isMeshStandardMaterial){const m=n.material.clone();m.color.multiply(new T.Color(.84,.82,1.12));n.material=m}});
      scene.add(r);
    }

    // Lush twilight moon-grass, ferns, lavender blooms & bushes scattered around Moon Island
    {
      let mSeed=77412;const mRnd=()=>((mSeed=(1664525*mSeed+1013904223)>>>0)/4294967296);
      const mClusters=[[moonTreePos.x,moonTreePos.y],[moonTreePos.x+.55,moonTreePos.y+.25]];
      for(let i=0;i<44;i++){
        const lx=(mRnd()-.5)*8.2,lz=(mRnd()-.5)*6.6;
        if(Math.hypot(lx*.78,lz)<1.55)continue;
        const wx=moonCenter.x+lx,wz=moonCenter.z+lz;
        if(moonSurface(wx,wz)>moonCenter.y-.55)mClusters.push([wx,wz]);
      }
      const mShade=new T.Color(),mD=new T.Object3D();
      const scatterMoon=(gltfP,cnt,maxH)=>{
        const proto=gltfP.scene;proto.updateMatrixWorld(true);
        const box=new T.Box3().setFromObject(proto),sz=box.getSize(new T.Vector3()),ctr=box.getCenter(new T.Vector3());
        const shift=new T.Matrix4().makeTranslation(-ctr.x,-box.min.y,-ctr.z),sites=[];
        for(let i=0;i<cnt;i++){
          const [cx,cz]=mClusters[i%mClusters.length];
          const wx=cx+(mRnd()-.5)*.92,wz=cz+(mRnd()-.5)*.90,h=moonSurface(wx,wz);
          if(h<moonCenter.y-.55)continue;
          mD.position.set(wx,h-.025,wz);mD.rotation.y=mRnd()*6.28;mD.scale.setScalar(maxH*(.38+.66*mRnd())/sz.y);mD.updateMatrix();
          sites.push(mD.matrix.clone());
        }
        if(!sites.length)return;
        proto.traverse(mesh=>{
          if(!mesh.isMesh)return;
          const mat=mesh.material.clone();
          mat.roughness=.92;mat.alphaTest=.48;mat.transparent=false;mat.side=T.DoubleSide;mat.metalness=0;
          const inst=new T.InstancedMesh(mesh.geometry,mat,sites.length);
          for(let i=0;i<sites.length;i++){
            inst.setMatrixAt(i,sites[i].clone().multiply(shift).multiply(mesh.matrixWorld));
            inst.setColorAt(i,mShade.setRGB(.68+mRnd()*.22,.64+mRnd()*.18,.94+mRnd()*.18));
          }
          inst.receiveShadow=true;scene.add(inst);
        });
      };
      scatterMoon(plants[0],isMobile?56:96,.30);
      scatterMoon(plants[1],isMobile?24:40,.52);
      scatterMoon(plants[2],isMobile?26:44,.36);
      scatterMoon(plants[3],isMobile?6:10,.66);
    }

    // Rising lavender-gold starlight motes around the Lunar Heart Tree
    const mmCount=isMobile?24:40,mmCoords=new Float32Array(mmCount*3),mmOrig=[];
    for(let i=0;i<mmCount;i++){
      const nearTree=i<18;
      mmOrig.push(nearTree
        ?[moonTreePos.x+(Math.random()-.5)*2.4,moonBaseY+.4+Math.random()*2.8,moonTreePos.y+(Math.random()-.5)*2.4,Math.random()*7,1]
        :[moonCenter.x+(Math.random()-.5)*7.8,moonBaseY+.25+Math.random()*2.6,moonCenter.z+(Math.random()-.5)*6.4,Math.random()*7,0]);
    }
    const mmGeo=new T.BufferGeometry();
    mmGeo.setAttribute('position',new T.BufferAttribute(mmCoords,3));
    const mmPts=new T.Points(mmGeo,new T.ShaderMaterial({
      transparent:true,depthWrite:false,blending:T.AdditiveBlending,uniforms:{t:{value:0}},
      vertexShader:'uniform float t;varying float fade;void main(){vec4 v=modelViewMatrix*vec4(position,1.);fade=.25+.75*pow(.5+.5*sin(t*1.9+position.x*2.1+position.z*1.8),2.);gl_Position=projectionMatrix*v;gl_PointSize=clamp(32./-v.z,2.0,9.0);}',
      fragmentShader:'varying float fade;void main(){float d=length(gl_PointCoord-.5);float c=1.-smoothstep(.04,.5,d);vec3 col=mix(vec3(.78,.64,1.),vec3(1.,.90,.62),.38);gl_FragColor=vec4(col,c*c*fade);}'
    }));
    mmPts.frustumCulled=false;scene.add(mmPts);

    // Glowing lunar rune ring crowning the Moon Island plaza
    const moonRuneU={uTime:{value:0},uPulse:{value:0}};
    const moonRune=new T.Mesh(new T.PlaneGeometry(5.6,5.6),new T.ShaderMaterial({
      transparent:true,depthWrite:false,uniforms:moonRuneU,
      vertexShader:'varying vec2 vP;void main(){vP=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader:`varying vec2 vP;uniform float uTime,uPulse;
        void main(){
          float r=length(vP),a=atan(vP.y,vP.x);
          float r1=smoothstep(.08,0.,abs(r-2.25)),r2=smoothstep(.05,0.,abs(r-1.35));
          float tk=smoothstep(.76,.98,cos(a*18.+uTime*.25))*smoothstep(.16,0.,abs(r-2.0));
          float g=(r1*.6+r2*.35+tk*.45)*(.55+.95*uPulse);
          vec3 col=mix(vec3(.72,.58,1.),vec3(1.,.90,.55),.35+.45*uPulse);
          gl_FragColor=vec4(col,g*(1.-smoothstep(2.4,2.75,r)));
        }`
    }));
    moonRune.rotation.x=-Math.PI/2;
    moonRune.position.set(moonCenter.x+.55,moonSurface(moonCenter.x+.55,moonCenter.z)+.03,moonCenter.z);
    scene.add(moonRune);

    const moonLight=new T.PointLight(0xcbb0ff,1.65,11.0,1.6);
    moonLight.position.set(moonCenter.x+.4,moonBaseY+1.9,moonCenter.z);
    scene.add(moonLight);

    // Glowing Lunar Star-Berries platter for feeding the Moon Dragon!
    const moonBerries=new T.Group();scene.add(moonBerries);moonBerries.visible=false;
    const mBerryMat=new T.MeshStandardMaterial({color:0xb574ff,roughness:.28,emissive:0x6e36cc,emissiveIntensity:.65});
    for(let i=0;i<7;i++){
      const b=new T.Mesh(new T.SphereGeometry(.09,12,8),mBerryMat);
      b.position.set(Math.cos(i*2.4)*.14,.07+i%2*.09,Math.sin(i*2.4)*.14);
      moonBerries.add(b);
    }
    const mLeaf=new T.Mesh(new T.SphereGeometry(.1,9,6),new T.MeshStandardMaterial({color:0x6dc8d6,emissive:0x1b4252,emissiveIntensity:.35}));
    mLeaf.scale.set(.6,.25,1.5);mLeaf.position.set(0,.23,0);moonBerries.add(mLeaf);

    // Ground contact shadow beneath Moon Dragon
    const moonShadow=new T.Mesh(new T.PlaneGeometry(2.45,3.25),new T.MeshBasicMaterial({map:new T.CanvasTexture(shadowTex),transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2}));
    moonShadow.rotation.x=-Math.PI/2;scene.add(moonShadow);

    const moonModel=moonGltf.scene;
    moonModel.traverse(n=>{if(n.isMesh){n.castShadow=true;n.frustumCulled=false}});
    const moonRig=createMoonMotion(moonModel);
    moonRig.setStride(.72);
    const moonLook=enhanceMoonLook(moonModel);
    moonLook.uniforms.cartoonMode=cartoonMode; // Live-synced with WoW / Cartoon switcher!

    const moonCarrier=new T.Group(),moonPose=new T.Group();
    moonCarrier.add(moonPose);moonPose.add(moonModel);
    moonPose.scale.setScalar(3.15);
    moonModel.position.set(-.06,0,-.18);
    const moonFacing0=Math.atan2(-moonCenter.x,-moonCenter.z);
    moonCarrier.position.set(moonCenter.x+.45,moonBaseY,moonCenter.z);
    moonCarrier.rotation.y=moonFacing0;
    scene.add(moonCarrier);

    // Safe open patrol points on Moon Island (clear of the Lunar Heart Tree & perimeter boulders)
    const moonStops=[[0.55,0.12],[1.45,-0.55],[-0.42,-0.65],[0.78,0.85],[-0.62,0.52]].filter(([lx,lz])=>moonSurface(moonCenter.x+lx,moonCenter.z+lz)>moonCenter.y-.55);

    // What the Moon dragon must keep clear of (island-local x/z, radius, height it reaches): the tree and the rocks
    const moonAvoid=[{x:-2.45,z:.15,r:1.35,rFly:2.8,top:4.4},...moonRockOffsets.map(([rx,rz,sc])=>({x:rx,z:rz,r:.42+.5*sc,top:.95*sc}))];
    moonNeighbor={
      avoid:[...moonAvoid],baseAvoid:moonAvoid,
      center:moonCenter,baseY:moonBaseY,surface:cachedHeight(moonSurface),
      isle:moonIsle,tree:moonTree,treePos:moonTreePos,heart:moonHeart,
      motes:{geo:mmGeo,coords:mmCoords,orig:mmOrig,pts:mmPts},
      berries:moonBerries,shadow:moonShadow,stops:moonStops,stopIdx:0,
      carrier:moonCarrier,pose:moonPose,model:moonModel,rig:moonRig,look:moonLook,
      runeU:moonRuneU,light:moonLight,
      phase:'idle',age:0,limit:7.5,facing:moonFacing0,
      local:new T.Vector2(.45,0),prevLocal:new T.Vector2(.45,0),
      walkFrom:new T.Vector2(.45,0),walkTo:new T.Vector2(.45,0),
      landFrom:new T.Vector2(.45,0),landH:0,
      mealLocal:new T.Vector2(.45,0),pendingMeal:false,
      height:0,bank:0,tilt:0,angle:0,cycle:0,castFired:false
    };
  }

  const games=createMiniGames({
    scene,camera,canvas,surface,carrier,pulseHeart,voice,getMuzzlePos,data,
    onAimAndFire(targetPos){
      desiredFacing=Math.atan2(targetPos.x-pos.x,targetPos.z-pos.y);
      const horiz=Math.hypot(targetPos.x-pos.x,targetPos.z-pos.y);
      aimPitch=T.MathUtils.clamp(Math.atan2(targetPos.y-(groundY+.95),Math.max(.5,horiz)),-.35,.55);
      phase='fire';age=0;limit=1.05;mood.textContent=names.fire;
      fireIntensity=1.0;
      const mp=getMuzzlePos();
      games.burst(mp,0xffb648,12,1.8,.8);
    },
    onEatBerry(fromPos){
      desiredFacing=Math.atan2(fromPos.x-pos.x,fromPos.z-pos.y);
      voice.play('berry');
      phase='purr';age=0;limit=1.2;mood.textContent=names.purr;
    },
    onCelebrate(){
      voice.play('purr');
      const hp=carrier.position.clone().add(new T.Vector3(0,1.0,0));
      games.burst(hp,0xffd67a,18,2.4,1);
    },
    onStateChange(gameType){
      document.body.classList.toggle('in-game',Boolean(gameType));
      desiredFacing=null;aimYaw=0;aimPitch=0;
      if(gameType){
        if(activeIsland==='moon')switchIsland('kochkar',0);
        pending=false;berries.visible=false;feed.disabled=false;feed.textContent='Ягоды';
        burial.value=0;phase='idle';age=0;limit=99;
        const narrow=innerWidth/innerHeight<.85;
        if(gameType==='echo'){
          const d=narrow?13.8:10.6;
          setCameraGoal(new T.Vector3(.18*d,.30*d+.25,.92*d),new T.Vector3(-.22,narrow?.15:.55,.45));
        }else if(gameType==='fishing'){
          setCameraGoal(new T.Vector3(9.2,narrow?4.9:3.7,9.6),new T.Vector3(4.5,surface(0,0)-.15,3.5));
          desiredFacing=Math.atan2(4.6-pos.x,3.5-pos.y);
        }else if(gameType==='rings'||gameType==='storm'){
          const d=narrow?16.2:14.2;
          setCameraGoal(new T.Vector3(.55*d,.32*d+.8,.82*d),new T.Vector3(0,2.0,0));
          phase='fly';age=0;limit=40;
        }else if(gameType==='mosaic'){
          const d=narrow?15.0:12.6;
          setCameraGoal(new T.Vector3(.25*d,.28*d+.35,.92*d),new T.Vector3(-1.2,1.2,0));
        }else{
          const d=narrow?14.4:12.4;
          setCameraGoal(new T.Vector3(.58*d,.22*d+.25,.78*d),new T.Vector3(0,narrow?-.15:.45,0));
        }
      }else{
        trickFX.ringSwoop=null;
        start('idle',2.4);
      }
    },
    onFlyToRing(wp,withRoll){
      trickFX.ringSwoop={from:new T.Vector3(pos.x,groundY+flightHeight,pos.y),to:wp.clone(),t:0,dur:.55};
      desiredFacing=Math.atan2(wp.x-pos.x,wp.z-pos.y);
      if(withRoll)trickFX.rollT=0;
      voice.play('wing');
    }
  });
  // First-five-minutes guide + the dragon's speech bubble (guide.js)
  const guide=createGuide({award:n=>games.award(n,n,false),
    onStepDone:(id,last)=>{if(last){start('purr',3);flightWait=Math.max(flightWait,clock+25);sleepWait=Math.max(sleepWait,clock+40)}}});
  const headV=new T.Vector3(),headScreen={x:0,y:0};let lastHungry=-99,wasGameActive=false,petTaps=[];

  const trickFX={rollT:9,hopT:9,ringSwoop:null};

  const upgrades=createUpgrades({
    scene,plateau,tree,treePos,surface,rockProto:rock,islandProto,pulseHeart,voice,games,tweakStats
  });

  const builder=createBuilder({
    scene,
    islands:{
      kochkar:{center:new T.Vector3(0,0,0),baseY:surface(0,0),surface,treePos,heart:pulseHeart},
      moon:moonNeighbor?{center:moonNeighbor.center,baseY:moonNeighbor.baseY,surface:moonNeighbor.surface,treePos:moonNeighbor.treePos,heart:moonNeighbor.heart}:null
    },
    islandProto,
    plateau,
    islandShapes:{plateau,ridge:islandProto,fork:forkProto,spire:spireProto},
    decorModels,
    games,
    voice,
    tweakStats,
    getActiveIsland:()=>activeIsland,
    upgrades,
    onDecorChanged:(isle,list)=>{
      if(isle==='kochkar'){
        nav.setDynamic(list);
        if(!['fly','takeoff','land'].includes(phase)){
          const safe=nav.pushOut(pos);
          if(safe.distanceTo(pos)>.05)pos.copy(safe);
        }
      }else if(isle==='moon'&&moonNeighbor){
        const mc=moonNeighbor.center;
        const localDecor=list.map(d=>({x:d.x-mc.x,z:d.z-mc.z,r:d.r,top:d.top}));
        moonNeighbor.avoid=[...moonNeighbor.baseAvoid,...localDecor];
      }
    }
  });

  const dewIsland=createDewIsland({
    scene,plateau,treeModelRaw:dewTreeRaw,babyModelRaw:dewBabyRaw,rockProto:rock,hueShift,games,voice,tweakStats
  });
  const dewTabBtn=document.querySelector('#dew-tab-btn');
  function syncDewTab(){
    if(!dewTabBtn)return;
    dewTabBtn.innerHTML=`<span class="it-ico">💧</span><span class="it-lbl">${dewIsland.isOwned()?'Росинка':`✦ ${DEW_COST}`}</span>`;
    dewTabBtn.title=dewIsland.isOwned()?'Остров стихии воды — малыш Росинка':`Открыть новый остров и яйцо Росинки за ${DEW_COST} ✦ Искр`;
  }
  syncDewTab();
  document.querySelector('#dew-spray-btn')?.addEventListener('click',()=>{voice.start();dewIsland.breath()});
  document.querySelector('#dew-fly-btn')?.addEventListener('click',()=>{voice.start();dewIsland.fly()});
  document.querySelector('#dew-walk-btn')?.addEventListener('click',()=>{voice.start();dewIsland.walk()});
  document.querySelector('#dew-feed-btn')?.addEventListener('click',()=>{voice.start();dewIsland.feed()});

  const treeBloom={value:0};
  const treeTricks=createTreeTricks({
    scene,
    islands:{
      kochkar:{center:new T.Vector3(0,0,0),baseY:surface(0,0),tree,treePos,heart:pulseHeart},
      moon:moonNeighbor?{center:moonNeighbor.center,baseY:moonNeighbor.baseY,tree:moonNeighbor.tree,treePos:moonNeighbor.treePos,heart:moonNeighbor.heart}:null
    },
    games,
    voice,
    tweakStats,
    getStats:k=>k==='moon'?moonStats:stats,
    getActiveIsland:()=>activeIsland,
    getCozyScore:k=>builder.cozyScore(k),
    onBloomChange:v=>{treeBloom.value=v},
    onIgniteLights:k=>builder.igniteAllLights(k),
    onTrickFeedback(kind,id,isleKey,mastery=1){
      const isM=isleKey==='moon'&&moonNeighbor;
      const base=isM?moonNeighbor.carrier.position.clone():carrier.position.clone();
      const headPt=base.clone().add(new T.Vector3(0,1.15,0));
      if(kind==='ready'){
        if(!isM&&!['sleep','dig'].includes(phase)){start('idle',8);mood.textContent='Внимательно слушает команды…';}
        games.burst(headPt,0xffe088,10,1.6,.8);
      }else if(kind==='perfect'){
        if(!isM)trickFX.hopT=0;
        games.burst(headPt,0x6cf5c2,24,2.6,1.05);
        games.shockwave(headPt,0xffe48a,4.8,false);
        guide.say('Идеально! ✨',1.5);
      }else if(kind==='good'){
        games.burst(headPt,0xffd878,14,1.9,.85);
        guide.say('Почти получилось!',1.4);
      }else if(kind==='miss'){
        if(!isM)puff(1.1);
        games.burst(headPt,0xb8b0a8,10,1.3,.7);
        guide.say('Кхе-кхе… попробую ещё!',1.8);
      }else if(kind==='rankup'){
        pulseHeart.boost(1.7);
        games.burst(headPt,0xffe48a,42,3.5,1.3);
        games.burst(headPt,0x6cf5c2,28,2.8,1.15);
        games.shockwave(headPt,0xffe48a,8.2,false);
        guide.say(`Ура! Ур. ${mastery} освоен!`,3.2);
      }
    },
    onRunTrick(id,isleKey,mastery=1,clumsy=false){
      const isM=isleKey==='moon'&&moonNeighbor;
      const mScale=0.55+mastery*0.18;
      const base=isM?moonNeighbor.carrier.position.clone():carrier.position.clone();
      if(clumsy&&!isM){
        puff(1.2);start('grumble',1.6);
        mood.textContent='Старается повторить трюк (нужно ещё потренироваться!)';
        return;
      }
      if(id==='bow'){
        if(isM){startMoon('cast',1.8);voice.play('purr');}
        else{start('purr',2.4);trickFX.hopT=0;}
        games.burst(base.clone().add(new T.Vector3(0,1.0,0)),0xffd878,Math.round(14*mScale),2.2*mScale,1.0);
        mood.textContent=`Трюк (★${mastery}): Поклон и Урчание!`;
      }else if(id==='flame'){
        if(isM){castMoon();}else{triggerFlameBreath();}
        if(mastery>=4)games.shockwave(base.clone().add(new T.Vector3(0,1.0,0)),0xffb648,6.5,false);
        mood.textContent=`Трюк (★${mastery}): Дыхание Пламени!`;
      }else if(id==='fireball'){
        if(isM){castMoon();}else{triggerFireball();}
        if(mastery>=4)games.burst(base.clone().add(new T.Vector3(0,1.5,0)),0xffc864,26,2.8,1.15);
        mood.textContent=`Трюк (★${mastery}): Огненный Шар!`;
      }else if(id==='catch'){
        const high=base.clone().add(new T.Vector3(Math.sin(isM?moonNeighbor.facing:facing)*1.2,2.1,Math.cos(isM?moonNeighbor.facing:facing)*1.2));
        games.burst(high,0xff6e9c,Math.round(16*mScale),2.2*mScale,.95);
        games.shockwave(high,0xffd27a,4.5+mastery*0.5,false);
        voice.play('berry');
        if(isM){startMoon('cast',2.0);}else{trickFX.hopT=0;start('purr',2.2);}
        tweakStats({satiety:12+mastery*2},isleKey);
        mood.textContent=`Трюк (★${mastery}): Ловля ягоды на лету!`;
      }else if(id==='salute'){
        const cols=[0xffb648,0x66f5be,0xd888ff,0x72e8ff,0xff7ea8].slice(0,Math.min(5,2+Math.ceil(mastery/2)));
        cols.forEach((col,i)=>setTimeout(()=>{
          const skyPt=base.clone().add(new T.Vector3((i-(cols.length-1)/2)*1.5,3.5+(i%2)*.9,(i%2-.5)*.9));
          games.launchFireball(base.clone().add(new T.Vector3(0,1.2,0)),skyPt,()=>{
            games.burst(skyPt,col,Math.round(24*mScale),3.0*mScale,1.2);
            games.shockwave(skyPt,col,6.2+mastery*0.5,false);
            voice.play('hit',i+2);
          },col);
        },i*220));
        if(isM)startMoon('cast',2.2);else triggerFireball();
        mood.textContent=`Трюк (★${mastery}): Огненный салют!`;
      }else if(id==='roll'){
        trickFX.rollT=0;
        if(isM){flyMoon();}else{if(phase!=='fly')start('takeoff',.85);}
        voice.play('wing');voice.play('win');
        mood.textContent=`Трюк (★${mastery}): Небесная бочка 360°!`;
      }else if(id==='festival'){
        if(isM)castMoon();else triggerFlameBreath();
        voice.play('win');
        mood.textContent=`Трюк (★${mastery}): Зажечь все огни!`;
      }else if(id==='dive'){
        if(isM){flyMoon();}else{start('takeoff',1.0);}
        voice.play('roar');
        mood.textContent=`Трюк (★${mastery}): Соколиное пике с рёвом!`;
      }
    }
  });
  builder.setTreeTricks(treeTricks);
  games.setBonusProvider({
    rewardMultiplier:()=>treeTricks.rewardMultiplier(activeIsland),
    careMultiplier:()=>{
      const bag=activeIsland==='moon'?moonStats:stats;
      if(bag.satiety>=50&&bag.mood>=50)return 1.2;
      if(bag.satiety<35)return 0.7;
      return 1.0;
    },
    hasTrick:id=>treeTricks.hasTrick(id),
    hasPier:()=>builder.hasPier(activeIsland)
  });

  let evoT=1,evoFrom=1;
  const easeBack=t=>{const c=1.70158;return 1+(c+1)*Math.pow(t-1,3)+c*Math.pow(t-1,2)};
  function evolve(key){
    if(key===stageKey||!STAGES[key])return;
    const from=scale;useStage(key);markStage();
    evoT=0;evoFrom=from/scale;
    const c=carrier.position.clone().add(new T.Vector3(0,.9*scale/3.55+.4,0));
    games.burst(c,0xffe39a,40,3.4,1.25);games.burst(c,0x8ff0c0,24,2.6,1);games.shockwave(c,0xffe3a0,5.5,false);
    pulseHeart.boost(1.5);voice.play('win');
    if(!['sleep','dig'].includes(phase))start('purr',2.6);
    mood.textContent=({baby:'Вылупился малыш!',teen:'Подрос!',elder:'Стал Высшим драконом!'})[key];
  }
  function start(state,seconds){
    phase=state;age=0;limit=seconds;mood.textContent=names[state]||names.idle;nextStep=.12;
    if(state==='grumble')voice.play('grumble');
    if(state==='angry')voice.play('roar');
    if(state==='purr'){
      voice.play('purr');
      games.burst(carrier.position.clone().add(new T.Vector3(0,.95,0)),0xffd07a,12,1.8,.85);
    }
    if(state==='recover'){voice.play('land');puff(2.1)}
    if(state==='takeoff'){
      voice.play('wing');flightOrigin.copy(pos);flightGoal.copy(pos);
      dive=0;diveRoar=0;diveWhooshed=false;diveRoared=false;divePuffT=0;
      loop.c.set(stageKey==='elder'?1.15:1.1,stageKey==='elder'?.2:.15);
      loop.rx=2.1*stage.loopK;loop.rz=1.55*stage.loopK;loop.height=stage.flyH;
      loop.a0=Math.atan2((pos.y-loop.c.y)/loop.rz,(pos.x-loop.c.x)/loop.rx);
      const ahead=fromYaw(),t0=new T.Vector2(-Math.sin(loop.a0)*loop.rx,Math.cos(loop.a0)*loop.rz);
      loop.dir=ahead.dot(t0)>=0?1:-1; // circle the way the dragon is already facing
    }
    if(state==='land'){
      landFrom.copy(pos);touchedDown=false;dive=0;diveRoar=0;
      const aheadSpot=pos.clone().add(fromYaw().multiplyScalar(stageKey==='elder'?2.1:1.1));
      landSpot.copy(nav.nearest(stageKey==='elder'?aheadSpot:loopPoint(loop.a0+loop.dir*(Math.PI*2+.35))));
    }
    if(state==='fall')voice.play('sigh');
    if(state==='sleep'){voice.play('snore');zTimer=.15;spawnZzz();}
    if(state==='dig'){voice.play('dig');puff(1.55);nextStep=.42;}
    if(state==='wake'){voice.play('dig');puff(1.85);nextStep=.45;setTimeout(()=>voice.play('yawn'),900);setTimeout(()=>guide.say('Доброе утро!',2.6),1500);}
    if(state==='eat')voice.play('berry');
    if(state==='fire')fireIntensity=1.0;
    if(state==='walk'||state==='seek'){
      from.copy(pos);
      if(state==='walk'){walkTurn=(walkTurn+1)%stops.length;dest.set(...stops[walkTurn])}
      else dest.copy(mealStand);
      route=nav.path(pos,dest);lengths=[0];walkLength=0;
      for(let i=1;i<route.length;i++){walkLength+=route[i-1].distanceTo(route[i]);lengths.push(walkLength)}
      limit=Math.max(.75,walkLength/stage.walk);
    }
  }

  function eggHint(){hint.textContent='Сначала постучи по яйцу — малыш вот-вот проснётся';egg.tap&&null}
  function eggTap(){
    voice.start();const n=egg.tap();const top=egg.top();
    voice.play('pop',n);games.burst(top,0xffe6a0,8+n*4,1.2+n*.4,.6);pulseHeart.boost(.35*n);
    mood.textContent=['','Яйцо шевельнулось!','Трещинки светятся…','Сейчас вылупится!'][Math.min(3,n)];
    if(n>=3)setTimeout(hatch,380);
  }
  function hatch(){
    egg.hatch();eggMode=false;try{localStorage.setItem('toysberry.kochkar.hatched','1')}catch{}
    pos.copy(eggSpot);facing=Math.atan2(camera.position.x-pos.x,camera.position.z-pos.y);
    pose.visible=true;evoT=0;evoFrom=.25;
    const c=egg.top();games.burst(c,0xffe39a,46,3.2,1.2);games.burst(c,0x8ff0c0,26,2.4,.9);games.shockwave(c,0xffe3a0,4.5,false);
    pulseHeart.boost(1.6);voice.play('win');voice.play('hatch');setTimeout(()=>start('purr',2.8),900);start('idle',.9);mood.textContent='Вылупился малыш Кочкарь!';
    setTimeout(()=>guide.say('Привет! Я Кочкарь!',3.4),1300);
  }
  function backToEgg(){
    egg.reset();eggMode=true;try{localStorage.setItem('toysberry.kochkar.hatched','0')}catch{}
    if(stageKey!=='baby')useStage('baby');markStage();
    pending=false;berries.visible=false;feed.disabled=false;feed.textContent='Ягоды';burial.value=0;
    pos.copy(eggSpot);pose.visible=false;start('egg',99);guide.reset();
  }
  // While the egg waits, the care buttons only hint at tapping it.
  document.addEventListener('click',e=>{
    if(eggMode&&e.target.closest?.('#games-btn,#tricks-btn,#sleep-btn,#feed,#st-feed-btn,#st-sleep-btn')){e.stopPropagation();e.preventDefault();eggHint()}
  },true);

  function decide(){
    if(eggMode){start('egg',99);return}
    if(games.isActive()){start('idle',4);return}
    if(pending){if(phase==='sleep'||phase==='dig'){queuedWake=true;start('wake',1.55)}else start('seek',1);return}
    // while the first-minutes guide runs he stays close by: no naps underground, no flights away
    if(!guide.active()&&clock>=sleepWait){sleepWait=clock+52+Math.random()*9;start('dig',2.25);return}
    if(!guide.active()&&clock>=flightWait){flightWait=clock+39+Math.random()*9;if(stage.fly){start('takeoff',1.15);return}}
    visits++;if(visits%3===0)start('grumble',2.15);else start('walk',2);
  }

  function advance(){
    if(games.isActive()){start('idle',4);return}
    switch(phase){
      case 'takeoff':start('fly',stage.flyTime);break;
      case 'fly':landHeight=flightHeight;start('land',1.8);break;
      case 'land':start('idle',2.4);break;
      case 'fall':start('recover',2.2);break;
      case 'recover':start('angry',3.15);break;
      case 'dig':start('sleep',10);break;
      case 'sleep':start('wake',1.55);break;
      case 'wake':if(queuedWake||pending){queuedWake=false;start('seek',1)}else start('idle',2);break;
      case 'seek':start('eat',2.35);break;
      case 'eat':{
        berries.visible=false;const b=upgrades.bonuses();
        games.award(0,8,true);tweakStats({satiety:24*b.feedBonus,health:6*b.feedBonus,mood:12,flame:8});
        pulseHeart.boost(.55);start('purr',2.6);
        guide.complete('feed');guide.say(['Ням! Спасибо!','Вкуснятина!','Ещё бы ягодку…'][Math.floor(Math.random()*3)]);break;
      }
      case 'purr':pending=false;feed.disabled=false;feed.textContent='Ягоды';start('idle',2);break;
      case 'walk':case 'grumble':case 'angry':case 'fire':start('idle',2+Math.random()*1.4);break;
      default:decide();
    }
  }

  feed.onclick=()=>{
    if(pending||games.isActive())return;
    voice.start();pending=true;feed.disabled=true;feed.textContent='В пути…';
    const direction=fromYaw();mealStand.copy(nav.nearest(pos.clone().addScaledVector(direction,.64*scale/3.55)));
    const spot=nav.berry(mealStand,facing,1.24*scale/3.55);
    berries.position.set(spot.x,surface(spot.x,spot.y),spot.y);berries.scale.setScalar(1);berries.visible=true;
    games.burst(berries.position.clone().add(new T.Vector3(0,.18,0)),0xff7ea8,10,1.5,.75);
    if(['idle','walk','grumble','sleep'].includes(phase))decide();
  };

  let pendingFire=null;
  function triggerFireball(){
    if(games.isActive())return;
    voice.start();
    if(['sleep','dig','wake','takeoff','fly','land','fall','recover'].includes(phase)){
      hint.textContent=phase==='sleep'?'Разбуди его ягодами или кнопкой Сон':'Дождись, пока Кочкарь приземлится';
      return;
    }
    start('fire',1.35);
    mood.textContent='Пускает огненный шар!';
    voice.play('fireball');
    pendingFire={kind:'fireball',wait:.22};
    pulseHeart.boost(.45);
    games.award(0,4,true);
    tweakStats({mood:8,energy:-5,flame:-7});
  }
  function triggerFlameBreath(){
    if(games.isActive())return;
    voice.start();
    if(['sleep','dig','wake','takeoff','fly','land','fall','recover'].includes(phase)){
      hint.textContent=phase==='sleep'?'Разбуди его ягодами или кнопкой Сон':'Дождись, пока Кочкарь приземлится';
      return;
    }
    start('fire',1.95);
    mood.textContent='Выдыхает струю пламени!';
    voice.play('fireball');
    voice.play('roar');
    pendingFire={kind:'breath',wait:.24};
    pulseHeart.boost(.62);
    games.award(0,5,true);
    tweakStats({mood:11,energy:-7,flame:-10});
  }
  const tricksSheet=document.querySelector('#tricks-sheet');
  const openTricks=()=>{if(games.isActive())return;voice.start();treeTricks.openTricksSheet()};
  document.querySelector('#tricks-btn')?.addEventListener('click',openTricks);
  document.querySelector('#moon-tricks-btn')?.addEventListener('click',openTricks);
  document.querySelector('#close-tricks')?.addEventListener('click',()=>{if(tricksSheet)tricksSheet.hidden=true});
  tricksSheet?.addEventListener('click',e=>{if(e.target===tricksSheet)tricksSheet.hidden=true});

  if(sleepBtn){
    sleepBtn.onclick=()=>{
      if(games.isActive())return;
      voice.start();
      if(phase==='sleep'||phase==='dig'){
        start('wake',1.55);
      }else if(['idle','walk','grumble','angry','purr'].includes(phase)){
        sleepWait=clock+52;
        start('dig',2.25);
      }
    };
  }

  const titleEl=document.querySelector('h1');
  const islandBtns=document.querySelectorAll('#island-switch [data-island]');
  const moonFlyBtn=document.querySelector('#moon-fly-btn');
  const moonCastBtn=document.querySelector('#moon-cast-btn');
  const moonWalkBtn=document.querySelector('#moon-walk-btn');
  const moonFeedBtn=document.querySelector('#moon-feed-btn');

  function startMoon(state,sec){
    if(!moonNeighbor)return;
    const M=moonNeighbor;
    M.phase=state;M.age=0;M.limit=sec;
    if(state==='cast')M.castFired=false;
    if(state==='takeoff')M.angle=Math.atan2(M.local.y,M.local.x);
    if(state==='land'){M.landFrom.copy(M.local);M.landH=M.height;}
    if(state==='walk'&&M.stops.length){
      M.stopIdx=(M.stopIdx+1)%M.stops.length;
      M.walkFrom.copy(M.local);
      M.walkTo.set(...M.stops[M.stopIdx]);
      const dist=M.walkFrom.distanceTo(M.walkTo);
      M.limit=Math.max(1.8,dist/.46);
    }
    if(state==='seek'){
      M.walkFrom.copy(M.local);
      M.walkTo.copy(M.mealLocal);
      const dist=M.walkFrom.distanceTo(M.walkTo);
      M.limit=Math.max(1.1,dist/.52);
    }
    if(activeIsland==='moon')mood.textContent=moonNames[state]||moonNames.idle;
  }
  function flyMoon(){
    if(!moonNeighbor||games.isActive())return;
    voice.start();
    if(['takeoff','fly','land'].includes(moonNeighbor.phase))return;
    voice.play('wing');
    startMoon('takeoff',1.1);
    tweakStats({mood:8,energy:-6},'moon');
    games.award(0,3,true);
  }
  function castMoon(){
    if(!moonNeighbor||games.isActive())return;
    voice.start();
    if(['takeoff','fly','land'].includes(moonNeighbor.phase)){
      hint.textContent='Дождись, пока Лунная приземлится';return;
    }
    voice.play('chime',treeChime++);
    startMoon('cast',2.2);
    moonNeighbor.heart.boost(1.1);
    games.award(0,4,true);
    tweakStats({mood:10,flame:12,energy:-4},'moon');
  }
  function walkMoon(){
    if(!moonNeighbor||games.isActive())return;
    voice.start();
    if(['takeoff','fly','land'].includes(moonNeighbor.phase))return;
    startMoon('walk',3.2);
    tweakStats({mood:5},'moon');
  }
  function feedMoon(){
    if(!moonNeighbor||games.isActive()||moonNeighbor.pendingMeal)return;
    voice.start();
    const M=moonNeighbor;
    if(['takeoff','fly','land'].includes(M.phase)){
      hint.textContent='Дождись, пока Лунная приземлится';return;
    }
    M.pendingMeal=true;
    if(moonFeedBtn){moonFeedBtn.disabled=true;moonFeedBtn.textContent='🫐 На поляне'}
    // Place glowing lunar berries in front of Moon Dragon on safe plateau ground
    const fdx=Math.sin(M.facing),fdz=Math.cos(M.facing);
    let bx=clamp(M.local.x+fdx*1.35,-1.2,2.1),bz=clamp(M.local.y+fdz*1.35,-1.4,1.5);
    const wy=M.surface(M.center.x+bx,M.center.z+bz);
    if(wy<M.center.y-.55){bx=.55;bz=.15;}
    M.berries.position.set(M.center.x+bx,M.surface(M.center.x+bx,M.center.z+bz),M.center.z+bz);
    M.berries.scale.setScalar(1);
    M.berries.visible=true;
    games.burst(M.berries.position.clone().add(new T.Vector3(0,.22,0)),0xd8a6ff,14,1.8,.8);
    // Stand just behind the berries facing them
    const toB=new T.Vector2(bx-M.local.x,bz-M.local.y);
    const len=toB.length();
    if(len>.95)M.mealLocal.set(bx-toB.x/len*.85,bz-toB.y/len*.85);
    else M.mealLocal.copy(M.local);
    startMoon('seek',1.6);
  }
  if(moonFlyBtn)moonFlyBtn.onclick=flyMoon;
  if(moonCastBtn)moonCastBtn.onclick=castMoon;
  if(moonWalkBtn)moonWalkBtn.onclick=walkMoon;
  if(moonFeedBtn)moonFeedBtn.onclick=feedMoon;

  function applyCamPreset(idx){
    camPresetIdx=idx%camLabels.length;
    if(camBtn)camBtn.textContent=camLabels[camPresetIdx];
    const narrow=innerWidth/innerHeight<.85;
    if(activeIsland==='moon'&&moonNeighbor){
      const M=moonNeighbor,mc=M.center,my=M.baseY;
      if(camPresetIdx===0){
        const d=narrow?14.2:12.6;
        setCameraGoal(new T.Vector3(mc.x+.58*d,my+.18*d+.35,mc.z+.78*d),new T.Vector3(mc.x,my+(narrow?-.18:.22),mc.z));
      }else if(camPresetIdx===1){
        const wx=mc.x+M.local.x,wz=mc.z+M.local.y,wy=M.carrier.position.y;
        const dist=narrow?6.4:5.3;
        setCameraGoal(
          new T.Vector3(wx+Math.sin(M.facing+.42)*dist,wy+2.15,wz+Math.cos(M.facing+.42)*dist),
          new T.Vector3(wx,wy+1.15,wz)
        );
      }else{
        const hp=M.heart.worldPos(new T.Vector3());
        const m=narrow?1.18:1;
        setCameraGoal(
          new T.Vector3(M.treePos.x+5.2*m,hp.y+1.25,M.treePos.y+5.2*m),
          new T.Vector3(lerpNum(M.treePos.x,mc.x,.42),hp.y*(narrow?.52:.66),lerpNum(M.treePos.y,mc.z,.42))
        );
      }
      return;
    }
    if(activeIsland==='dew'&&dewIsland){
      const dc=dewIsland.center,dy=dewIsland.baseY;
      const d=narrow?13.2:11.6;
      if(camPresetIdx===1){
        const cp=dewIsland.isHatched()?dewIsland.carrier.position:dewIsland.eggGroup.position;
        setCameraGoal(new T.Vector3(cp.x+3.8,cp.y+1.85,cp.z+4.2),new T.Vector3(cp.x,cp.y+.65,cp.z));
      }else{
        setCameraGoal(new T.Vector3(dc.x+.52*d,dy+.20*d+.35,dc.z+.82*d),new T.Vector3(dc.x,dy+(narrow?-.12:.25),dc.z));
      }
      return;
    }
    if(camPresetIdx===0){
      const d=narrow?14.2:12.7;
      setCameraGoal(new T.Vector3(.62*d,.16*d+.20,.76*d),new T.Vector3(0,narrow?-.32:.14,0));
    }else if(camPresetIdx===1){
      const dir=fromYaw();
      const k=Math.pow(scale/3.55,.8); // closer for the baby
      const t=new T.Vector3(pos.x,groundY+(narrow?.76:.92)*k,pos.y);
      const dist=(narrow?6.2:5.2)*k;
      setCameraGoal(new T.Vector3(pos.x+dir.x*dist+dir.y*2.2*k,groundY+2.05*k,pos.y+dir.y*dist-dir.x*2.2*k),t);
    }else{
      const hp=pulseHeart.worldPos(new T.Vector3());
      const m=narrow?1.18:1;
      setCameraGoal(new T.Vector3(treePos.x+5.4*m,hp.y+1.25,treePos.y+5.2*m),new T.Vector3(treePos.x*.55,hp.y*(narrow?.50:.65),treePos.y*.5));
    }
  }
  function lerpNum(a,b,t){return a+(b-a)*t}

  function switchIsland(which,preset=0){
    if(which==='moon'&&!moonNeighbor)return;
    if(games.isActive())return;
    if(which==='dew'){
      if(!dewIsland.isOwned()){
        if(!dewIsland.buy()){
          hint.textContent=`Нужно ${DEW_COST} ✦ Искр, чтобы открыть Остров Росинки (у тебя ${games.progress().sparks} ✦)`;
          return;
        }
        syncDewTab();
      }
    }
    builder.stopPlacing();
    activeIsland=which==='moon'?'moon':which==='dew'?'dew':'kochkar';
    document.body.classList.toggle('island-moon',activeIsland==='moon');
    document.body.classList.toggle('island-dew',activeIsland==='dew');
    islandBtns.forEach(b=>b.classList.toggle('active',b.dataset.island===activeIsland));
    if(titleEl)titleEl.textContent=activeIsland==='moon'?'Лунная':activeIsland==='dew'?'Росинка':stage.title;
    if(activeIsland==='moon'){
      mood.textContent=moonNames[moonNeighbor.phase]||moonNames.idle;
      hint.textContent='Нажми на Лунную, её Древо или кнопки внизу';
    }else if(activeIsland==='dew'){
      mood.textContent=dewIsland.isHatched()?'Малыш Росинка играет у водопада':'Лазурное яйцо светится!';
      hint.textContent=dewIsland.isHatched()?'Нажми «🫧 Брызги», «🕊 Полёт» или «🫐 Ягоды»':'Постучи по лазурному яйцу три раза!';
    }else{
      mood.textContent=names[phase]||names.idle;
      hint.textContent=eggMode?'Постучи по яйцу три раза':'Нажми на Древо или открой ✦ Игры';
    }
    renderStatsUI();
    if(!document.querySelector('#upgrade-sheet')?.hidden)builder.renderUI();
    applyCamPreset(preset);
  }
  islandBtns.forEach(b=>{b.onclick=()=>{voice.start();switchIsland(b.dataset.island,0)}});
  if(!moonGltf){const sw=document.querySelector('#island-switch');if(sw)sw.hidden=true;}

  if(camBtn)camBtn.onclick=()=>applyCamPreset(camPresetIdx+1);

  const aim=new T.Vector3(0,.14,0);
  controls.enableDamping=true;controls.enablePan=false;controls.minDistance=4.2;controls.maxDistance=24;
  controls.minPolarAngle=.40;controls.maxPolarAngle=1.60;controls.rotateSpeed=.65;

  function resize(first=false){
    const w=innerWidth,h=innerHeight,narrow=w/h<.85;
    renderer.setSize(w,h,false);camera.aspect=w/h;camera.fov=narrow?46:36;
    aim.set(0,narrow?-.32:.14,0);
    if(first){
      controls.target.copy(aim);
      const d=narrow?14.2:12.7;
      camera.position.set(.62*d,.16*d+.20,.76*d);
      controls.update();
    }
    camera.updateProjectionMatrix();
  }
  resize(true);window.addEventListener('resize',()=>resize());
  if(scale<2&&camBtn)camBtn.onclick();   // start close to the little one

  const lookRay=new T.Raycaster(),pointerTarget=new T.Vector3();let pointerLookUntil=-1;
  function updatePointerLook(e){
    const rect=canvas.getBoundingClientRect();
    if(!rect.width||!rect.height)return;
    const nx=((e.clientX-rect.left)/rect.width)*2-1,ny=1-((e.clientY-rect.top)/rect.height)*2;
    lookRay.setFromCamera(new T.Vector2(nx,ny),camera);
    const focusPos=activeIsland==='moon'&&moonNeighbor?moonNeighbor.carrier.position:carrier.position;
    const dist=camera.position.distanceTo(focusPos);
    lookRay.ray.at(Math.max(2.5,dist*.88),pointerTarget);
    pointerLookUntil=clock+3.8;
  }
  canvas.addEventListener('pointerdown',e=>{voice.start();interactionUntil=performance.now()+2200;updatePointerLook(e)});
  canvas.addEventListener('pointermove',e=>{if(isMobile)interactionUntil=performance.now()+1200;if(e.buttons>0||e.pointerType==='mouse')updatePointerLook(e)});
  canvas.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();feed.click()}});
  const petRay=new T.Raycaster();let tap=null,treeChime=0;
  canvas.addEventListener('pointerdown',e=>{tap=e.isPrimary?{x:e.clientX,y:e.clientY}:null});
  canvas.addEventListener('pointerup',e=>{
    if(!tap||Math.hypot(e.clientX-tap.x,e.clientY-tap.y)>14){tap=null;return}
    tap=null;
    if(games.isActive()){
      games.handleTap(e.clientX,e.clientY);
      return;
    }
    const nx=e.clientX/canvas.clientWidth*2-1,ny=1-e.clientY/canvas.clientHeight*2;
    petRay.setFromCamera(new T.Vector2(nx,ny),camera);
    if(builder.isPlacing()){
      builder.handleTap(petRay);
      return;
    }
    // Tap directly on Dew Island (Egg / Baby Dew Dragon / Island)!
    if(dewIsland){
      if(activeIsland==='dew'&&!dewIsland.isHatched()&&petRay.intersectObject(dewIsland.eggGroup,true).length){
        const r=dewIsland.tapEgg();
        if(r==='hatched'){
          mood.textContent='Вылупился стихийный малыш Росинка!';
          hint.textContent='Нажми «🫧 Брызги», «🕊 Полёт» или «🫐 Ягоды»';
        }else if(r){
          mood.textContent=['','Лазурное яйцо засветилось!','Брызги пробиваются сквозь скорлупу…'][Math.min(2,r)];
        }
        return;
      }
      if(activeIsland==='dew'&&dewIsland.isHatched()&&dewIsland.model&&petRay.intersectObject(dewIsland.model,true).length){
        dewIsland.breath();
        return;
      }
      if(activeIsland!=='dew'&&petRay.intersectObject(dewIsland.isle,true).length){
        switchIsland('dew',0);
        return;
      }
    }
    // Tap directly on Moon Dragon, her Lunar Heart Tree, or her Moon Island!
    if(moonNeighbor){
      if(petRay.intersectObject(moonNeighbor.model,true).length){
        if(activeIsland!=='moon'){switchIsland('moon',1);return}
        castMoon();
        return;
      }
      if(petRay.intersectObject(moonNeighbor.tree,true).length){
        if(activeIsland!=='moon'){switchIsland('moon',0);return}
        const got=treeTricks.collectHarvest('moon');
        if(got>0){hint.textContent=`Собран урожай Лунного Древа: +${got} ✦ Искр!`;return}
        moonNeighbor.heart.boost(1.3);
        voice.play('chime',treeChime++);
        const hp=moonNeighbor.heart.worldPos(new T.Vector3());
        games.burst(hp,0xd4a6ff,16,2.2,.95);
        games.shockwave(hp,0xffe494,5.4,false);
        games.award(0,2,true);
        tweakStats({flame:14,mood:8,energy:6,health:3},'moon');
        return;
      }
      if(activeIsland!=='moon'&&petRay.intersectObject(moonNeighbor.isle,true).length){
        switchIsland('moon',0);
        return;
      }
    }
    if(activeIsland==='moon'&&(petRay.intersectObject(plateau,true).length||petRay.intersectObject(tree,true).length||(!eggMode&&petRay.intersectObject(skin,false).length))){
      switchIsland('kochkar',0);
      return;
    }
    if(eggMode){if(egg.hit(petRay))eggTap();return}
    // A touch is a stroke: he purrs and is happy. Only a quick flurry of taps makes him roar - in play.
    if(['walk','idle','grumble','purr'].includes(phase)&&petRay.intersectObject(skin,false).length){
      petTaps=petTaps.filter(t=>clock-t<3.5);petTaps.push(clock);
      if(petTaps.length>=4){petTaps=[];start('angry',3.15);mood.textContent='Рычит понарошку — играет!';guide.say('Р-р-р! Я грозный!',2.4);return}
      if(phase!=='purr')start('purr',2.4);
      games.burst(carrier.position.clone().add(new T.Vector3(0,.7*scale/3.55+.35,0)),0xff8fb1,10,1.4,.7);
      tweakStats({mood:6});games.award(0,2,true);
      if(!guide.complete('pet'))guide.say(['Мрр!','Ещё погладь!','Щекотно!'][Math.floor(Math.random()*3)],2.2);
      else guide.say('Мрр! Как приятно!',2.6);
      return;
    }
    if(petRay.intersectObject(tree,true).length){
      const got=treeTricks.collectHarvest('kochkar');
      if(got>0){hint.textContent=`Собран урожай Древа Сердца: +${got} ✦ Искр!`;return}
      pulseHeart.boost(1.2);
      voice.play('chime',treeChime++);
      const hp=pulseHeart.worldPos(new T.Vector3());
      games.burst(hp,0xffca66,14,2.1,.95);
      games.shockwave(hp,0xffd070,5.2,false);
      games.award(0,2,true);
      tweakStats({flame:14,mood:6,health:3});
    }
  });

  function tick(dt){
    clock+=dt;
    skyState=sky(dt,camera,voice);
    moveMotes(clock,skyState);
    pulseHeart(clock,dt);
    tree.rotation.z=(Math.sin(clock*1.8)*.011+Math.sin(clock*3.1)*.006)*skyState.wind;

    age+=dt;if(age>=limit)advance();
    const u=Math.min(1,age/limit);let height=0,roll=0,tilt=0,bury=0;
    prevPos.copy(pos);prevFacing=facing;

    if(desiredFacing!==null){
      const diff=Math.atan2(Math.sin(desiredFacing-facing),Math.cos(desiredFacing-facing));
      facing+=diff*(1-Math.exp(-dt*9.5));
      if(Math.abs(diff)<.02)desiredFacing=null;
    }

    if(phase==='walk'||phase==='seek'){
      const along=smooth(u)*walkLength;
      pos.copy(sampleRouteAt(along));
      const eating=phase==='seek'&&u>.62;
      const ahead=eating?new T.Vector2(berries.position.x,berries.position.z):sampleRouteAt(Math.min(walkLength,along+.44));
      const dx=ahead.x-pos.x,dz=ahead.y-pos.y;
      if(Math.hypot(dx,dz)>.015){
        const targetYaw=Math.atan2(dx,dz);
        const diff=Math.atan2(Math.sin(targetYaw-facing),Math.cos(targetYaw-facing));
        const desiredVel=clamp(diff*2.9,-2.1,2.1);
        yawVel+=(desiredVel-yawVel)*(1-Math.exp(-dt*7.5));
        facing+=yawVel*dt;
      }else yawVel*=Math.exp(-dt*8);
    }else yawVel*=Math.exp(-dt*9);
    if(phase==='takeoff')height=Math.min(.46,stage.flyH*.5)*smooth((u-.32)/.68);
    wingSlip=0;dive=0;diveRoar=0;
    if(phase==='fly'){
      const isElder=stageKey==='elder';
      const lift0=Math.min(.46,loop.height*.5);
      if(isElder){
        // Wide, fast commanding sweep -> falcon wing-folded power dive -> explosive pull-out roar!
        dive=windowBellJS(u,.31,.41,.52,.61);
        diveRoar=windowBellJS(u,.55,.62,.72,.82);
        const laps=1.46;
        const speedBoost=.16*smooth((u-.29)/.34);
        const a=loop.a0+loop.dir*Math.PI*2*(laps*u+.04*smooth(u/.18)+speedBoost);
        const onLoop=loopPoint(a);
        pos.lerpVectors(flightOrigin,onLoop,smooth(u/.16));
        const climbPeak=loop.height+.82*windowBellJS(u,.16,.31,.38,.52);
        const baseH=lift0+(climbPeak-lift0)*smooth(u/.24);
        const diveDrop=-2.15*dive;
        const pullUp=.72*diveRoar;
        const wingBob=.11*Math.sin(age*5.15*stage.flap-.35)*(1-.85*dive);
        const treeDist=pos.distanceTo(treePos);
        const treeSafe=treeDist<2.4?3.2:1.35;
        height=Math.max(treeSafe,baseH+diveDrop+pullUp+wingBob);
        const next=loopPoint(a+loop.dir*.14),want=Math.atan2(next.x-pos.x,next.y-pos.y);
        const turn=Math.atan2(Math.sin(want-facing),Math.cos(want-facing));
        const yawRate=clamp(turn*4.2,-2.4,2.4);facing+=yawRate*dt;
        bank+=(clamp(yawRate*.46,-.58,.58)-bank)*(1-Math.exp(-dt*3.8));
        roll=-bank;
        // True aerodynamic pitch: climbs nose-up, plunges sleekly nose-down during wing-folded dive, snaps up on roar!
        const climbPitch=-.18*windowBellJS(u,.02,.14,.24,.36);
        const divePitch=.42*dive;
        const pullPitch=-.26*diveRoar;
        tilt=climbPitch+divePitch+pullPitch;
        flightHeight=height;
        if(u>.33&&!diveWhooshed){
          diveWhooshed=true;voice.play('wing');mood.textContent='Пикирует, сложив крылья!';
        }
        if(u>.56&&!diveRoared){
          diveRoared=true;voice.play('roar');mood.textContent='Показывает свою мощь!';
          games.burst(new T.Vector3(pos.x,groundY+height+.4,pos.y),0xffb84d,18,2.6,.95);
          games.startFlameBreath(()=>getMuzzlePose(.18),.88,1.12);
          puff(1.35,pos.x,groundY+.12,pos.y);
        }
        if(dive>.35||diveRoar>.35){
          divePuffT-=dt;
          if(divePuffT<=0){
            divePuffT=.09;
            games.burst(new T.Vector3(pos.x,groundY+height+.3,pos.y),diveRoar>.35?0xffae42:0xa8f0c6,4,1.35,.55);
          }
        }
        if(age>nextStep&&dive<.48){voice.play('wing');nextStep+=1.05/stage.flap;}
      }else{
        // Ease from the take-off spot onto the oval, fly one full lap, climbing first.
        const a=loop.a0+loop.dir*Math.PI*2*(u+.04*smooth(u/.2)),onLoop=loopPoint(a);
        pos.lerpVectors(flightOrigin,onLoop,smooth(u/.18));
        height=lift0+(loop.height-lift0)*smooth(u/.28)+.10*Math.sqrt(scale/3.55)*Math.sin(age*5.15*stage.flap-.35);
        const next=loopPoint(a+loop.dir*.12),want=Math.atan2(next.x-pos.x,next.y-pos.y);
        const turn=Math.atan2(Math.sin(want-facing),Math.cos(want-facing));
        const yawRate=clamp(turn*3.2,-1.6,1.6);facing+=yawRate*dt;
        bank+=(clamp(yawRate*.36,-.42,.42)-bank)*(1-Math.exp(-dt*3));
        roll=-bank;tilt=-.10*Math.cos(Math.PI*clamp(u/.28,0,1))*(1-smooth(u/.3));
        flightHeight=height;
        if(age>nextStep){voice.play('wing');nextStep+=1.2/stage.flap;}
      }
    }else if(phase==='land'){
      // Glide down to the landing spot, flare, touch down and absorb the weight.
      const k=smooth(u/.72);
      pos.lerpVectors(landFrom,landSpot,k);
      height=landHeight*(1-k)*(1-k*.15);
      const want=Math.atan2(landSpot.x-landFrom.x,landSpot.y-landFrom.y);
      facing+=Math.atan2(Math.sin(want-facing),Math.cos(want-facing))*(1-Math.exp(-dt*3));
      bank*=Math.exp(-dt*5);roll=-bank;tilt=-.12*windowBellJS(u,.25,.5,.62,.78);
      if(!touchedDown&&u>.72){touchedDown=true;voice.play('land');puff(1.6)}
      if(age>nextStep&&u<.7){voice.play('wing');nextStep+=.6;}
    }else bank*=Math.exp(-dt*6);
    if(phase==='fall'){height=1.28*(1-u*u)-.96*u*u;roll=.18+.24*Math.sin(Math.PI*u);tilt=.14*Math.sin(Math.PI*u);}
    if(phase==='recover'){height=-.96*(1-smooth(age/1.05));roll=.18*(1-smooth(u/.6));if(age>=.65&&nextStep<.6){voice.play('sigh');nextStep=3}}
    if(phase==='dig'){
      bury=smooth(u);
      if(age>nextStep){voice.play('dig');puff(1.45);nextStep+=.46;}
    }
    if(phase==='sleep'){
      bury=1;
      if(age>=nextStep){voice.play('snore');nextStep+=3.6;}
      zTimer-=dt;
      if(zTimer<=0){spawnZzz();zTimer=.52;}
    }
    if(phase==='wake'){
      bury=1-smooth(u);
      if(age>nextStep){puff(1.3);nextStep+=.48;}
    }
    if(phase==='eat'){tilt=.12*Math.sin(Math.PI*u);berries.scale.setScalar(1-smooth((u-.28)/.65));}

    fireIntensity=phase==='fire'?Math.max(0,Math.sin(Math.PI*clamp((u-.15)/.75,0,1))):Math.max(diveRoar*.72,fireIntensity*Math.exp(-dt*7));
    if(pendingFire){
      pendingFire.wait-=dt;
      if(pendingFire.wait<=0){
        const pf=pendingFire;pendingFire=null;
        const mp=getMuzzlePose(.12);
        const sK=Math.max(.55,Math.pow(scale/3.55,.65));
        if(pf.kind==='fireball'){
          const toP=mp.origin.clone().addScaledVector(mp.dir,3.6*sK);
          toP.y=Math.max(groundY+.65,mp.origin.y+.18);
          games.burst(mp.origin,0xffb84a,14,2.1,.85*sK);
          games.launchFireball(mp.origin,toP,()=>{
            games.triggerFlash(toP,0xff9a36,4.5);
            games.burst(toP,0xffc858,24,3.4,1.15*sK);
            games.shockwave(toP,0xffc864,6.5*sK,false);
          });
        }else if(pf.kind==='breath'){
          games.burst(mp.origin,0xffc456,16,2.4,.9*sK);
          games.startFlameBreath(()=>getMuzzlePose(.03),1.52,sK);
        }
      }
    }
    aimPitch*=Math.exp(-dt*3.5);
    aimYaw*=Math.exp(-dt*3.5);

    if(camGoal){
      const k=1-Math.exp(-dt*4.8);
      camera.position.lerp(camGoal.pos,k);
      controls.target.lerp(camGoal.target,k);
      if(camera.position.distanceTo(camGoal.pos)<.05&&controls.target.distanceTo(camGoal.target)<.04)camGoal=null;
    }else if(activeIsland==='moon'&&moonNeighbor&&!games.isActive()){
      const M=moonNeighbor,mc=M.center,my=M.baseY,mPos=M.carrier.position;
      if(camPresetIdx===1){
        const follow=new T.Vector3(mPos.x,mPos.y+1.15,mPos.z);
        const d=follow.sub(controls.target).multiplyScalar(1-Math.exp(-dt*2.8));
        controls.target.add(d);camera.position.add(d);
      }else if(camPresetIdx===0){
        const lift=M.phase==='fly'||M.phase==='takeoff'||M.phase==='land'?Math.max(0,M.height*.55):0;
        const want=new T.Vector3(mc.x+(M.phase==='fly'?M.local.x*.28:0),my+.22+lift,mc.z+(M.phase==='fly'?M.local.y*.28:0));
        const d=want.sub(controls.target).multiplyScalar(1-Math.exp(-dt*2.4));
        controls.target.add(d);camera.position.add(d);
      }
      const mFloor=M.surface(camera.position.x,camera.position.z);
      if(mFloor>mc.y-.6)camera.position.y=Math.max(camera.position.y,mFloor+.38);
    }else if(activeIsland==='dew'&&dewIsland&&!games.isActive()){
      const dc=dewIsland.center,dy=dewIsland.baseY;
      const tgt=camPresetIdx===1?(dewIsland.isHatched()?dewIsland.carrier.position:dewIsland.eggGroup.position):new T.Vector3(dc.x,dy+.25,dc.z);
      const want=new T.Vector3(tgt.x,tgt.y+(camPresetIdx===1?.65:0),tgt.z);
      const d=want.sub(controls.target).multiplyScalar(1-Math.exp(-dt*2.6));
      controls.target.add(d);camera.position.add(d);
    }else if(camPresetIdx===1&&!games.isActive()){
      // Portrait view keeps following the dragon (a small baby would otherwise walk out of frame).
      const k=Math.pow(scale/3.55,.8),follow=new T.Vector3(pos.x,groundY+height+(innerWidth/innerHeight<.85?.76:.92)*k,pos.y);
      const d=follow.sub(controls.target).multiplyScalar(1-Math.exp(-dt*2.4));
      controls.target.add(d);camera.position.add(d);
    }else if(!games.isActive()){
      const close=1-smooth((camera.position.distanceTo(controls.target)-4.3)/6);
      const lift=phase==='fly'||phase==='fall'||phase==='takeoff'||phase==='land'?Math.max(0,height+.8):0;
      const cameraLift=(aim.y+lift*(.44+.56*close)-controls.target.y)*(1-Math.exp(-dt*3));
      controls.target.y+=cameraLift;camera.position.y+=cameraLift;
      if(stageKey==='elder'&&(phase==='fly'||phase==='takeoff'||phase==='land')){
        const trackX=(aim.x+(pos.x-aim.x)*.32-controls.target.x)*(1-Math.exp(-dt*2.2));
        const trackZ=(aim.z+(pos.y-aim.z)*.32-controls.target.z)*(1-Math.exp(-dt*2.2));
        controls.target.x+=trackX;controls.target.z+=trackZ;
      }else{
        controls.target.x+=(aim.x-controls.target.x)*(1-Math.exp(-dt*1.8));
        controls.target.z+=(aim.z-controls.target.z)*(1-Math.exp(-dt*1.8));
      }
    }

    egg.update(dt);
    {const night=(skyState.hour>19.5||skyState.hour<6)?1:0;rimTint.value.setRGB(1-.25*night,.88-.05*night,.72+.25*night)}
    const rawGroundY=surfaceFast(pos.x,pos.y);
    const overIsland=rawGroundY>-1.5;
    groundY=(phase==='fly'||phase==='takeoff'||phase==='land')?(overIsland?Math.max(rawGroundY,0):0):rawGroundY;
    burial.value=bury;
    buryClip.constant=bury>.02?-(groundY-.10):100;
    if(evoT<1){evoT=Math.min(1,evoT+dt/1.1);pose.scale.setScalar(scale*(evoFrom+(1-evoFrom)*easeBack(evoT)))}
    // Live 3D Trick modifiers: Barrel Roll 360°, Joyful Air-Catch Hop, & Sky Rings Swoop!
    let extraH=0,extraRoll=0;
    if(trickFX.rollT<1.1){
      trickFX.rollT+=dt;
      const ru=Math.min(1,trickFX.rollT/1.05);
      extraRoll=Math.PI*2*smooth(ru);
      extraH+=Math.sin(Math.PI*ru)*1.35;
      if(Math.random()<.45)games.burst(carrier.position.clone().add(new T.Vector3(0,.9,0)),0xffe27a,2,1.6,.75);
    }
    if(trickFX.hopT<0.85){
      trickFX.hopT+=dt;
      extraH+=Math.sin(Math.PI*Math.min(1,trickFX.hopT/.82))*0.95;
    }
    if(trickFX.ringSwoop){
      const rs=trickFX.ringSwoop;
      rs.t+=dt;
      const su=smooth(Math.min(1,rs.t/rs.dur));
      const cur=rs.from.clone().lerp(rs.to,su);
      pos.set(cur.x,cur.z);
      height=Math.max(1.2,cur.y-groundY);
      flightHeight=height;
      if(rs.t>=rs.dur)trickFX.ringSwoop=null;
    }
    carrier.position.set(pos.x,groundY+height+extraH-scale*stage.bury*bury+.026*Math.sin(clock*1.4)*bury,pos.y);carrier.rotation.y=facing;
    if(skin)skin.castShadow=bury<.55;
    pose.rotation.set(tilt,0,roll+extraRoll);shadow.scale.setScalar(scale/3.55);shadow.position.set(pos.x,rawGroundY+.028,pos.y);shadow.rotation.z=-facing;
    shadow.material.opacity=overIsland?Math.max(0,(1-.55*Math.max(0,height)/2.4)*(1-.70*bury)):0;

    const stepDist=pos.distanceTo(prevPos);
    const turnRate=dt>1e-4?Math.atan2(Math.sin(facing-prevFacing),Math.cos(facing-prevFacing))/dt:0;
    // Live player finger / camera Look-At vector in the dragon's head frame!
    const headBaseY=groundY+1.05*(scale/3.55);
    const usePointer=clock<pointerLookUntil;
    const lx=(usePointer?pointerTarget.x:camera.position.x)-pos.x;
    const lz=(usePointer?pointerTarget.z:camera.position.z)-pos.y;
    const ly=(usePointer?pointerTarget.y:camera.position.y)-headBaseY;
    const worldAngle=Math.atan2(lx,lz);
    const relYaw=Math.atan2(Math.sin(worldAngle-facing),Math.cos(worldAngle-facing));
    const inFront=Math.abs(relYaw)<1.35;
    const lookYaw=inFront?relYaw:0;
    const lookPitch=inFront?clamp(Math.atan2(ly,Math.max(1.2,Math.hypot(lx,lz))),-.32,.38):0;
    const lookWeight=inFront?(usePointer?.92:.52):0;

    const animState=rig.update(dt,{
      phase,age,limit,u,stepDist,turnRate,height,wingSlip,
      voiceSignal:voice.jawSignal(),
      aimYaw,aimPitch,lookYaw,lookPitch,lookWeight,fireIntensity,bank,dive,diveRoar,
      onFootstep:(pawId,isFront,wp)=>{
        if(scale<2)return;   // only the big dragon thuds and raises dust
        voice.play('step');
        puff(.28,wp.x,groundY+.03,wp.z);
      },
      onShakeDust:()=>{
        if(scale<2)return;
        voice.play('dig');
        puff(.62,carrier.position.x,groundY+.45,carrier.position.z);
      }
    });
    look.update({jawDeg:animState.jawDeg,phase,fireIntensity,skyState});
    const sprout=kits[stage.model]?.sprout;
    if(sprout){
      const b=sprout.bone;b.position.copy(sprout.restPos);b.quaternion.copy(sprout.restQuat);b.scale.setScalar(1);
      if(burial.value>.01){
        carrier.updateMatrixWorld(true);
        const want=pose.children[0].getWorldQuaternion(sproutQ1).multiply(sprout.restModelQuat);   // stand upright
        b.quaternion.copy(b.parent.getWorldQuaternion(sproutQ2).invert().multiply(want));
        b.updateMatrixWorld(true);b.getWorldPosition(sproutV);
        const up=smooth(burial.value*1.4-.4);b.scale.setScalar(1+.6*up);   // a slightly bigger sprout reads as 'someone sleeps here'
        sproutV.y+=Math.max(0,groundY+.01-sproutV.y)*up;   // base just at the moss
        b.parent.worldToLocal(sproutV);b.position.copy(sproutV);
      }
      // The sprout sways like a young sapling in the island wind (a bit more when it stands alone).
      const w=(.45+.55*(skyState.wind||.6))*(1+.6*burial.value);
      sproutE.set(.16*w*Math.sin(clock*1.9)+.06*w*Math.sin(clock*3.3+1.2),0,.13*w*Math.sin(clock*1.6+.7)+.05*w*Math.sin(clock*2.9));
      b.quaternion.multiply(sproutQ1.setFromEuler(sproutE));
    }

    // Live gentle stat ticking (boosted by upgraded Nest & Heart Tree!)
    const upgB=upgrades.bonuses();
    stats.satiety=clamp(stats.satiety-dt*.08,8,100);
    stats.flame=clamp(stats.flame+dt*.45*upgB.flameBonus,10,100);
    if(phase==='sleep'){
      stats.energy=clamp(stats.energy+dt*4.5*upgB.sleepBonus,10,100);
      stats.health=clamp(stats.health+dt*1.8*upgB.sleepBonus,10,100);
      stats.mood=clamp(stats.mood+dt*.8*upgB.sleepBonus,10,100);
    }else if(phase==='fly'||phase==='takeoff'){
      stats.energy=clamp(stats.energy-dt*1.4,10,100);
    }else if(phase==='walk'){
      stats.energy=clamp(stats.energy-dt*.18,10,100);
    }
    statsSaveTimer+=dt;
    if(statsSaveTimer>3){
      statsSaveTimer=0;
      const lvl=Math.min(6,1+Math.floor(games.progress().bond/45));
      const want=lvl>=5?'elder':lvl>=3?'teen':'baby';
      if(baby&&!eggMode&&STAGE_ORDER.indexOf(want)>STAGE_ORDER.indexOf(stageKey)&&!games.isActive()&&['idle','walk','grumble','purr'].includes(phase))evolve(want);
      try{localStorage.setItem(STATS_KEY,JSON.stringify(stats))}catch{}
      renderStatsUI();
      // Autonomous proud repeat of learned tricks (Rank 2+) when idle!
      if(!eggMode&&activeIsland==='kochkar'&&!games.isActive()&&!treeTricks.isTraining()&&!guide.active()&&phase==='idle'&&clock>interactionUntil+26){
        const pick=treeTricks.pickAutoTrick();
        if(pick){
          interactionUntil=clock+34;
          treeTricks.performTrick(pick.id,false,true);
          guide.say(Math.random()<.5?'Смотри, чему ты меня научил!':'Повторяю наш трюк! ✨',3.0);
        }
      }
    }

    if(!['sleep','dig','wake'].includes(phase)){
      carrier.updateMatrixWorld(true);let adjustment=0;clearance=Infinity;
      for(const k in pawGap)pawGap[k]=1;
      for(const i of feet.values()){
        skin.getVertexPosition(i,contactPoint).applyMatrix4(skin.matrixWorld);
        const gap=contactPoint.y-nav.height(contactPoint.x,contactPoint.z);
        clearance=Math.min(clearance,gap);adjustment=Math.max(adjustment,-gap);
        const leg=pawOf(i);pawGap[leg]=Math.min(pawGap[leg],gap);
      }
      // A paw that would sink bends its own leg a little (next frame); it straightens when lifted.
      for(const k in pawGap){
        const f=rig.legFlex,g=pawGap[k];
        // Spring toward 'paw just touching': bend when sinking, straighten when the paw floats.
        f[k]=Math.max(0,Math.min(1,f[k]+clamp(-(g+.004*scale/3.55)/(.1*scale/3.55),-1,1)*dt*7));
      }
      // Smooth downward relaxation, instant upward lift so paws never clip terrain OR jitter
      // Rise a little slower and settle slower, so a paw brushing the moss doesn't bounce the whole body.
      adjustment=Math.min(Math.max(0,adjustment-.05*scale/3.55),.12*scale/3.55); // the legs take up small dips themselves
      smoothAdj+=(adjustment-smoothAdj)*(1-Math.exp(-dt*(adjustment>smoothAdj?16:5)));
      carrier.position.y+=smoothAdj;clearance+=smoothAdj;
    }else{smoothAdj=0;for(const k in rig.legFlex)rig.legFlex[k]=0}

    // Update flying earth clods
    for(let i=clods.length-1;i>=0;i--){
      const d=clods[i];d.t+=dt;
      if(d.t>=d.max){clods.splice(i,1);continue}
      const p=d.t/d.max;
      dummy.position.set(d.x+d.dx*d.t,d.y+d.dy*d.t-3.1*d.t*d.t,d.z+d.dz*d.t);
      dummy.scale.setScalar(d.size*(1-p));
      dummy.rotation.set(d.t*4.5,i,d.t*3);
      dummy.updateMatrix();grit.setMatrixAt(i,dummy.matrix);
    }
    grit.count=clods.length;
    if(grit.count)grit.instanceMatrix.needsUpdate=true;

    // Update billowing volumetric dust clouds
    for(let i=dustClouds.length-1;i>=0;i--){
      const c=dustClouds[i];c.t+=dt;
      if(c.t>=c.max){scene.remove(c.sp);c.mat.dispose();dustClouds.splice(i,1);continue}
      const p=c.t/c.max,ease=1-Math.pow(1-p,2);
      c.sp.position.x+=c.vx*dt*(1-.65*p);
      c.sp.position.y+=c.vy*dt*(1-.5*p);
      c.sp.position.z+=c.vz*dt*(1-.65*p);
      c.sp.scale.setScalar(c.s0+(c.s1-c.s0)*ease);
      c.mat.opacity=(p<.18?p/.18:1-(p-.18)/.82)*.62;
    }

    // Update floating sleeping Zzz sprites
    for(let i=zSprites.length-1;i>=0;i--){
      const z=zSprites[i];z.t+=dt;
      if(z.t>=z.max){scene.remove(z.sp);z.mat.dispose();zSprites.splice(i,1);continue}
      const p=z.t/z.max;
      z.sp.position.x=z.baseX+z.driftX*z.t+Math.sin(z.t*2.4+z.phase)*.18*(z.rise||1);
      z.sp.position.y+=.52*dt*(z.rise||1);
      z.sp.position.z=z.baseZ+z.driftZ*z.t+Math.cos(z.t*2.0+z.phase)*.14*(z.rise||1);
      const sc=z.maxScale*(.42+.78*smooth(p/.55));
      z.sp.scale.setScalar(sc);
      z.mat.opacity=p<.16?p/.16:Math.max(0,1-(p-.45)/.55);
    }

    // Full living Neighboring Moon Island + Lunar Heart Tree + Interactive Moon Elder Dragon!
    if(moonNeighbor){
      const M=moonNeighbor;
      M.heart(clock,dt);
      M.tree.rotation.z=(Math.sin(clock*1.6+.8)*.011+Math.sin(clock*2.9)*.006)*(skyState.wind||.6);
      // Animate starlight motes rising around the Lunar Heart Tree
      const mo=M.motes.orig,mcArr=M.motes.coords;
      for(let i=0;i<mo.length;i++){
        const [ox,oy,oz,k,isT]=mo[i];
        if(isT){
          const rise=((clock*.24+k)%2.9);
          mcArr[3*i]=ox+.34*Math.sin(clock*.68+k);mcArr[3*i+1]=M.baseY+.45+rise;mcArr[3*i+2]=oz+.30*Math.cos(clock*.52+k);
        }else{
          mcArr[3*i]=ox+.32*Math.sin(clock*.28+k);mcArr[3*i+1]=oy+.22*Math.sin(clock*.65+k);mcArr[3*i+2]=oz+.26*Math.cos(clock*.38+k);
        }
      }
      M.motes.geo.attributes.position.needsUpdate=true;
      M.motes.pts.material.uniforms.t.value=clock;

      M.age+=dt;M.runeU.uTime.value=clock;
      const mu=Math.min(1,M.age/M.limit);
      M.prevLocal.copy(M.local);
      const prevMFacing=M.facing;
      let mCast=0,mDive=0;
      if(M.phase==='walk'||M.phase==='seek'){
        const k=smooth(mu);
        M.local.lerpVectors(M.walkFrom,M.walkTo,k);
        const targetPt=M.phase==='seek'&&mu>.62
          ?new T.Vector2(M.berries.position.x-M.center.x,M.berries.position.z-M.center.z)
          :M.walkTo;
        const dx=targetPt.x-M.local.x,dz=targetPt.y-M.local.y;
        if(Math.hypot(dx,dz)>.03){
          const want=Math.atan2(dx,dz);
          M.facing+=Math.atan2(Math.sin(want-M.facing),Math.cos(want-M.facing))*(1-Math.exp(-dt*5.5));
        }
        M.height*=Math.exp(-dt*6);M.bank*=Math.exp(-dt*6);M.tilt*=Math.exp(-dt*6);
      }else if(M.phase==='eat'){
        M.berries.scale.setScalar(Math.max(.001,1-smooth((mu-.25)/.65)));
        M.height*=Math.exp(-dt*6);M.bank*=Math.exp(-dt*6);M.tilt*=Math.exp(-dt*6);
      }else if(M.phase==='takeoff'){
        M.height=.55*smooth((mu-.3)/.7);
      }else if(M.phase==='fly'){
        mDive=windowBellJS(mu,.34,.44,.54,.64);
        M.angle+=dt*(.86+.66*mDive);
        const R=2.45;   // the circle stays on the open side of the island (the Lunar tree stands at x=-2.45)
        M.local.lerp(new T.Vector2(.85+Math.cos(M.angle)*R,Math.sin(M.angle)*R*.88),1-Math.exp(-dt*3));
        const tx=-Math.sin(M.angle)*R,tz=Math.cos(M.angle)*R*.88;
        const want=Math.atan2(tx,tz);
        const tr=Math.atan2(Math.sin(want-M.facing),Math.cos(want-M.facing));
        M.facing+=tr*(1-Math.exp(-dt*4));
        M.bank+=(clamp(tr*1.1,-.5,.5)-M.bank)*(1-Math.exp(-dt*3.5));
        M.height=Math.max(1.05,2.55-1.15*mDive+.12*Math.sin(M.age*4.4));
        M.tilt=.32*mDive;
      }else if(M.phase==='land'){
        const k=smooth(mu/.75);
        M.local.lerpVectors(M.landFrom,new T.Vector2(.45,0),k);
        M.height=M.landH*(1-k)*(1-k*.15);
        M.bank*=Math.exp(-dt*5);M.tilt=-.12*Math.sin(Math.PI*k);
      }else if(M.phase==='cast'){
        mCast=smooth(mu/.28)*(1-smooth((mu-.72)/.28));
        M.height*=Math.exp(-dt*6);M.tilt*=Math.exp(-dt*6);
        if(!M.castFired&&mu>=.30){
          M.castFired=true;
          const mp=new T.Vector3();M.rig.getMouthWorld(mp,new T.Vector3());
          const fxPos=mp.clone().add(new T.Vector3(Math.sin(M.facing)*.75,.15,Math.cos(M.facing)*.75));
          games.burst(fxPos,0xd8a8ff,24,2.8,1.05);
          games.burst(M.rig.getCrescentWorld(new T.Vector3()),0xffe494,14,1.9,.8);
          games.shockwave(new T.Vector3(fxPos.x,M.carrier.position.y+.06,fxPos.z),0xb48cff,3.6,true);   // a flat lilac wave over the grass (a camera-facing ring read as a white bubble)
        }
      }else{
        const lookAtX=activeIsland==='moon'?camera.position.x:pos.x;
        const lookAtZ=activeIsland==='moon'?camera.position.z:pos.y;
        const want=Math.atan2(lookAtX-(M.center.x+M.local.x),lookAtZ-(M.center.z+M.local.y));
        M.facing+=Math.atan2(Math.sin(want-M.facing),Math.cos(want-M.facing))*(1-Math.exp(-dt*1.8));
        M.height*=Math.exp(-dt*6);M.bank*=Math.exp(-dt*6);M.tilt*=Math.exp(-dt*6);
      }
      // Keep clear of the tree and the rocks: anything lower than an obstacle's top is pushed out of its circle
      // (the body is long, so the dragon's own size is part of the radius).
      for(const a of M.avoid){
        if(M.height>a.top)continue;
        const dx=M.local.x-a.x,dz=M.local.y-a.z,d=Math.hypot(dx,dz),r=M.height>.3&&a.rFly?a.rFly:a.r;   // the crown is wider than the trunk
        if(d<r&&d>1e-4){const k=1-Math.exp(-dt*(M.phase==='fly'?6:12));M.local.x+=dx/d*(r-d)*k;M.local.y+=dz/d*(r-d)*k}
      }
      if(M.age>=M.limit){
        if(M.phase==='takeoff')startMoon('fly',7.6);
        else if(M.phase==='fly')startMoon('land',1.7);
        else if(M.phase==='seek')startMoon('eat',2.2);
        else if(M.phase==='eat'){
          M.berries.visible=false;M.pendingMeal=false;
          if(moonFeedBtn){moonFeedBtn.disabled=false;moonFeedBtn.textContent='Ягоды'}
          voice.play('berry');
          M.heart.boost(.9);
          games.burst(M.carrier.position.clone().add(new T.Vector3(0,1.2,0)),0xffe296,18,2.2,.9);
          games.award(0,8,true);
          tweakStats({satiety:24,health:6,mood:14,flame:10},'moon');
          startMoon('cast',1.8);
        }else if(M.phase==='idle'){
          M.cycle=(M.cycle+1)%3;
          if(M.cycle===1)startMoon('walk',3.2);
          else if(M.cycle===2)startMoon('cast',2.2);
          else startMoon('takeoff',1.1);
        }else startMoon('idle',6.8);
      }
      // Gentle live stats ticking for Moon Dragon too
      moonStats.satiety=clamp(moonStats.satiety-dt*.06,10,100);
      moonStats.flame=clamp(moonStats.flame+dt*.35,10,100);
      if(M.phase==='fly')moonStats.energy=clamp(moonStats.energy-dt*.9,10,100);
      else moonStats.energy=clamp(moonStats.energy+dt*.6,10,100);

      const wx=M.center.x+M.local.x,wz=M.center.z+M.local.y;
      const rawMY=M.surface(wx,wz);
      const overMoon=rawMY>M.center.y-.8;
      const mgY=M.phase==='fly'||M.phase==='takeoff'||M.phase==='land'?(overMoon?Math.max(rawMY,M.baseY):M.baseY):rawMY;
      M.carrier.position.set(wx,mgY+M.height,wz);
      M.carrier.rotation.y=M.facing;
      M.pose.rotation.set(M.tilt,0,-M.bank);
      M.shadow.position.set(wx,rawMY+.03,wz);
      M.shadow.rotation.z=-M.facing;
      M.shadow.material.opacity=overMoon?Math.max(0,1-.55*Math.max(0,M.height)/2.4):0;

      const mRigPhase=M.phase==='seek'?'walk':M.phase;
      const mTurnRate=dt>1e-4?Math.atan2(Math.sin(M.facing-prevMFacing),Math.cos(M.facing-prevMFacing))/dt:0;
      const mlx=camera.position.x-wx,mlz=camera.position.z-wz,mly=camera.position.y-(mgY+M.height+1.45);
      const mRel=Math.atan2(Math.sin(Math.atan2(mlx,mlz)-M.facing),Math.cos(Math.atan2(mlx,mlz)-M.facing));
      const mFront=Math.abs(mRel)<1.4;
      const mAnim=M.rig.update(dt,{
        phase:mRigPhase,age:M.age,limit:M.limit,u:mu,
        stepDist:M.local.distanceTo(M.prevLocal),
        turnRate:mTurnRate,
        bank:M.bank,dive:mDive,
        lookYaw:mFront?mRel:0,
        lookPitch:mFront?clamp(Math.atan2(mly,Math.max(1.2,Math.hypot(mlx,mlz))),-.3,.35):0,
        lookWeight:mFront?.65:0,
        castPower:mCast
      });
      M.look.update({blink:mAnim.blink,skyState});
      M.look.uniforms.cartoonMode.value=cartoonMode.value;
      M.look.uniforms.castGlow.value+=(mCast-M.look.uniforms.castGlow.value)*(1-Math.exp(-dt*7));
      M.runeU.uPulse.value=M.look.uniforms.castGlow.value;
      M.light.intensity=1.55+mCast*3.2;
      if(statsSaveTimer>2.9){try{localStorage.setItem(MOON_STATS_KEY,JSON.stringify(moonStats))}catch{}}
    }

    for(const g of guests)updateGuest(g,dt);
    games.update(dt,clock);
    {
      const gameOn=games.isActive();
      if(wasGameActive&&!gameOn&&!eggMode){if(!guide.complete('game'))guide.say('Здорово поиграли!',2.6);else guide.say('Ура! Ещё поиграем?',2.8)}
      wasGameActive=gameOn;
      if(!eggMode&&builder.hasPier('kochkar'))guide.complete('build');
      if(!eggMode&&phase==='idle'&&stats.satiety<35&&clock-lastHungry>45&&!pending){lastHungry=clock;guide.say('Я проголодался…',3)}
      let head=null;
      if(!eggMode&&activeIsland!=='moon'&&pose.visible&&rig.nodes?.head){
        rig.nodes.head.getWorldPosition(headV);headV.y+=.25*scale/3.55+.12;headV.project(camera);
        if(headV.z<1&&Math.abs(headV.x)<1.1&&Math.abs(headV.y)<1.1){headScreen.x=(headV.x+1)/2*innerWidth;headScreen.y=(1-headV.y)/2*innerHeight;head=headScreen}
      }
      let eggPt=null;
      if(eggMode&&activeIsland!=='moon'&&!document.querySelector('#games-sheet:not([hidden]),#upgrade-sheet:not([hidden])')){
        headV.copy(egg.top()).project(camera);
        if(headV.z<1&&Math.abs(headV.x)<1&&Math.abs(headV.y)<1)eggPt={x:(headV.x+1)/2*innerWidth,y:(1-headV.y)/2*innerHeight};
      }
      guide.update(dt,clock,{head,egg:eggPt,hatched:!eggMode&&activeIsland!=='moon',busy:gameOn||['sleep','dig','fly','takeoff','land'].includes(phase)});
    }
    upgrades.update(dt,clock);
    builder.update(dt,clock,skyState);
    treeTricks.update(dt,clock);
    dewIsland.update(dt,clock,skyState);

    if(activeIsland==='moon'&&moonNeighbor&&!games.isActive()){
      mood.textContent=moonNames[moonNeighbor.phase]||moonNames.idle;
      if(clock>6)hint.textContent='Твой Лунный остров · Нажми на Древо, Лунную или кнопки внизу';
    }else if(activeIsland==='dew'&&dewIsland&&!games.isActive()){
      mood.textContent=dewIsland.isHatched()?'Малыш Росинка резвится у водопада':'Лазурное яйцо ждёт тебя';
      hint.textContent=dewIsland.isHatched()?'Нажми «🫧 Брызги», «🕊 Полёт» или «🫐 Ягоды»':'Постучи по лазурному яйцу три раза!';
    }else if(eggMode)hint.textContent=egg.taps?'Ещё! Постучи по яйцу':'Постучи по яйцу три раза';
    else if(guide.active()&&!games.isActive())hint.textContent=guide.hint();
    else if(clock>10&&!games.isActive()){
      hint.textContent=phase==='sleep'?'Храпит под мхом · Разбуди ягодами':phase==='recover'?'Он бережёт больное крыло':'Нажми на Древо, соседний Лунный остров или ✦ Игры';
    }
  }

  function clamp(x,a,b){return Math.max(a,Math.min(b,x))}
  function windowBellJS(t,a,b,c,d){return smooth((t-a)/(b-a))*(1-smooth((t-c)/(d-c)))}

  start(eggMode?'egg':'idle',eggMode?99:3.2);loading.hidden=true;
  // Coming back: he turns to you and says hello (how warmly depends on how long you were away); a gift after half a day.
  {const hello=guide.greeting(!eggMode);if(hello)setTimeout(()=>{if(eggMode||games.isActive())return;
    desiredFacing=Math.atan2(camera.position.x-pos.x,camera.position.z-pos.y);start('purr',2.8);guide.say(hello.text,3.6);
    if(hello.gift){games.award(hello.gift,0,false);hint.textContent=`Подарок за возвращение: +${hello.gift} ✦`}},1600)}let last=performance.now(),manual=false,frameIdx=0;
  // Frame pacing on phones: full frame rate while something moves (a touch, a mini-game, the dragon walking or
  // flying); a steady 30 fps only when everything is calm, to keep the phone cool. A frame is skipped only when it
  // comes clearly early: rAF times jitter by a millisecond, and a hard 33 ms cut dropped frames at random (stutter).
  // If frames still come slow, the picture renders slightly smaller instead of stuttering, and grows back later.
  const basePR=Math.min(devicePixelRatio,isMobile?1.25:1.75);let pr=basePR,slowFor=0,fastFor=0,avgMs=16.7;
  function frame(t){
    requestAnimationFrame(frame);
    if(document.hidden||manual)return;
    const busy=games.isActive()||t<interactionUntil+2500||!['idle','sleep','egg','dig'].includes(phase)||activeIsland==='moon'&&moonNeighbor&&moonNeighbor.phase!=='idle';
    const minInterval=isMobile&&!busy?33:0;
    const elapsed=t-last;
    if(elapsed<minInterval-4)return;
    const dt=Math.min(.12,elapsed/1000);last=t;
    if(!minInterval&&elapsed<100){
      avgMs+=(elapsed-avgMs)*.08;
      if(avgMs>23){slowFor+=elapsed;fastFor=0}else if(avgMs<17.5){fastFor+=elapsed;slowFor=0}else{slowFor=fastFor=0}
      const floor=isMobile?.72:1;
      if(slowFor>1500&&pr>floor){pr=Math.max(floor,pr-.1);renderer.setPixelRatio(pr);slowFor=0;avgMs=16.7}
      else if(fastFor>6000&&pr<basePR){pr=Math.min(basePR,pr+.05);renderer.setPixelRatio(pr);fastFor=0}
    }
    tick(dt);controls.update();nav.guardCamera(camera,controls.target);
    if(isMobile&&(frameIdx++%2===0))renderer.shadowMap.needsUpdate=true;
    renderer.render(scene,camera);
  }

  // ---- Filming only: a neighbour's dragon for the "visit your friends" shot ----
  // Visiting other players is not in the MVP yet; for the trailer the neighbour is our own
  // model, recoloured, with its own motion rig, standing on an island whose Heart Tree blooms pink.
  const guests=[];
  async function addGuest({model='dragon',x=0,z=0,facing=0,scale=3.2,hue={from:.07,to:.6,width:.13,sat:1.15}}){
    const s=(await read(model)).scene;
    s.traverse(n=>{if(n.isMesh){n.castShadow=true;n.frustumCulled=false}});
    const r=createDragonMotion(s,{weakHindFoot:model==='dragon'});
    if(model==='baby'){r.setPlayful(1);r.setBody({neck:.45,tuck:.5});r.setStride(.22)}
    const lk=model==='dragon'?enhanceDragonLook(s,{value:0},r.nodes):{update(){}};
    hueShift(s,{value:1},hue);addRim(s,model==='dragon'?.2:.26,model==='dragon'?0:.03);
    const holder=new T.Group(),inner=new T.Group();holder.add(inner);inner.add(s);inner.scale.setScalar(scale);scene.add(holder);
    const g={holder,rig:r,look:lk,phase:'idle',age:0,limit:99,x,z,facing};
    holder.position.set(x,surface(x,z),z);holder.rotation.y=facing;guests.push(g);return guests.length-1;
  }
  function updateGuest(g,dt){
    g.age+=dt;if(g.age>g.limit){g.phase='idle';g.age=0;g.limit=99}
    const st=g.rig.update(dt,{phase:g.phase,age:g.age,limit:g.limit,u:Math.min(1,g.age/g.limit),stepDist:0,turnRate:0,height:0,wingSlip:0,
      voiceSignal:g.phase==='angry'?Math.max(0,Math.sin(Math.PI*Math.min(1,g.age/1.4))):0,aimYaw:0,aimPitch:0,fireIntensity:0,bank:0,onFootstep(){}});
    g.look.update({jawDeg:st.jawDeg,phase:g.phase,fireIntensity:0,skyState});
  }
  // the Heart Tree's leaves turn from green to cherry-blossom pink while treeBloom is 1
  hueShift(tree,treeBloom,{from:.3,to:.93,width:.14,sat:1.25});

  // ---- Photo-Postcard Mode (📷 clean framed snapshot + PNG save / Share!) ----
  {
    const photoBtn=document.querySelector('#photo-btn');
    const photoSheet=document.querySelector('#photo-sheet');
    const photoPrev=document.querySelector('#photo-preview');
    const photoSave=document.querySelector('#photo-save');
    const photoShare=document.querySelector('#photo-share');
    const photoClose=document.querySelector('#close-photo');
    let lastPhotoUrl='';
    function snapPostcard(){
      voice.start();voice.play('chime',5);
      renderer.render(scene,camera);
      const src=renderer.domElement;
      const out=document.createElement('canvas');
      out.width=src.width;out.height=src.height;
      const cx=out.getContext('2d');
      cx.drawImage(src,0,0);
      // Warm golden painterly vignette border + title crest
      const pad=Math.round(Math.min(out.width,out.height)*.024);
      cx.strokeStyle='rgba(246,210,122,0.85)';cx.lineWidth=Math.max(3,Math.round(pad*.25));
      cx.strokeRect(pad,pad,out.width-pad*2,out.height-pad*2);
      const fs=Math.max(20,Math.round(out.height*.046));
      cx.font=`700 ${fs}px Georgia,"Times New Roman",serif`;
      cx.fillStyle='rgba(12,24,18,0.62)';
      const tag=`Древо Драконов · ${titleEl?.textContent||'Кочкарь'}`;
      const tw=cx.measureText(tag).width+fs*1.2;
      const bx=pad*1.7,by=out.height-pad*1.7-fs*1.45;
      cx.beginPath();cx.roundRect?.(bx,by,tw,fs*1.4,fs*.7);cx.fill();
      cx.fillStyle='#ffe8a8';cx.fillText(tag,bx+fs*.6,by+fs*.98);
      lastPhotoUrl=out.toDataURL('image/png');
      if(photoPrev)photoPrev.src=lastPhotoUrl;
      if(photoSheet)photoSheet.hidden=false;
    }
    if(photoBtn)photoBtn.onclick=snapPostcard;
    if(photoClose)photoClose.onclick=()=>{if(photoSheet)photoSheet.hidden=true};
    if(photoSheet)photoSheet.addEventListener('click',e=>{if(e.target===photoSheet)photoSheet.hidden=true});
    if(photoSave)photoSave.onclick=()=>{
      if(!lastPhotoUrl)return;
      const a=document.createElement('a');a.href=lastPhotoUrl;a.download='dragon-tree-postcard.png';a.click();
    };
    if(photoShare)photoShare.onclick=async()=>{
      if(!lastPhotoUrl)return;
      try{
        if(window.AndroidApp?.share){window.AndroidApp.share('Древо Драконов',lastPhotoUrl);return}
        const blob=await (await fetch(lastPhotoUrl)).blob();
        const file=new File([blob],'dragon-tree-postcard.png',{type:'image/png'});
        if(navigator.canShare?.({files:[file]})){await navigator.share({title:'Древо Драконов',files:[file]});return}
      }catch{}
      photoSave?.click();
    };
  }

  if(location.search.includes('qa=1'))window.koa={
    bounds(){carrier.updateMatrixWorld(true);skin.computeBoundingBox();const box=skin.boundingBox.clone().applyMatrix4(skin.matrixWorld);return {ground:groundY,root:carrier.position.y,low:box.min.y,high:box.max.y,local:pose.position.toArray(),bind:skin.bindMode};},
    step(s,render=true){manual=true;for(let left=s;left>1e-8;left-=1/30)tick(Math.min(left,1/30));controls.update();if(isMobile)renderer.shadowMap.needsUpdate=true;if(render)renderer.render(scene,camera);return this.status()},
    status(){return {phase,age,pos:pos.toArray(),safe:nav.valid(pos.x,pos.y),clearance,bones:skeleton.visible,groundY,burial:burial.value,camera:camera.position.toArray(),sky:skyState,triangles:renderer.info.render.triangles,treeY:tree.position.y,game:games.type(),jawDeg:rig.getJawDeg(),zzz:zSprites.length,dust:dustClouds.length,stats:{...stats},progress:games.progress()}},
    games,
    upgrades,
    builder,
    treeTricks,
    dewIsland,
    tuck:rig.tuck,
    flex:rig.legFlex,
    get dragon(){return pose.children[0]},
    stage:k=>{if(k)useStage(k);return stageKey},
    style:m=>{if(m)setDragonStyle(m);return cartoonMode.value>.5?'toon':'wow'},
    visitMoon(){switchIsland('moon',0);return true},
    switchIsland:(w,p=0)=>{switchIsland(w,p);return activeIsland},
    moonAct:(p,s=8)=>{if(!moonNeighbor)return false;startMoon(p,s);return moonNeighbor.phase},
    moonFeed:()=>{feedMoon();return true},
    moonCast:()=>{castMoon();return true},
    moonFly:()=>{flyMoon();return true},
    // Which paw vertex is lowest under the ground right now (for tuning contact).
    contact(){carrier.updateMatrixWorld(true);let worst=null;for(const i of feet.values()){skin.getVertexPosition(i,contactPoint).applyMatrix4(skin.matrixWorld);const gap=contactPoint.y-nav.height(contactPoint.x,contactPoint.z);if(!worst||gap<worst.gap)worst={gap:+gap.toFixed(3),i,local:[points.getX(i),points.getY(i),points.getZ(i)].map(v=>+v.toFixed(3))}}return {lift:+smoothAdj.toFixed(3),worst}},
    // Filming helpers (trailer): drive the story and the camera directly.
    tapEgg(){if(eggMode)eggTap();return egg.taps},
    place(x,z,f){pos.set(x,z);prevPos.copy(pos);facing=f;desiredFacing=null;route=[];},
    clearFeed(){pending=false;berries.visible=false;feed.disabled=false;feed.textContent='Ягоды'},
    hatchNow(){if(eggMode)hatch()},
    eggReset(){backToEgg()},
    feedNow(){feed.click()},fireNow(){triggerFireball()},breathNow(){triggerFlameBreath()},sleepNow(){sleepBtn?.onclick?.()},
    evolveTo(k){evolve(k)},
    cam(p,t){camGoal=null;camera.position.set(...p);controls.target.set(...t);controls.update();camera.lookAt(...t)},
    where(){return {pos:[pos.x,groundY,pos.y],facing,height:carrier.position.y,tree:[treePos.x,treePos.y],egg:[eggSpot.x,eggSpot.y],heart:pulseHeart.worldPos(new T.Vector3()).toArray()}},
    ui(show){document.body.classList.toggle('film-clean',!show)},
    sparks(n){games.progress().sparks=n},
    buy(id){upgrades.buy(id)},
    // any hour (0..24) and weather (-1 auto, 0 clear .. 4 storm), even between the menu presets
    sky(h,w){for(const [id,v] of [['#hour',h],['#weather',w]]){if(v==null)continue;const s=document.querySelector(id),val=String(v);
      if(![...s.options].some(o=>o.value===val))s.add(new Option(val,val));s.value=val}return skyState},
    // glide in from (fx,fz) at height h and touch down at (tx,tz)
    landAt(fx,fz,tx,tz,h,sec=2.6){pos.set(fx,fz);prevPos.copy(pos);facing=Math.atan2(tx-fx,tz-fz);desiredFacing=null;route=[];bank=0;
      landHeight=h;flightHeight=h;start('land',sec);landSpot.set(tx,tz);return phase},
    guest(o){return addGuest(o)},
    guestAct(i,state,sec=2){const g=guests[i];if(g){g.phase=state;g.age=0;g.limit=sec}},
    guestsClear(){for(const g of guests)scene.remove(g.holder);guests.length=0},
    bloom(v){treeBloom.value=v},
    eggAura(v){egg.aura(v)},
    shoot(){return games.shoot()},
    // QA helpers: start a state now, park the camera beside the dragon.
    act(state,sec=2){start(state,sec);return phase},
    fly(){flightWait=clock+60;start('takeoff',1.15);return phase},
    side(dist=6,h=.6,around=1.57,ty=.9){camGoal=null;const p=carrier.position,a=facing+around;
      controls.target.set(p.x,p.y+ty,p.z);camera.position.set(p.x+Math.sin(a)*dist,p.y+ty+h,p.z+Math.cos(a)*dist);controls.update();return [phase,+age.toFixed(2),+carrier.position.y.toFixed(2)]},
    resume(){manual=false}
  };

  document.addEventListener('visibilitychange',()=>{last=performance.now();if(document.hidden)voice.quiet();else voice.resume()});
  requestAnimationFrame(frame);
}
main().catch(e=>{console.error(e);loading.textContent='Не удалось открыть 3D-сцену. '+e.message});
