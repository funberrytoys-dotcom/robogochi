import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {makeWeather} from './weather.js';
import {makeVoice} from './voice.js';
import {dressIsland} from './habitat.js';
import {heartwood} from './heart.js';
import {islandNavigation} from './navigation.js';
import {createDragonMotion} from './dragon-motion.js';
import {enhanceDragonLook} from './dragon-look.js';
import {createMinigames} from './minigames.js';

const canvas=document.querySelector('canvas'),loading=document.querySelector('#loading');
const mood=document.querySelector('#mood'),hint=document.querySelector('#hint'),feed=document.querySelector('#feed');
const playBerryBtn=document.querySelector('#play-berry'),playFireBtn=document.querySelector('#play-fire');
const data=JSON.parse(document.querySelector('#assets').textContent);document.querySelector('#assets').remove();
const smooth=x=>{x=T.MathUtils.clamp(x,0,1);return x*x*(3-2*x)};
const windowBell=(t,a,b,c,d)=>smooth((t-a)/Math.max(1e-5,b-a))*(1-smooth((t-c)/Math.max(1e-5,d-c)));
const angleDiff=(a,b)=>Math.atan2(Math.sin(a-b),Math.cos(a-b));
const voice=makeVoice(data);
const names={
  idle:'Дремлет на ветру',
  walk:'Обходит свои владения',
  grumble:'Ворчит себе под нос',
  takeoff:'Готовится к взлёту',
  fly:'Держится в воздухе',
  fall:'Больное крыло подвело',
  recover:'Переводит дух',
  dig:'Зарывается в землю',
  sleep:'Спит под каменным гребнем',
  wake:'Выбирается из земли',
  eat:'Жуёт ягоды',
  purr:'Довольно урчит',
  seek:'Унюхал ягоды',
  angry:'Предупреждающе рычит'
};

