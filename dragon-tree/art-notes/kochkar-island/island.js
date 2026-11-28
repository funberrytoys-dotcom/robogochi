import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {makeWeather} from './weather.js';
import {makeVoice} from './voice.js';
import {dressIsland} from './habitat.js';
import {heartwood} from './heart.js';
import {islandNavigation} from './navigation.js';

const canvas=document.querySelector('canvas'),loading=document.querySelector('#loading');
const mood=document.querySelector('#mood'),hint=document.querySelector('#hint'),feed=document.querySelector('#feed');
const data=JSON.parse(document.querySelector('#assets').textContent);document.querySelector('#assets').remove();
const smooth=x=>{x=T.MathUtils.clamp(x,0,1);return x*x*(3-2*x)};
const voice=makeVoice(data);
const names={idle:'Дремлет на ветру',walk:'Обходит свои владения',grumble:'Ворчит себе под нос',takeoff:'Расправляет крылья',fly:'Держится в воздухе',fall:'Больное крыло подвело',recover:'Переводит дух',dig:'Зарывается в землю',sleep:'Спит под каменным гребнем',wake:'Выбирается из земли',eat:'Жуёт ягоды',purr:'Довольно урчит',seek:'Унюхал ягоды'};
async function main(){
  names.angry='Предупреждающе рычит';
  const renderer=new T.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'});
  renderer.setPixelRatio(Math.min(devicePixelRatio,1.8));renderer.outputColorSpace=T.SRGBColorSpace;
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap;
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(38,1,.07,180),controls=new OrbitControls(camera,canvas);
  const gltf=new GLTFLoader(),read=k=>gltf.parseAsync(Uint8Array.from(atob(data[k]),c=>c.charCodeAt(0)).buffer,'');
  const [dragon,land,treeModel,rockModel,sky,ridge,fork,...plants]=await Promise.all([read('dragon'),read('plateau'),read('elderTree'),read('rock'),makeWeather(scene,data),read('ridge'),read('fork'),read('grass'),read('fern'),read('flower'),read('bush')]);
  function sized(node,size,axis,ground){
    const group=new T.Group();group.add(node);const box=new T.Box3().setFromObject(node),extent=box.getSize(new T.Vector3()),center=box.getCenter(new T.Vector3());
    node.position.sub(new T.Vector3(center.x,ground?box.min.y:box.max.y,center.z));group.scale.setScalar(size/extent[axis]);return group;
  }
  const plateau=sized(land.scene,10,'x',false);scene.add(plateau);scene.updateMatrixWorld(true);
  const groundRay=new T.Raycaster(),down=new T.Vector3(0,-1,0);
  function surface(x,z){groundRay.set(new T.Vector3(x,6,z),down);return groundRay.intersectObject(plateau,true)[0]?.point.y??-8}
  const tree=sized(treeModel.scene,3.65,'y',true);
  const treePos=new T.Vector2(-2.55,.10);tree.position.set(treePos.x,surface(treePos.x,treePos.y)-.04,treePos.y);
  tree.rotation.y=.91;
  const pulseHeart=heartwood(tree,treeModel.scene);
  scene.add(tree);
  const moveMotes=await dressIsland(scene,plateau,plants,treePos,surface,data,[sized(ridge.scene,10,'x',false),sized(fork.scene,10,'x',false)]);
  const rock=sized(rockModel.scene,1.15,'x',true);
  const obstacles=[{object:tree,radius:.58}];
  for(const [x,z,scale,angle] of [[-2.1,-1.25,1.2,.5],[-2.65,-.6,.62,2.2],[2.36,-.96,.95,1],[2.66,-.64,.45,4],[-1.85,1.25,.41,2],[1.75,1.15,.48,1.9]]){
    const r=rock.clone(true);r.scale.multiplyScalar(scale);r.rotation.y=angle;r.position.set(x,surface(x,z)-.055,z);scene.add(r);obstacles.push({object:r});
  }
  const nav=islandNavigation(surface,obstacles);
  const carrier=new T.Group(),pose=new T.Group();scene.add(carrier);carrier.add(pose);pose.add(dragon.scene);
  const scale=3.55;pose.scale.setScalar(scale);
  const burial={value:0};
  dragon.scene.traverse(n=>{
    if(n.isMesh){n.frustumCulled=false;n.castShadow=true;if(n.isSkinnedMesh){
      n.material.onBeforeCompile=shader=>{
        shader.uniforms.buried=burial;
        shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
          float edge=pow(1.-max(0.,dot(normalize(normal),normalize(vViewPosition))),2.9);
          vec3 towardKey=normalize(mat3(viewMatrix)*vec3(-.71,.47,-.51));
          float side=dot(normalize(normal),towardKey);
          outgoingLight+=edge*mix(vec3(.055,.105,.16),vec3(.52,.28,.095),smoothstep(-.22,.88,side));
          #include <opaque_fragment>`);
        shader.vertexShader='uniform float buried;\n'+shader.vertexShader.replace('#include <skinning_vertex>','#include <skinning_vertex>\nfloat sideWing=smoothstep(.064,.135,abs(position.x))*smoothstep(.27,.45,position.y);float tips=smoothstep(.46,.53,position.y);float head=smoothstep(.08,.28,position.z);transformed.y-=buried*(.43*max(tips,sideWing)+.18*head);');
      };
    }}
  });
  const jaw=dragon.scene.getObjectByName('Jaw_Kochkar'),badWing=dragon.scene.getObjectByName('bone_20');
  const skin=dragon.scene.getObjectByProperty('isSkinnedMesh',true),feet=new Map(),contactPoint=new T.Vector3();let clearance=0;
  const points=skin.geometry.getAttribute('position');
  for(let i=0;i<points.count;i++){
    const x=points.getX(i),y=points.getY(i),z=points.getZ(i);
    if(y>.048)continue;
    const cell=Math.round(x*12)+','+Math.round(z*12);
    if(!feet.has(cell)||y<points.getY(feet.get(cell)))feet.set(cell,i);
  }
  const mixer=new T.AnimationMixer(dragon.scene);
  const skeleton=new T.SkeletonHelper(dragon.scene);skeleton.material.depthTest=false;skeleton.material.depthWrite=false;skeleton.material.transparent=true;skeleton.material.opacity=.87;skeleton.renderOrder=50;skeleton.visible=false;scene.add(skeleton);
  const bones=document.createElement('label'),toggle=document.createElement('input');toggle.type='checkbox';toggle.id='bones';bones.style.cssText='display:flex;align-items:center;gap:8px;cursor:pointer';bones.append(toggle,'Показать кости');document.querySelector('details>div').append(bones);toggle.onchange=()=>skeleton.visible=toggle.checked;
  const actions=Object.fromEntries(dragon.animations.map(c=>[c.name,mixer.clipAction(c)]));
  let clip;
  function motion(key){if(clip===actions[key])return;const prev=clip;clip=actions[key];clip.reset();clip.enabled=true;
    const repeat=['Idle','Flight','Walk'].includes(key);clip.setLoop(repeat?T.LoopRepeat:T.LoopOnce,repeat?Infinity:1);clip.clampWhenFinished=true;
    if(prev)prev.fadeOut(.16);clip.fadeIn(prev?.16:0).play();
  }
  const shadowTex=document.createElement('canvas');shadowTex.width=shadowTex.height=128;
  const ctx=shadowTex.getContext('2d'),gradient=ctx.createRadialGradient(64,64,4,64,64,64);
  gradient.addColorStop(0,'rgba(29,21,25,.75)');gradient.addColorStop(.5,'rgba(30,22,22,.36)');gradient.addColorStop(1,'rgba(24,16,24,0)');
  ctx.fillStyle=gradient;ctx.fillRect(0,0,128,128);
  const shadow=new T.Mesh(new T.PlaneGeometry(2.65,3.55),new T.MeshBasicMaterial({map:new T.CanvasTexture(shadowTex),transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2}));
  shadow.rotation.x=-Math.PI/2;scene.add(shadow);
  // A little earth and grit is thrown only at the point of contact.
  const grit=new T.InstancedMesh(new T.IcosahedronGeometry(.052,0),new T.MeshStandardMaterial({color:0x84644b,roughness:1}),30);
  grit.frustumCulled=false;scene.add(grit);let dust=[],dustTime=0;const dummy=new T.Object3D();grit.count=0;
  function puff(power){dustTime=0;dust=Array.from({length:Math.floor(12+power*10)},()=>{let a=Math.random()*Math.PI*2,r=Math.random()*.7;return {x:carrier.position.x+Math.cos(a)*r,y:groundY+.04,z:carrier.position.z+Math.sin(a)*r,dx:Math.cos(a)*power*(.4+Math.random()),dz:Math.sin(a)*power*(.4+Math.random()),dy:power*(.55+Math.random()),size:.3+Math.random()}});}
  const berries=new T.Group();scene.add(berries);berries.visible=false;
  const berryMat=new T.MeshStandardMaterial({color:0xd52e4f,roughness:.42});
  for(let i=0;i<7;i++){const b=new T.Mesh(new T.SphereGeometry(.09,12,8),berryMat);b.position.set(Math.cos(i*2.4)*.135,.07+i%2*.09,Math.sin(i*2.4)*.14);berries.add(b)}
  const leaf=new T.Mesh(new T.SphereGeometry(.1,9,6),new T.MeshStandardMaterial({color:0x589744}));leaf.scale.set(.6,.25,1.5);leaf.position.set(0,.23,0);berries.add(leaf);
  const stops=[[0,.12],[1.05,-.48],[-.77,-.50],[.38,.58],[-.85,.41]].filter(([x,z])=>surface(x,z)>-1.65);
  if(stops.length<2)throw new Error('Не найдена тропа на плато');
  const pos=nav.nearest(new T.Vector2(...stops[0])),from=pos.clone(),dest=pos.clone(),mealStand=pos.clone();
  let route=[],lengths=[],walkLength=0;
  let groundY=surface(pos.x,pos.y),facing=-.43,phase='idle',age=0,limit=3,clock=0,nextStep=0,walkTurn=0,visits=0,flightWait=11,sleepWait=32,pending=false,queuedWake=false,wingSlip=0,skyState;
  const planar=new T.Vector2(),fromYaw=()=>new T.Vector2(Math.sin(facing),Math.cos(facing));
  const flightOrigin=new T.Vector2(),flightGoal=new T.Vector2();
  function start(state,seconds){
    phase=state;age=0;limit=seconds;mood.textContent=names[state];nextStep=.12;
    const key=({walk:'Walk',seek:'Walk',angry:'Roar',takeoff:'Takeoff',fly:'Flight',fall:'Flight',recover:'Land',dig:'Walk',wake:'Walk'})[state]||'Idle';
    motion(key);if(state==='grumble')voice.play('grumble');if(state==='angry')voice.play('roar');if(state==='purr')voice.play('purr');
    if(state==='recover'){voice.play('land');puff(1.9)}
    if(state==='takeoff'){
      voice.play('wing');flightOrigin.copy(pos);flightGoal.copy(pos).addScaledVector(fromYaw(),1.05);
      while(!nav.clear(flightOrigin,flightGoal)&&flightGoal.distanceToSquared(pos)>.0001)flightGoal.lerp(pos,.5);
      if(!nav.clear(flightOrigin,flightGoal))flightGoal.copy(pos);
    }
    if(state==='fall')voice.play('sigh');
    if(state==='sleep')voice.play('snore');
    if(state==='dig'||state==='wake'){voice.play('dig');puff(.98)}
    if(state==='eat')voice.play('berry');
    if(state==='walk'||state==='seek'){
      from.copy(pos);
      if(state==='walk'){walkTurn=(walkTurn+1)%stops.length;dest.set(...stops[walkTurn])}
      else dest.copy(mealStand);
      route=nav.path(pos,dest);lengths=[0];walkLength=0;
      for(let i=1;i<route.length;i++){walkLength+=route[i-1].distanceTo(route[i]);lengths.push(walkLength)}
      limit=Math.max(.75,walkLength/.48);
    }
  }
  function decide(){
    if(pending){if(phase==='sleep'||phase==='dig'){queuedWake=true;start('wake',1.55)}else start('seek',1);return}
    if(clock>=sleepWait){sleepWait=clock+52+Math.random()*9;start('dig',2.25);return}
    if(clock>=flightWait){flightWait=clock+39+Math.random()*9;start('takeoff',1.15);return}
    visits++;if(visits%3===0)start('grumble',2.15);else start('walk',2);
  }
  function advance(){
    switch(phase){
      case 'takeoff':start('fly',3.35);break;
      case 'fly':start('fall',.70);break;
      case 'fall':start('recover',2.2);break;
      case 'recover':start('angry',3.15);break;
      case 'dig':start('sleep',10);break;
      case 'sleep':start('wake',1.55);break;
      case 'wake':if(queuedWake||pending){queuedWake=false;start('seek',1)}else start('idle',2);break;
      case 'seek':start('eat',2.35);break;
      case 'eat':berries.visible=false;start('purr',2.6);break;
      case 'purr':pending=false;feed.disabled=false;feed.textContent='Дать ягоды';start('idle',2);break;
      case 'walk':case 'grumble':case 'angry':start('idle',2+Math.random()*1.4);break;
      default:decide();
    }
  }
  feed.onclick=()=>{
    if(pending)return;voice.start();pending=true;feed.disabled=true;feed.textContent='Ягоды на острове';
    const direction=fromYaw();mealStand.copy(nav.nearest(pos.clone().addScaledVector(direction,.64)));
    const spot=nav.berry(mealStand,facing);
    berries.position.set(spot.x,surface(spot.x,spot.y),spot.y);berries.scale.setScalar(1);berries.visible=true;
    if(['idle','walk','grumble','sleep'].includes(phase))decide();
  };
  const aim=new T.Vector3(0,.18,0);controls.target.copy(aim);controls.enableDamping=true;controls.enablePan=false;controls.minDistance=4.2;controls.maxDistance=24;
  controls.minPolarAngle=.40;controls.maxPolarAngle=1.60;controls.rotateSpeed=.65;
  function resize(first=false){const w=innerWidth,h=innerHeight;renderer.setSize(w,h,false);camera.aspect=w/h;camera.fov=w/h<.8?48:36;
    if(first){let d=w/h<.8?12.8:12.7;camera.position.set(.62*d,.17*d+.24,.76*d);controls.update()}camera.updateProjectionMatrix()}
  resize(true);window.addEventListener('resize',()=>resize());
  canvas.addEventListener('pointerdown',()=>voice.start());canvas.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();feed.click()}});
  const petRay=new T.Raycaster();let tap=null;
  canvas.addEventListener('pointerdown',e=>{tap=e.isPrimary?{x:e.clientX,y:e.clientY}:null});
  canvas.addEventListener('pointerup',e=>{
    if(!tap||Math.hypot(e.clientX-tap.x,e.clientY-tap.y)>6||!['walk','idle','grumble'].includes(phase)){tap=null;return}
    tap=null;petRay.setFromCamera(new T.Vector2(e.clientX/canvas.clientWidth*2-1,1-e.clientY/canvas.clientHeight*2),camera);
    if(petRay.intersectObject(skin,false).length)start('angry',3.15);
  });
  let oldJaw,oldWing;
  function tick(dt){
    clock+=dt;moveMotes(clock);pulseHeart(clock);age+=dt;if(age>=limit)advance();
    const u=Math.min(1,age/limit);let height=0,roll=0,tilt=0,bury=0;
    if(phase==='walk'||phase==='seek'){
      const along=smooth(u)*walkLength;let j=1;
      while(j<route.length-1&&lengths[j]<along)j++;
      pos.lerpVectors(route[j-1],route[j],(along-lengths[j-1])/Math.max(.00001,lengths[j]-lengths[j-1]));
      const eating=phase==='seek'&&u>.62;
      const dx=eating?berries.position.x-pos.x:route[j].x-route[j-1].x,dz=eating?berries.position.z-pos.y:route[j].y-route[j-1].y;
      if(Math.hypot(dx,dz)>.01){const diff=Math.atan2(Math.sin(Math.atan2(dx,dz)-facing),Math.cos(Math.atan2(dx,dz)-facing));facing+=diff*(1-Math.exp(-dt*4));}
      if(age>=nextStep){voice.play('step');nextStep+=.625;}
    }
    if(phase==='takeoff')height=.42*smooth((u-.25)/.75);
    if(phase==='fly')pos.lerpVectors(flightOrigin,flightGoal,smooth(u));
    if(phase==='fly'){height=.42+.78*smooth(u/.36)+.075*Math.sin(u*6.28);wingSlip=smooth((u-.6)/.4);roll=.15*wingSlip;if(age>nextStep){voice.play('wing');nextStep+=1.28;}}
    if(phase==='fall'){height=1.2*(1-u*u)-.98*u*u;roll=.15+.22*Math.sin(Math.PI*u);tilt=.12*Math.sin(Math.PI*u);}
    if(phase==='recover'){height=-.98*(1-smooth(age/1.05));roll=.15*(1-smooth(u/.6));if(age>=.65&&nextStep<.6){voice.play('sigh');nextStep=3}}
    if(phase==='dig')bury=smooth(u);if(phase==='sleep'){bury=1;if(age>=nextStep){voice.play('snore');nextStep+=3.9}}
    if(phase==='wake')bury=1-smooth(u);
    if(phase==='dig'&&age>nextStep){puff(1.1);nextStep+=.6}
    if(phase==='eat'){tilt=.15*Math.sin(Math.PI*u);berries.scale.setScalar(1-smooth((u-.28)/.65));}
    const close=1-smooth((camera.position.distanceTo(controls.target)-4.3)/6);
    const lift=phase==='fly'||phase==='fall'||phase==='takeoff'?Math.max(0,height+.8):0;
    const cameraLift=(aim.y+lift*(.44+.56*close)-controls.target.y)*(1-Math.exp(-dt*3));
    controls.target.y+=cameraLift;camera.position.y+=cameraLift;
    groundY=surface(pos.x,pos.y);burial.value=bury;
    carrier.position.set(pos.x,groundY+height-scale*.325*bury+.023*Math.sin(clock*1.5)*bury,pos.y);carrier.rotation.y=facing;
    dragon.scene.traverse(n=>{if(n.isSkinnedMesh)n.castShadow=bury<.55});
    pose.rotation.set(tilt,0,roll);shadow.position.set(pos.x,groundY+.028,pos.y);shadow.rotation.z=-facing;
    shadow.material.opacity=(1-.68*Math.max(0,height)/1.3)*(1-.70*bury);
    if(oldJaw)jaw.quaternion.copy(oldJaw);if(oldWing)badWing.quaternion.copy(oldWing);mixer.update(dt);
    if(jaw){oldJaw=jaw.quaternion.clone();if(phase==='eat')jaw.rotateX(.19*(.5+.5*Math.sin(age*13)));if(phase==='grumble')jaw.rotateX(.09*(.5+.5*Math.sin(age*10)));}
    if(badWing){oldWing=badWing.quaternion.clone();if(['fly','fall','recover'].includes(phase))badWing.rotateY((phase==='fly'?wingSlip:phase==='fall'?1:1-smooth(u))*.46);}
    if(!['sleep','dig','wake'].includes(phase)){
      carrier.updateMatrixWorld(true);let adjustment=0;clearance=Infinity;
      for(const i of feet.values()){
        skin.getVertexPosition(i,contactPoint).applyMatrix4(skin.matrixWorld);
        const gap=contactPoint.y-nav.height(contactPoint.x,contactPoint.z);
        clearance=Math.min(clearance,gap);adjustment=Math.max(adjustment,-gap);
      }
      carrier.position.y+=adjustment;clearance+=adjustment;
    }
    dustTime+=dt;grit.count=dustTime<1.1?dust.length:0;
    for(let i=0;i<grit.count;i++){const d=dust[i],t=dustTime;dummy.position.set(d.x+d.dx*t,d.y+d.dy*t-2.7*t*t,d.z+d.dz*t);dummy.scale.setScalar(d.size*(1-t/1.1));dummy.rotation.set(t*2,i,t);dummy.updateMatrix();grit.setMatrixAt(i,dummy.matrix)}if(grit.count)grit.instanceMatrix.needsUpdate=true;
    skyState=sky(dt,camera,voice);tree.rotation.z=(Math.sin(clock*1.8)*.011+Math.sin(clock*3.1)*.006)*skyState.wind;
    if(clock>10)hint.textContent=phase==='sleep'?'Ягоды могут его разбудить':phase==='recover'?'Он бережёт больное крыло':'';
  }
  start('idle',3.2);loading.hidden=true;let last=performance.now(),manual=false;
  function frame(t){const dt=Math.min(.12,(t-last)/1000);last=t;if(!document.hidden&&!manual){tick(dt);controls.update();nav.guardCamera(camera,controls.target);renderer.render(scene,camera)}requestAnimationFrame(frame)}
  if(location.search.includes('qa=1'))window.koa={
    bounds(){carrier.updateMatrixWorld(true);skin.computeBoundingBox();const box=skin.boundingBox.clone().applyMatrix4(skin.matrixWorld);return {ground:groundY,root:carrier.position.y,low:box.min.y,high:box.max.y,local:pose.position.toArray(),bind:skin.bindMode};},
    step(s,render=true){manual=true;for(let left=s;left>1e-8;left-=1/30)tick(Math.min(left,1/30));controls.update();if(render)renderer.render(scene,camera);return this.status()},
    status(){return {phase,age,pos:pos.toArray(),safe:nav.valid(pos.x,pos.y),clearance,bones:skeleton.visible,groundY,burial:burial.value,camera:camera.position.toArray(),sky:skyState,triangles:renderer.info.render.triangles,treeY:tree.position.y}},
    resume(){manual=false}
  };
  document.addEventListener('visibilitychange',()=>{last=performance.now();if(document.hidden)voice.quiet();else voice.resume()});requestAnimationFrame(frame);
}
main().catch(e=>{console.error(e);loading.textContent='Не удалось открыть 3D-сцену. '+e.message});

