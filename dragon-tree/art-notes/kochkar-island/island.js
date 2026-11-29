import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {makeWeather} from './weather.js';
import {makeVoice} from './voice.js';
import {dressIsland} from './habitat.js';
import {heartwood} from './heart.js';
import {islandNavigation} from './navigation.js';
import {createMiniGames} from './minigames.js';
import {createDragonMotion} from './dragon-motion.js';
import {enhanceDragonLook} from './dragon-look.js';
import {createMoonMotion} from '../moon-elder/moon-motion.js';
import {enhanceMoonLook} from '../moon-elder/moon-look.js';
import {createUpgrades} from './upgrades.js';
import {createEgg} from './egg.js';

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

async function main(){
  const isMobile=/Android|iPhone|iPad|iPod/i.test(navigator.userAgent)||(matchMedia('(pointer:coarse)').matches&&innerWidth<900);
  const renderer=new T.WebGLRenderer({canvas,antialias:true,powerPreference:isMobile?'default':'high-performance'});
  renderer.setPixelRatio(Math.min(devicePixelRatio,isMobile?1.25:1.75));
  renderer.outputColorSpace=T.SRGBColorSpace;
  renderer.toneMapping=T.ACESFilmicToneMapping;
  renderer.toneMappingExposure=1.06;
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.type=isMobile?T.PCFShadowMap:T.PCFSoftShadowMap;
  renderer.localClippingEnabled=true;
  if(isMobile)renderer.shadowMap.autoUpdate=false;

  const scene=new T.Scene(),camera=new T.PerspectiveCamera(38,1,.07,180),controls=new OrbitControls(camera,canvas);
  const gltf=new GLTFLoader(),read=k=>gltf.parseAsync(Uint8Array.from(atob(data[k]),c=>c.charCodeAt(0)).buffer,'');
  const [dragon,land,treeModel,rockModel,sky,ridge,fork,grassM,fernM,flowerM,bushM,baby,moonGltf]=await Promise.all([
    read('dragon'),read('plateau'),read('elderTree'),read('rock'),makeWeather(scene,data,isMobile),
    read('ridge'),read('fork'),read('grass'),read('fern'),read('flower'),read('bush'),data.baby?read('baby'):null,data.moon?read('moon'):null
  ]);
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

  const tree=sized(treeModel.scene,3.65,'y',true);
  const treePos=new T.Vector2(-2.55,.10);
  tree.position.set(treePos.x,surface(treePos.x,treePos.y)-.04,treePos.y);
  tree.rotation.y=.91;
  const pulseHeart=heartwood(tree,treeModel.scene);
  scene.add(tree);

  const islandProto=sized(ridge.scene,10,'x',false);
  const moveMotes=await dressIsland(scene,plateau,plants,treePos,surface,data,[islandProto,sized(fork.scene,10,'x',false)],isMobile);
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
  const stats=(()=>{
    try{
      const s=JSON.parse(localStorage.getItem(STATS_KEY)||'{}');
      return {
        health:Number.isFinite(s.health)?s.health:88,
        satiety:Number.isFinite(s.satiety)?s.satiety:76,
        mood:Number.isFinite(s.mood)?s.mood:84,
        energy:Number.isFinite(s.energy)?s.energy:82,
        flame:Number.isFinite(s.flame)?s.flame:74
      };
    }catch{return {health:88,satiety:76,mood:84,energy:82,flame:74}}
  })();
  let statsSaveTimer=0;
  function tweakStats(delta){
    for(const [k,v] of Object.entries(delta)){
      if(k in stats)stats[k]=clamp(stats[k]+v,5,100);
    }
    renderStatsUI();
  }
  const statsSheet=document.querySelector('#stats-sheet');
  const bondPill=document.querySelector('#bond-pill');
  const closeStats=document.querySelector('#close-stats');
  const stFeedBtn=document.querySelector('#st-feed-btn');
  const stSleepBtn=document.querySelector('#st-sleep-btn');
  function renderStatsUI(){
    if(!statsSheet||statsSheet.hidden)return;
    for(const k of ['health','satiety','mood','energy','flame']){
      const val=Math.round(stats[k]);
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
      rankEl.textContent=`${stage.rank} · Ур. ${lvl} · ${names[phase]||'Спокоен'}`;
    }
    const wingEl=document.querySelector('#st-wing');
    if(wingEl){
      wingEl.textContent=phase==='sleep'
        ?'Крепко спит под мхом — восстанавливает силы'
        :stats.satiety<45?'Проголодался — пора угостить лесными ягодами'
        :'Правое крыло заживает · береги его';
    }
  }
  if(bondPill&&statsSheet){
    bondPill.onclick=()=>{voice.start();statsSheet.hidden=false;renderStatsUI()};
    statsSheet.addEventListener('click',e=>{if(e.target===statsSheet)statsSheet.hidden=true});
  }
  if(closeStats&&statsSheet)closeStats.onclick=()=>{statsSheet.hidden=true};
  if(stFeedBtn&&statsSheet)stFeedBtn.onclick=()=>{statsSheet.hidden=true;feed.click()};
  if(stSleepBtn&&statsSheet)stSleepBtn.onclick=()=>{statsSheet.hidden=true;sleepBtn?.click()};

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
  const camLabels=moonGltf?['Вид','Портрет','Древо','🌙 Сосед']:['Вид','Портрет','Древо'];
  function setCameraGoal(camPos,targetPos){camGoal={pos:camPos.clone(),target:targetPos.clone()}}
  controls.addEventListener('start',()=>{camGoal=null});

  // ---- Neighboring Floating Moon Sanctuary Island + Live 102-bone Moon Elder Dragon ----
  let moonNeighbor=null;
  if(moonGltf){
    const moonCenter=new T.Vector3(7.6,1.35,-8.8);
    const moonIsle=plateau.clone(true);
    moonIsle.scale.set(.74,.62,.74);
    moonIsle.position.copy(moonCenter);
    moonIsle.rotation.y=1.15;
    // Give the neighboring moon island a subtle silver-lavender twilight stone tint
    moonIsle.traverse(n=>{
      if(!n.isMesh)return;
      const src=n.material;
      if(src&&src.isMeshStandardMaterial){
        const m=src.clone();
        m.color.multiply(new T.Color(.84,.80,1.06));
        m.emissive=new T.Color(0x1b1530);
        m.emissiveIntensity=.35;
        n.material=m;
      }
      n.receiveShadow=true;
    });
    scene.add(moonIsle);
    moonIsle.updateMatrixWorld(true);
    const moonRay=new T.Raycaster();
    const moonSurface=(x,z)=>{moonRay.set(new T.Vector3(x,moonCenter.y+5,z),down);return moonRay.intersectObject(moonIsle,true)[0]?.point.y??moonCenter.y};
    const moonBaseY=moonSurface(moonCenter.x,moonCenter.z);

    // Glowing lunar rune ring crowning the neighboring island
    const moonRuneU={uTime:{value:0},uPulse:{value:0}};
    const moonRune=new T.Mesh(new T.PlaneGeometry(4.8,4.8),new T.ShaderMaterial({
      transparent:true,depthWrite:false,uniforms:moonRuneU,
      vertexShader:'varying vec2 vP;void main(){vP=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader:`varying vec2 vP;uniform float uTime,uPulse;
        void main(){
          float r=length(vP),a=atan(vP.y,vP.x);
          float r1=smoothstep(.08,0.,abs(r-1.85)),r2=smoothstep(.05,0.,abs(r-1.15));
          float tk=smoothstep(.76,.98,cos(a*18.+uTime*.25))*smoothstep(.16,0.,abs(r-1.65));
          float g=(r1*.6+r2*.35+tk*.45)*(.55+.95*uPulse);
          vec3 col=mix(vec3(.72,.58,1.),vec3(1.,.90,.55),.35+.45*uPulse);
          gl_FragColor=vec4(col,g*(1.-smoothstep(2.0,2.35,r)));
        }`
    }));
    moonRune.rotation.x=-Math.PI/2;
    moonRune.position.set(moonCenter.x,moonBaseY+.03,moonCenter.z);
    scene.add(moonRune);

    const moonLight=new T.PointLight(0xcbb0ff,1.6,9.5,1.7);
    moonLight.position.set(moonCenter.x,moonBaseY+1.6,moonCenter.z);
    scene.add(moonLight);

    const moonModel=moonGltf.scene;
    const moonRig=createMoonMotion(moonModel);
    moonRig.setStride(.56);
    const moonLook=enhanceMoonLook(moonModel);
    moonLook.uniforms.cartoonMode=cartoonMode; // Live-synced with Kochkar's WoW / Cartoon switcher!

    const moonCarrier=new T.Group(),moonPose=new T.Group();
    moonCarrier.add(moonPose);moonPose.add(moonModel);
    moonPose.scale.setScalar(3.15);
    moonModel.position.set(-.06,0,-.18);
    const moonFacing0=Math.atan2(-moonCenter.x,-moonCenter.z); // faces warmly toward Kochkar's island!
    moonCarrier.position.set(moonCenter.x,moonBaseY,moonCenter.z);
    moonCarrier.rotation.y=moonFacing0;
    scene.add(moonCarrier);

    moonNeighbor={
      center:moonCenter,baseY:moonBaseY,surface:moonSurface,
      carrier:moonCarrier,pose:moonPose,model:moonModel,rig:moonRig,look:moonLook,
      runeU:moonRuneU,light:moonLight,
      phase:'idle',age:0,limit:7.5,facing:moonFacing0,
      local:new T.Vector2(0,0),prevLocal:new T.Vector2(0,0),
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
        pending=false;berries.visible=false;feed.disabled=false;feed.textContent='Дать ягоды';
        burial.value=0;phase='idle';age=0;limit=99;
        const narrow=innerWidth/innerHeight<.85;
        if(gameType==='echo'){
          const d=narrow?13.8:10.6;
          setCameraGoal(new T.Vector3(.18*d,.30*d+.25,.92*d),new T.Vector3(-.22,narrow?.15:.55,.45));
        }else{
          const d=narrow?14.4:12.4;
          setCameraGoal(new T.Vector3(.58*d,.22*d+.25,.78*d),new T.Vector3(0,narrow?-.15:.45,0));
        }
      }else{
        start('idle',2.4);
      }
    }
  });

  const upgrades=createUpgrades({
    scene,plateau,tree,treePos,surface,rockProto:rock,islandProto,pulseHeart,voice,games,tweakStats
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
    if(state==='wake'){voice.play('dig');puff(1.85);nextStep=.45;setTimeout(()=>voice.play('yawn'),900);}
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
  }
  function backToEgg(){
    egg.reset();eggMode=true;try{localStorage.setItem('toysberry.kochkar.hatched','0')}catch{}
    if(stageKey!=='baby')useStage('baby');markStage();
    pending=false;berries.visible=false;feed.disabled=false;feed.textContent='Дать ягоды';burial.value=0;
    pos.copy(eggSpot);pose.visible=false;start('egg',99);
  }
  // While the egg waits, the care buttons only hint at tapping it.
  document.addEventListener('click',e=>{
    if(eggMode&&e.target.closest?.('#games-btn,#fire-btn,#flame-btn,#sleep-btn,#feed,#st-feed-btn,#st-sleep-btn')){e.stopPropagation();e.preventDefault();eggHint()}
  },true);

  function decide(){
    if(eggMode){start('egg',99);return}
    if(games.isActive()){start('idle',4);return}
    if(pending){if(phase==='sleep'||phase==='dig'){queuedWake=true;start('wake',1.55)}else start('seek',1);return}
    if(clock>=sleepWait){sleepWait=clock+52+Math.random()*9;start('dig',2.25);return}
    if(clock>=flightWait){flightWait=clock+39+Math.random()*9;if(stage.fly){start('takeoff',1.15);return}}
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
        games.award(5,8);tweakStats({satiety:24*b.feedBonus,health:6*b.feedBonus,mood:12,flame:8});
        pulseHeart.boost(.55);start('purr',2.6);break;
      }
      case 'purr':pending=false;feed.disabled=false;feed.textContent='Дать ягоды';start('idle',2);break;
      case 'walk':case 'grumble':case 'angry':case 'fire':start('idle',2+Math.random()*1.4);break;
      default:decide();
    }
  }

  feed.onclick=()=>{
    if(pending||games.isActive())return;
    voice.start();pending=true;feed.disabled=true;feed.textContent='Ягоды на острове';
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
    games.award(3,4);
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
    games.award(4,5);
    tweakStats({mood:11,energy:-7,flame:-10});
  }
  if(fireBtn)fireBtn.onclick=triggerFireball;
  if(flameBtn)flameBtn.onclick=triggerFlameBreath;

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

  if(camBtn){
    camBtn.onclick=()=>{
      camPresetIdx=(camPresetIdx+1)%camLabels.length;
      camBtn.textContent=camLabels[camPresetIdx];
      const narrow=innerWidth/innerHeight<.85;
      if(camPresetIdx===0){
        const d=narrow?14.2:12.7;
        setCameraGoal(new T.Vector3(.62*d,.16*d+.20,.76*d),new T.Vector3(0,narrow?-.32:.14,0));
      }else if(camPresetIdx===1){
        const dir=fromYaw();
        const k=Math.pow(scale/3.55,.8); // closer for the baby
        const t=new T.Vector3(pos.x,groundY+(narrow?.76:.92)*k,pos.y);
        const dist=(narrow?6.2:5.2)*k;
        setCameraGoal(new T.Vector3(pos.x+dir.x*dist+dir.y*2.2*k,groundY+2.05*k,pos.y+dir.y*dist-dir.x*2.2*k),t);
      }else if(camPresetIdx===2){
        const hp=pulseHeart.worldPos(new T.Vector3());
        const m=narrow?1.18:1;
        setCameraGoal(new T.Vector3(treePos.x+5.4*m,hp.y+1.25,treePos.y+5.2*m),new T.Vector3(treePos.x*.55,hp.y*(narrow?.50:.65),treePos.y*.5));
      }else if(moonNeighbor){
        const mc=moonNeighbor.center,my=moonNeighbor.baseY;
        const dist=narrow?6.8:5.4;
        const f=moonNeighbor.facing;
        setCameraGoal(
          new T.Vector3(mc.x+Math.sin(f+.48)*dist,my+2.25,mc.z+Math.cos(f+.48)*dist),
          new T.Vector3(mc.x,my+1.25,mc.z)
        );
        mood.textContent='В гостях у Лунного дракона';
      }
    };
  }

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
    const dist=camera.position.distanceTo(carrier.position);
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
    if(eggMode){if(egg.hit(petRay))eggTap();return}
    if(['walk','idle','grumble'].includes(phase)&&petRay.intersectObject(skin,false).length){
      start('angry',3.15);
      return;
    }
    if(petRay.intersectObject(tree,true).length){
      pulseHeart.boost(1.2);
      voice.play('chime',treeChime++);
      const hp=pulseHeart.worldPos(new T.Vector3());
      games.burst(hp,0xffca66,14,2.1,.95);
      games.shockwave(hp,0xffd070,5.2,false);
      games.award(1,2);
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
    }else if(camPresetIdx===1&&!games.isActive()){
      // Portrait view keeps following the dragon (a small baby would otherwise walk out of frame).
      const k=Math.pow(scale/3.55,.8),follow=new T.Vector3(pos.x,groundY+height+(innerWidth/innerHeight<.85?.76:.92)*k,pos.y);
      const d=follow.sub(controls.target).multiplyScalar(1-Math.exp(-dt*2.4));
      controls.target.add(d);camera.position.add(d);
    }else if(camPresetIdx===3&&moonNeighbor&&!games.isActive()){
      // Keep camera smoothly centered on the neighboring Moon Dragon while visiting her island
      const mPos=moonNeighbor.carrier.position;
      const follow=new T.Vector3(mPos.x,mPos.y+1.25,mPos.z);
      const d=follow.sub(controls.target).multiplyScalar(1-Math.exp(-dt*2.8));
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
    const rawGroundY=surface(pos.x,pos.y);
    const overIsland=rawGroundY>-1.5;
    groundY=(phase==='fly'||phase==='takeoff'||phase==='land')?(overIsland?Math.max(rawGroundY,0):0):rawGroundY;
    burial.value=bury;
    buryClip.constant=bury>.02?-(groundY-.10):100;
    if(evoT<1){evoT=Math.min(1,evoT+dt/1.1);pose.scale.setScalar(scale*(evoFrom+(1-evoFrom)*easeBack(evoT)))}
    carrier.position.set(pos.x,groundY+height-scale*stage.bury*bury+.026*Math.sin(clock*1.4)*bury,pos.y);carrier.rotation.y=facing;
    if(skin)skin.castShadow=bury<.55;
    pose.rotation.set(tilt,0,roll);shadow.scale.setScalar(scale/3.55);shadow.position.set(pos.x,rawGroundY+.028,pos.y);shadow.rotation.z=-facing;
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

    // Autonomous living neighbor: Moon Elder Dragon on her neighboring moonlit floating island!
    if(moonNeighbor){
      const M=moonNeighbor;
      M.age+=dt;M.runeU.uTime.value=clock;
      const mu=Math.min(1,M.age/M.limit);
      M.prevLocal.copy(M.local);
      let mCast=0,mDive=0;
      if(M.phase==='walk'){
        M.angle+=dt*.46;
        const R=1.05;
        M.local.lerp(new T.Vector2(Math.cos(M.angle)*R,Math.sin(M.angle)*R),1-Math.exp(-dt*3.5));
        const want=Math.atan2(-Math.sin(M.angle),Math.cos(M.angle));
        M.facing+=Math.atan2(Math.sin(want-M.facing),Math.cos(want-M.facing))*(1-Math.exp(-dt*4.5));
        M.height*=Math.exp(-dt*6);M.bank*=Math.exp(-dt*6);M.tilt*=Math.exp(-dt*6);
      }else if(M.phase==='takeoff'){
        M.height=.55*smooth((mu-.3)/.7);
      }else if(M.phase==='fly'){
        mDive=windowBellJS(mu,.34,.44,.54,.64);
        M.angle+=dt*(.88+.68*mDive);
        const R=2.45;
        M.local.lerp(new T.Vector2(Math.cos(M.angle)*R,Math.sin(M.angle)*R),1-Math.exp(-dt*3));
        const want=Math.atan2(-Math.sin(M.angle),Math.cos(M.angle));
        const tr=Math.atan2(Math.sin(want-M.facing),Math.cos(want-M.facing));
        M.facing+=tr*(1-Math.exp(-dt*4));
        M.bank+=(clamp(tr*1.1,-.5,.5)-M.bank)*(1-Math.exp(-dt*3.5));
        M.height=Math.max(.95,2.30-1.05*mDive+.12*Math.sin(M.age*4.4));
        M.tilt=.32*mDive;
      }else if(M.phase==='land'){
        const k=smooth(mu/.75);
        M.local.multiplyScalar(1-k*.08);
        M.height*=(1-dt*2.4);if(mu>.75)M.height=0;
        M.bank*=Math.exp(-dt*5);M.tilt=-.12*Math.sin(Math.PI*k);
      }else if(M.phase==='cast'){
        mCast=smooth(mu/.28)*(1-smooth((mu-.72)/.28));
        M.height*=Math.exp(-dt*6);
        if(!M.castFired&&mu>=.30){
          M.castFired=true;
          const mp=new T.Vector3();M.rig.getMouthWorld(mp,new T.Vector3());
          games.burst(mp.add(new T.Vector3(Math.sin(M.facing)*.6,.2,Math.cos(M.facing)*.6)),0xd4a8ff,20,2.5,1.0);
          games.shockwave(mp,0xffe494,4.8,false);
        }
      }else{
        M.local.lerp(new T.Vector2(0,0),1-Math.exp(-dt*2));
        const want=Math.atan2(pos.x-M.center.x,pos.y-M.center.z);
        M.facing+=Math.atan2(Math.sin(want-M.facing),Math.cos(want-M.facing))*(1-Math.exp(-dt*2.2));
        M.height*=Math.exp(-dt*6);M.bank*=Math.exp(-dt*6);M.tilt*=Math.exp(-dt*6);
      }
      if(M.age>=M.limit){
        M.age=0;
        if(M.phase==='takeoff'){M.phase='fly';M.limit=7.2}
        else if(M.phase==='fly'){M.phase='land';M.limit=1.6}
        else if(M.phase==='idle'){
          M.cycle=(M.cycle+1)%3;
          if(M.cycle===1){M.phase='walk';M.limit=6.5}
          else if(M.cycle===2){M.phase='cast';M.limit=2.2;M.castFired=false}
          else{M.phase='takeoff';M.limit=1.1}
        }else{M.phase='idle';M.limit=6.5}
      }
      const wx=M.center.x+M.local.x,wz=M.center.z+M.local.y;
      const mgY=M.phase==='fly'||M.phase==='takeoff'?M.baseY:M.surface(wx,wz);
      M.carrier.position.set(wx,mgY+M.height,wz);
      M.carrier.rotation.y=M.facing;
      M.pose.rotation.set(M.tilt,0,-M.bank);
      const mlx=camera.position.x-wx,mlz=camera.position.z-wz,mly=camera.position.y-(mgY+M.height+1.45);
      const mRel=Math.atan2(Math.sin(Math.atan2(mlx,mlz)-M.facing),Math.cos(Math.atan2(mlx,mlz)-M.facing));
      const mFront=Math.abs(mRel)<1.4;
      M.rig.update(dt,{
        phase:M.phase,age:M.age,limit:M.limit,u:mu,
        stepDist:M.local.distanceTo(M.prevLocal),
        bank:M.bank,dive:mDive,
        lookYaw:mFront?mRel:0,
        lookPitch:mFront?clamp(Math.atan2(mly,Math.max(1.2,Math.hypot(mlx,mlz))),-.3,.35):0,
        lookWeight:mFront?.62:0,
        castPower:mCast
      });
      M.look.uniforms.cartoonMode.value=cartoonMode.value;
      M.look.uniforms.castGlow.value+=(mCast-M.look.uniforms.castGlow.value)*(1-Math.exp(-dt*7));
      M.runeU.uPulse.value=M.look.uniforms.castGlow.value;
      M.light.intensity=1.5+mCast*3.2;
    }

    for(const g of guests)updateGuest(g,dt);
    games.update(dt,clock);
    upgrades.update(dt,clock);

    if(eggMode)hint.textContent=egg.taps?'Ещё! Постучи по яйцу':'Постучи по яйцу три раза';
    else if(clock>10&&!games.isActive()){
      hint.textContent=phase==='sleep'?'Храпит под мхом · Разбуди ягодами':phase==='recover'?'Он бережёт больное крыло':'Нажми на Древо или открой ✦ Игры';
    }
  }

  function clamp(x,a,b){return Math.max(a,Math.min(b,x))}
  function windowBellJS(t,a,b,c,d){return smooth((t-a)/(b-a))*(1-smooth((t-c)/(d-c)))}

  start(eggMode?'egg':'idle',eggMode?99:3.2);loading.hidden=true;let last=performance.now(),manual=false,frameIdx=0;
  function frame(t){
    requestAnimationFrame(frame);
    if(document.hidden||manual)return;
    // Mobile anti-overheat FPS pacing: 30 FPS calm viewing, 45 FPS when interacting/playing mini-games
    const minInterval=isMobile?(games.isActive()||t<interactionUntil?22:33):0;
    const elapsed=t-last;
    if(elapsed<minInterval)return;
    const dt=Math.min(.12,elapsed/1000);last=t;
    tick(dt);controls.update();nav.guardCamera(camera,controls.target);
    if(isMobile&&(frameIdx++%2===0))renderer.shadowMap.needsUpdate=true;
    renderer.render(scene,camera);
  }

  // ---- Filming only: a neighbour's dragon for the "visit your friends" shot ----
  // Visiting other players is not in the MVP yet; for the trailer the neighbour is our own
  // model, recoloured, with its own motion rig, standing on an island whose Heart Tree blooms pink.
  const guests=[],treeBloom={value:0};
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

  if(location.search.includes('qa=1'))window.koa={
    bounds(){carrier.updateMatrixWorld(true);skin.computeBoundingBox();const box=skin.boundingBox.clone().applyMatrix4(skin.matrixWorld);return {ground:groundY,root:carrier.position.y,low:box.min.y,high:box.max.y,local:pose.position.toArray(),bind:skin.bindMode};},
    step(s,render=true){manual=true;for(let left=s;left>1e-8;left-=1/30)tick(Math.min(left,1/30));controls.update();if(isMobile)renderer.shadowMap.needsUpdate=true;if(render)renderer.render(scene,camera);return this.status()},
    status(){return {phase,age,pos:pos.toArray(),safe:nav.valid(pos.x,pos.y),clearance,bones:skeleton.visible,groundY,burial:burial.value,camera:camera.position.toArray(),sky:skyState,triangles:renderer.info.render.triangles,treeY:tree.position.y,game:games.type(),jawDeg:rig.getJawDeg(),zzz:zSprites.length,dust:dustClouds.length,stats:{...stats},progress:games.progress()}},
    games,
    upgrades,
    tuck:rig.tuck,
    flex:rig.legFlex,
    get dragon(){return pose.children[0]},
    stage:k=>{if(k)useStage(k);return stageKey},
    style:m=>{if(m)setDragonStyle(m);return cartoonMode.value>.5?'toon':'wow'},
    visitMoon(){if(!moonNeighbor)return false;camPresetIdx=2;camBtn?.click();return true},
    moonAct(p,s=8){if(!moonNeighbor)return false;moonNeighbor.phase=p;moonNeighbor.age=0;moonNeighbor.limit=s;return p},
    // Which paw vertex is lowest under the ground right now (for tuning contact).
    contact(){carrier.updateMatrixWorld(true);let worst=null;for(const i of feet.values()){skin.getVertexPosition(i,contactPoint).applyMatrix4(skin.matrixWorld);const gap=contactPoint.y-nav.height(contactPoint.x,contactPoint.z);if(!worst||gap<worst.gap)worst={gap:+gap.toFixed(3),i,local:[points.getX(i),points.getY(i),points.getZ(i)].map(v=>+v.toFixed(3))}}return {lift:+smoothAdj.toFixed(3),worst}},
    // Filming helpers (trailer): drive the story and the camera directly.
    tapEgg(){if(eggMode)eggTap();return egg.taps},
    place(x,z,f){pos.set(x,z);prevPos.copy(pos);facing=f;desiredFacing=null;route=[];},
    clearFeed(){pending=false;berries.visible=false;feed.disabled=false;feed.textContent='Дать ягоды'},
    hatchNow(){if(eggMode)hatch()},
    eggReset(){backToEgg()},
    feedNow(){feed.click()},fireNow(){fireBtn?.onclick?.()},breathNow(){flameBtn?.onclick?.()},sleepNow(){sleepBtn?.onclick?.()},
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