async function main(){
  const renderer=new T.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'});
  renderer.setPixelRatio(Math.min(devicePixelRatio,1.8));renderer.outputColorSpace=T.SRGBColorSpace;
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap;
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(38,1,.07,180),controls=new OrbitControls(camera,canvas);
  const gltf=new GLTFLoader(),read=k=>gltf.parseAsync(Uint8Array.from(atob(data[k]),c=>c.charCodeAt(0)).buffer,'');
  const [dragon,land,treeModel,rockModel,sky,ridge,fork,...plants]=await Promise.all([
    read('dragon'),read('plateau'),read('elderTree'),read('rock'),
    makeWeather(scene,data),read('ridge'),read('fork'),
    read('grass'),read('fern'),read('flower'),read('bush')
  ]);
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

  // Capture procedural bone rig & bind-pose basis before mounting under scaled carrier
  const burial={value:0};
  const motion=createDragonMotion(dragon.scene);
  const look=enhanceDragonLook(dragon.scene,burial,motion.nodes);

  const carrier=new T.Group(),pose=new T.Group();scene.add(carrier);carrier.add(pose);pose.add(dragon.scene);
  const scale=3.55;pose.scale.setScalar(scale);

  const skin=dragon.scene.getObjectByProperty('isSkinnedMesh',true),feet=new Map(),contactPoint=new T.Vector3();let clearance=0;
  const points=skin.geometry.getAttribute('position');
  for(let i=0;i<points.count;i++){
    const x=points.getX(i),y=points.getY(i),z=points.getZ(i);
    if(y>.048)continue;
    const cell=Math.round(x*12)+','+Math.round(z*12);
    if(!feet.has(cell)||y<points.getY(feet.get(cell)))feet.set(cell,i);
  }

  const skeleton=new T.SkeletonHelper(dragon.scene);skeleton.material.depthTest=false;skeleton.material.depthWrite=false;skeleton.material.transparent=true;skeleton.material.opacity=.87;skeleton.renderOrder=50;skeleton.visible=false;scene.add(skeleton);
  const bones=document.createElement('label'),toggle=document.createElement('input');toggle.type='checkbox';toggle.id='bones';bones.style.cssText='display:flex;align-items:center;gap:8px;cursor:pointer';bones.append(toggle,'Показать кости');document.querySelector('details>div').append(bones);toggle.onchange=()=>skeleton.visible=toggle.checked;

  const shadowTex=document.createElement('canvas');shadowTex.width=shadowTex.height=128;
  const ctx=shadowTex.getContext('2d'),gradient=ctx.createRadialGradient(64,64,4,64,64,64);
  gradient.addColorStop(0,'rgba(29,21,25,.75)');gradient.addColorStop(.5,'rgba(30,22,22,.36)');gradient.addColorStop(1,'rgba(24,16,24,0)');
  ctx.fillStyle=gradient;ctx.fillRect(0,0,128,128);
  const shadow=new T.Mesh(new T.PlaneGeometry(2.65,3.55),new T.MeshBasicMaterial({map:new T.CanvasTexture(shadowTex),transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2}));
  shadow.rotation.x=-Math.PI/2;scene.add(shadow);

  // Earth and grit thrown at heavy paw plants, digging, takeoff push-off, and landing impact.
  const MAX_GRIT=40;
  const grit=new T.InstancedMesh(new T.IcosahedronGeometry(.052,0),new T.MeshStandardMaterial({color:0x84644b,roughness:1}),MAX_GRIT);
  grit.frustumCulled=false;scene.add(grit);
  const dust=[];const dummy=new T.Object3D();grit.count=0;
  function puff(power,origin=null){
    const ox=origin?origin.x:carrier.position.x;
    const oz=origin?origin.z:carrier.position.z;
    const oy=origin?Math.max(groundY+.02,origin.y):groundY+.04;
    const spread=origin?.16:.70;
    const count=origin?Math.max(3,Math.floor(4+power*4)):Math.floor(12+power*10);
    for(let i=0;i<count;i++){
      if(dust.length>=MAX_GRIT)dust.shift();
      const a=Math.random()*Math.PI*2,r=Math.random()*spread;
      dust.push({
        x:ox+Math.cos(a)*r,y:oy,z:oz+Math.sin(a)*r,
        dx:Math.cos(a)*power*(.35+Math.random()*.85),
        dz:Math.sin(a)*power*(.35+Math.random()*.85),
        dy:power*(.48+Math.random()*.85),
        size:(.25+Math.random()*.75)*(origin?.68:1),
        age:0,life:origin?.68:1.1
      });
    }
  }

  const berries=new T.Group();scene.add(berries);berries.visible=false;
  const berryMat=new T.MeshStandardMaterial({color:0xd52e4f,roughness:.42});
  for(let i=0;i<7;i++){const b=new T.Mesh(new T.SphereGeometry(.09,12,8),berryMat);b.position.set(Math.cos(i*2.4)*.135,.07+i%2*.09,Math.sin(i*2.4)*.14);berries.add(b)}
  const leaf=new T.Mesh(new T.SphereGeometry(.1,9,6),new T.MeshStandardMaterial({color:0x589744}));leaf.scale.set(.6,.25,1.5);leaf.position.set(0,.23,0);berries.add(leaf);

  const stops=[[0,.12],[1.05,-.48],[-.77,-.50],[.38,.58],[-.85,.41]].filter(([x,z])=>surface(x,z)>-1.65);
  if(stops.length<2)throw new Error('Не найдена тропа на плато');
  const pos=nav.nearest(new T.Vector2(...stops[0])),prevPos=pos.clone(),dest=pos.clone(),mealStand=pos.clone();
  let route=[],lengths=[],walkLength=0,walkProgress=0;
  let groundY=surface(pos.x,pos.y),facing=-.43,yawVel=0,phase='idle',age=0,limit=3,clock=0,nextStep=0,walkTurn=0,visits=0,flightWait=10,sleepWait=31,pending=false,queuedWake=false,wingSlip=0,skyState;
  let takeoffLaunched=false,recoverSighed=false,lastMotionInfo={jawDeg:0,wingSlip:0,gaitPhase:0,flapPhase:0};
  const fromYaw=()=>new T.Vector2(Math.sin(facing),Math.cos(facing));
  const flightOrigin=new T.Vector2(),flightGoal=new T.Vector2();

  // Initialize the two on-island minigames
  const minigames=createMinigames({
    scene,camera,canvas,controls,nav,surface,voice,motion,
    onPuff:p=>puff(p)
  });

  function start(state,seconds){
    phase=state;age=0;limit=seconds;mood.textContent=names[state]||names.idle;nextStep=.12;
    takeoffLaunched=false;recoverSighed=false;
    if(state==='grumble')voice.play('grumble');
    if(state==='angry')voice.play('roar');
    if(state==='purr')voice.play('purr');
    if(state==='recover'){voice.play('land',1.2);puff(2.1)}
    if(state==='takeoff'){
      voice.play('crouch',.9);
      flightOrigin.copy(pos);flightGoal.copy(pos).addScaledVector(fromYaw(),1.12);
      while(!nav.clear(flightOrigin,flightGoal)&&flightGoal.distanceToSquared(pos)>.0001)flightGoal.lerp(pos,.5);
      if(!nav.clear(flightOrigin,flightGoal))flightGoal.copy(pos);
    }
    if(state==='fall')voice.play('sigh',.95);
    if(state==='sleep')voice.play('snore');
    if(state==='dig'||state==='wake'){voice.play('dig');puff(.98)}
    if(state==='eat')voice.play('berry');
    if(state==='walk'||state==='seek'){
      if(state==='walk'){walkTurn=(walkTurn+1)%stops.length;dest.set(...stops[walkTurn])}
      else dest.copy(mealStand);
      route=nav.path(pos,dest);lengths=[0];walkLength=0;walkProgress=0;
      for(let i=1;i<route.length;i++){walkLength+=route[i-1].distanceTo(route[i]);lengths.push(walkLength)}
      limit=Math.max(1.2,walkLength/.34+2.4);
    }
  }
  function decide(){
    if(pending){if(phase==='sleep'||phase==='dig'){queuedWake=true;start('wake',1.55)}else start('seek',1);return}
    if(clock>=sleepWait){sleepWait=clock+52+Math.random()*9;start('dig',2.25);return}
    if(clock>=flightWait){flightWait=clock+39+Math.random()*9;start('takeoff',1.65);return}
    visits++;if(visits%3===0)start('grumble',2.15);else start('walk',2);
  }
  function advance(){
    switch(phase){
      case 'takeoff':start('fly',3.45);break;
      case 'fly':start('fall',.78);break;
      case 'fall':start('recover',2.35);break;
      case 'recover':start('angry',2.95);break;
      case 'dig':start('sleep',10);break;
      case 'sleep':start('wake',1.55);break;
      case 'wake':if(queuedWake||pending){queuedWake=false;start('seek',1)}else start('idle',2);break;
      case 'seek':start('eat',2.35);break;
      case 'eat':berries.visible=false;start('purr',2.6);break;
      case 'purr':pending=false;feed.disabled=false;feed.textContent='Дать ягоды';start('idle',2);break;
      case 'walk':case 'grumble':case 'angry':start('idle',1.8+Math.random()*1.2);break;
      default:decide();
    }
  }

  function enterMinigame(mode){
    berries.visible=false;pending=false;queuedWake=false;
    feed.disabled=false;feed.textContent='Дать ягоды';
    minigames.start(mode,pos,facing,()=>{
      // Clean return to autonomous island AI
      yawVel=0;wingSlip=0;
      flightWait=Math.max(flightWait,clock+14);
      sleepWait=Math.max(sleepWait,clock+28);
      start('idle',2.6);
      hint.textContent='Потяни, чтобы осмотреть остров';
    });
  }
  if(playBerryBtn)playBerryBtn.onclick=()=>enterMinigame('berry');
  if(playFireBtn)playFireBtn.onclick=()=>enterMinigame('fire');

  feed.onclick=()=>{
    if(pending||minigames.isActive())return;
    voice.start();pending=true;feed.disabled=true;feed.textContent='Ягоды на острове';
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

  const petRay=new T.Raycaster();let tap=null;
  canvas.addEventListener('pointerdown',e=>{
    voice.start();
    if(minigames.handlePointerDown(e))return;
    tap=e.isPrimary?{x:e.clientX,y:e.clientY}:null;
  });
  canvas.addEventListener('pointermove',e=>{
    if(minigames.handlePointerMove(e))return;
  });
  canvas.addEventListener('pointerup',e=>{
    if(minigames.handlePointerUp(e))return;
    if(!tap||Math.hypot(e.clientX-tap.x,e.clientY-tap.y)>6||!['walk','idle','grumble'].includes(phase)){tap=null;return}
    tap=null;petRay.setFromCamera(new T.Vector2(e.clientX/canvas.clientWidth*2-1,1-e.clientY/canvas.clientHeight*2),camera);
    if(petRay.intersectObject(skin,false).length)start('angry',2.95);
  });
  canvas.addEventListener('keydown',e=>{
    if(minigames.isActive())return;
    if(e.key==='Enter'||e.key===' '){e.preventDefault();feed.click()}
  });

  function steerMassYaw(targetYaw,dt,maxRate=1.35,accel=4.2){
    const diff=angleDiff(targetYaw,facing);
    const wantVel=T.MathUtils.clamp(diff*2.15,-maxRate,maxRate);
    yawVel+=(wantVel-yawVel)*(1-Math.exp(-dt*accel));
    facing+=yawVel*dt;
    return diff;
  }

  function tick(dt){
    voice.advance(dt);
    moveMotes(clock+dt);pulseHeart(clock+dt);
    prevPos.copy(pos);

    let height=0,roll=0,tilt=0,bury=0,fireIntensity=0;
    let activePhase=phase,u=0,aimYaw=0,aimPitch=0,gamePose=null;

    if(minigames.isActive()){
      // Pause autonomous AI while minigame runs cleanly on the island
      const gm=minigames.update(dt,pos,facing,groundY);
      if(gm){
        activePhase=gm.phase;
        pos.lerp(gm.anchor,1-Math.exp(-dt*4.5));
        steerMassYaw(gm.desiredYaw,dt,2.05,5.5);
        aimYaw=gm.aimYaw;
        aimPitch=gm.aimPitch;
        fireIntensity=gm.fireIntensity;
        gamePose=gm.gamePose;
      }
      wingSlip=0;
    }else{
      clock+=dt;age+=dt;if(age>=limit)advance();
      u=Math.min(1,age/Math.max(1e-4,limit));
      activePhase=phase;

      if(phase==='walk'||phase==='seek'){
        // Distance-synchronized walk with mass-aware turn slowdown
        let j=1;
        while(j<route.length-1&&lengths[j]<walkProgress)j++;
        const segX=route[j]?route[j].x-route[j-1].x:0;
        const segZ=route[j]?route[j].y-route[j-1].y:0;
        const eating=phase==='seek'&&walkLength>0&&walkProgress/walkLength>.62;
        const dx=eating?berries.position.x-pos.x:segX;
        const dz=eating?berries.position.z-pos.y:segZ;
        let turnSlow=1;
        if(Math.hypot(dx,dz)>.015){
          const diff=steerMassYaw(Math.atan2(dx,dz),dt,1.38,4.0);
          turnSlow=T.MathUtils.clamp(1-(Math.abs(diff)-.48)*.58,.32,1);
        }else{
          yawVel*=Math.exp(-dt*6);
        }
        const remain=Math.max(0,walkLength-walkProgress);
        const startRamp=smooth(age/.38);
        const stopRamp=smooth(remain/.42);
        const speed=.50*turnSlow*Math.max(.18,startRamp)*Math.max(.12,stopRamp);
        walkProgress=Math.min(walkLength,walkProgress+speed*dt);

        let k=1;
        while(k<route.length-1&&lengths[k]<walkProgress)k++;
        if(route.length>=2){
          const segLen=Math.max(1e-5,lengths[k]-lengths[k-1]);
          pos.lerpVectors(route[k-1],route[k],T.MathUtils.clamp((walkProgress-lengths[k-1])/segLen,0,1));
        }
        if(walkLength>.01&&walkProgress>=walkLength-.015&&age>.5){
          // Arrived cleanly at destination
          age=limit;
        }
      }else{
        yawVel*=Math.exp(-dt*5.5);
      }

      // Continuous flight arc: crouch -> hind push-off -> first wingbeat -> flight -> bad wing stall -> fall -> heavy landing
      if(phase==='takeoff'){
        if(!takeoffLaunched&&u>=.36){
          takeoffLaunched=true;
          mood.textContent='Расправляет крылья';
          voice.play('wing',1.18);
          puff(1.3);
        }
        const crouchTilt=.09*windowBell(u,0,.22,.32,.46);
        const launchU=T.MathUtils.clamp((u-.36)/.64,0,1);
        height=.62*smooth(launchU);
        tilt=crouchTilt-.13*Math.sin(Math.PI*launchU);
        pos.lerpVectors(flightOrigin,flightGoal,.22*smooth(launchU));
        wingSlip=0;
      }
      if(phase==='fly'){
        pos.lerpVectors(flightOrigin,flightGoal,.22+.78*smooth(u));
        wingSlip=smooth((u-.50)/.48);
        const climb=.62+.68*smooth(u/.38);
        const sag=.28*wingSlip*wingSlip;
        const bob=.085*Math.sin(lastMotionInfo.flapPhase-.35)*(1-.45*wingSlip);
        height=Math.max(.55,climb-sag+bob);
        roll=.24*wingSlip+.035*Math.sin(clock*15)*wingSlip;
        tilt=-.07*(1-wingSlip)+.10*wingSlip;
        if(age>=nextStep){voice.play('wing',1.02-.22*wingSlip);nextStep+=1.08-.18*wingSlip;}
      }
      if(phase==='fall'){
        // Continuous from fly end height (~1.02) right down to ground (0)
        const startH=1.02;
        height=Math.max(0,startH*(1-u*u));
        roll=.24+.16*Math.sin(Math.PI*u);
        tilt=.10+.13*Math.sin(Math.PI*u)-.11*smooth((u-.62)/.38);
        wingSlip=1;
      }
      if(phase==='recover'){
        height=0;
        roll=.24*(1-smooth(u/.58));
        tilt=.085*Math.exp(-Math.pow((u-.10)/.16,2));
        wingSlip=1-smooth(u/.72);
        if(!recoverSighed&&age>=.75){recoverSighed=true;voice.play('sigh',.92)}
      }
      if(phase==='dig'){bury=smooth(u);if(age>nextStep){puff(1.1);nextStep+=.58}}
      if(phase==='sleep'){bury=1;if(age>=nextStep){voice.play('snore');nextStep+=3.9}}
      if(phase==='wake')bury=1-smooth(u);
      if(phase==='eat'){tilt=.11*Math.sin(Math.PI*u);berries.scale.setScalar(1-smooth((u-.28)/.65));}
      if(!['takeoff','fly','fall','recover'].includes(phase))wingSlip=0;

      // Gentle camera lift tracking during flight
      const close=1-smooth((camera.position.distanceTo(controls.target)-4.3)/6);
      const lift=phase==='fly'||phase==='fall'||phase==='takeoff'?Math.max(0,height+.65):0;
      const cameraLift=(aim.y+lift*(.44+.56*close)-controls.target.y)*(1-Math.exp(-dt*3));
      controls.target.y+=cameraLift;camera.position.y+=cameraLift;
    }

    const stepDist=pos.distanceTo(prevPos);
    groundY=surface(pos.x,pos.y);burial.value=bury;
    carrier.position.set(pos.x,groundY+height-scale*.325*bury+.023*Math.sin(clock*1.5)*bury,pos.y);
    carrier.rotation.y=facing;
    dragon.scene.traverse(n=>{if(n.isSkinnedMesh)n.castShadow=bury<.55});
    pose.rotation.set(tilt,0,roll);
    shadow.position.set(pos.x,groundY+.028,pos.y);shadow.rotation.z=-facing;
    shadow.material.opacity=(1-.68*Math.max(0,height)/1.35)*(1-.70*bury);

    // Update procedural 64-bone rig (walk, mass-aware turns, flight arc, idle, jaw-voice sync, minigames)
    const voiceSig=voice.jawSignal();
    lastMotionInfo=motion.update(dt,{
      phase:activePhase,
      age,
      limit,
      u,
      stepDist,
      turnRate:yawVel,
      height,
      wingSlip,
      voiceSignal:voiceSig,
      aimYaw,
      aimPitch,
      gamePose,
      onFootstep:(pawId,isFront,worldPos)=>{
        voice.play('step',isFront?1.08:.82);
        puff(isFront?.52:.38,worldPos);
      }
    });

    // Exact animated-paw ground clearance guard: zero ground penetration during walk, squash, landing, or games
    if(!['sleep','dig','wake'].includes(activePhase)){
      carrier.updateMatrixWorld(true);let adjustment=0;clearance=Infinity;
      for(const i of feet.values()){
        skin.getVertexPosition(i,contactPoint).applyMatrix4(skin.matrixWorld);
        const gap=contactPoint.y-nav.height(contactPoint.x,contactPoint.z);
        clearance=Math.min(clearance,gap);adjustment=Math.max(adjustment,-gap);
      }
      carrier.position.y+=adjustment;clearance+=adjustment;
    }

    // Update grit/earth particles
    for(let i=dust.length-1;i>=0;i--){
      dust[i].age+=dt;
      if(dust[i].age>=dust[i].life)dust.splice(i,1);
    }
    grit.count=dust.length;
    for(let i=0;i<dust.length;i++){
      const d=dust[i],t=d.age;
      dummy.position.set(d.x+d.dx*t,d.y+d.dy*t-2.8*t*t,d.z+d.dz*t);
      dummy.scale.setScalar(d.size*(1-t/d.life));
      dummy.rotation.set(t*2.4,i,t*1.6);
      dummy.updateMatrix();grit.setMatrixAt(i,dummy.matrix);
    }
    if(grit.count)grit.instanceMatrix.needsUpdate=true;

    skyState=sky(dt,camera,voice);
    look.update({jawDeg:lastMotionInfo.jawDeg,phase:activePhase,fireIntensity,skyState});
    tree.rotation.z=(Math.sin(clock*1.8)*.011+Math.sin(clock*3.1)*.006)*skyState.wind;
    if(!minigames.isActive()&&clock>10){
      hint.textContent=phase==='sleep'?'Ягоды могут его разбудить':phase==='recover'?'Он бережёт больное крыло':'';
    }
  }

  start('idle',2.8);loading.hidden=true;let last=performance.now(),manual=false;
  function frame(t){
    const dt=Math.min(.12,(t-last)/1000);last=t;
    if(!document.hidden&&!manual){
      tick(dt);
      if(!minigames.isActive()){controls.update();nav.guardCamera(camera,controls.target);}
      renderer.render(scene,camera);
    }
    requestAnimationFrame(frame);
  }

  if(location.search.includes('qa=1'))window.koa={
    bounds(){carrier.updateMatrixWorld(true);skin.computeBoundingBox();const box=skin.boundingBox.clone().applyMatrix4(skin.matrixWorld);return {ground:groundY,root:carrier.position.y,low:box.min.y,high:box.max.y,local:pose.position.toArray(),bind:skin.bindMode};},
    step(s,render=true){manual=true;for(let left=s;left>1e-8;left-=1/30)tick(Math.min(left,1/30));if(!minigames.isActive())controls.update();if(render)renderer.render(scene,camera);return this.status()},
    status(){return {phase:minigames.isActive()?minigames.qaState().active:phase,age,pos:pos.toArray(),safe:nav.valid(pos.x,pos.y),clearance,bones:skeleton.visible,groundY,burial:burial.value,camera:camera.position.toArray(),sky:skyState,triangles:renderer.info.render.triangles,treeY:tree.position.y,jawDeg:lastMotionInfo.jawDeg,gaitPhase:lastMotionInfo.gaitPhase,game:minigames.qaState()}},
    startGame(mode){enterMinigame(mode);return minigames.qaState()},
    gameAction(cmd){return minigames.qaAction(cmd)},
    exitGame(){minigames.exit();return this.status()},
    resume(){manual=false}
  };
  document.addEventListener('visibilitychange',()=>{last=performance.now();if(document.hidden)voice.quiet();else voice.resume()});
  requestAnimationFrame(frame);
}
main().catch(e=>{console.error(e);loading.textContent='Не удалось открыть 3D-сцену. '+e.message});
