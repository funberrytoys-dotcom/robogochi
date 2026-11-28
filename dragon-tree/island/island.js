import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';

const canvas=document.querySelector('#field'), mood=document.querySelector('#mood'), more=document.querySelector('#more');
const flightButton=document.querySelector('[data-do="Flight"]'), liftButton=document.querySelector('[data-do="Held"]');
const aud=window.DragonAudio, soundButton=document.querySelector('#sound');
function soundLabel(){soundButton.textContent=aud.enabled()?'Звук вкл.':'Звук выкл.';soundButton.setAttribute('aria-pressed',String(aud.enabled()));}
soundButton.onclick=()=>{aud.toggle();soundLabel();};soundLabel();

const reduced=matchMedia('(prefers-reduced-motion: reduce)');
const labels={
  Idle:'На острове', Walk:'Гуляет', Takeoff:'Взлетает', Flight:'Летает', Land:'Садится',
  Yawn:'Зевает', Wave:'Машет лапкой', Play:'Играет!', Pet:'Урчит', Held:'На руках', Growl:'Рычит', Bite:'Кусается!'
};
const sounds={
  Yawn:'cartoon-vocal-yawn', Pet:'dragon-purr', Wave:'dragon-purr', Play:'dragon-purr',
  Held:'dragon-lift', Growl:'dragon-growl', Bite:'dragon-bite', Land:'dragon-release'
};
const easing=t=>t*t*(3-2*t);

function makeParticleTex(kind){
  const c=document.createElement('canvas'); c.width=c.height=64;
  const ctx=c.getContext('2d');
  if(kind==='spark'){
    const g=ctx.createRadialGradient(32,32,2,32,32,30);
    g.addColorStop(0,'rgba(255,248,200,1)'); g.addColorStop(.45,'rgba(255,214,116,.85)'); g.addColorStop(1,'rgba(255,214,116,0)');
    ctx.fillStyle=g; ctx.fillRect(0,0,64,64);
  } else if(kind==='heart'){
    ctx.fillStyle='#ff9ea8';
    ctx.beginPath();
    ctx.moveTo(32,50);
    ctx.bezierCurveTo(10,36,10,16,22,16);
    ctx.bezierCurveTo(28,16,32,22,32,25);
    ctx.bezierCurveTo(32,22,36,16,42,16);
    ctx.bezierCurveTo(54,16,54,36,32,50);
    ctx.fill();
  } else {
    const g=ctx.createRadialGradient(32,32,2,32,32,30);
    g.addColorStop(0,'rgba(255,140,104,.95)'); g.addColorStop(.5,'rgba(255,198,108,.6)'); g.addColorStop(1,'rgba(255,198,108,0)');
    ctx.fillStyle=g; ctx.fillRect(0,0,64,64);
  }
  const tex=new T.CanvasTexture(c); tex.colorSpace=T.SRGBColorSpace; return tex;
}

async function playIsland(){
  const renderer=new T.WebGLRenderer({canvas,alpha:true,antialias:true,powerPreference:'high-performance'});
  renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,2));
  renderer.setClearColor(0,0);
  renderer.outputColorSpace=T.SRGBColorSpace;

  const scene=new T.Scene(), camera=new T.OrthographicCamera(-1,1,1,-1,.01,35);
  const aim=new T.Vector3(0,.32,0);
  camera.position.copy(aim).add(new T.Vector3(3.32,.99,3.25));
  camera.lookAt(aim); camera.updateMatrixWorld();
  const right=new T.Vector3().setFromMatrixColumn(camera.matrixWorld,0);
  const up=new T.Vector3().setFromMatrixColumn(camera.matrixWorld,1);
  const toCamera=camera.position.clone().sub(aim).normalize();

  // Warm sunset key + cool sky bounce + vivid golden rim backlight matching the twilight valley
  const sun=new T.DirectionalLight(0xffe9c2,1.65); sun.position.set(2.4,4.8,3.2);
  const fill=new T.DirectionalLight(0x9ed9ff,.55); fill.position.set(-2.5,1.8,2.2);
  const rim=new T.DirectionalLight(0xffc982,1.05); rim.position.set(-2.6,3.2,-2.8);
  scene.add(sun, fill, rim, new T.HemisphereLight(0xfffaf0, 0x7ea08b, 1.35));

  const loader=new T.TextureLoader();
  async function billboard(url,width,alpha=1){
    const tex=await loader.loadAsync(url); tex.colorSpace=T.SRGBColorSpace;
    const obj=new T.Sprite(new T.SpriteMaterial({map:tex,transparent:true,opacity:alpha,depthWrite:false,toneMapped:false}));
    obj.scale.set(width,width*tex.image.height/tex.image.width,1); scene.add(obj); return obj;
  }

  const [gltf,island,far,cloud]=await Promise.all([
    new GLTFLoader().loadAsync('listik.glb?v=dragon6'),
    billboard('../assets/depth/detail/roost-west.webp',2.88),
    billboard('../assets/depth/biplanes-green-01.webp',.39,.82),
    billboard('../assets/depth/biplanes-cloud-03.webp',.73,.40)
  ]);

  island.center.set(.46,.789); island.position.addScaledVector(toCamera,-.53); island.renderOrder=-2;
  far.renderOrder=-4; cloud.renderOrder=-3;

  // Soft mossy contact shadow
  const plane=document.createElement('canvas'); plane.width=plane.height=64;
  const ctx=plane.getContext('2d'), g=ctx.createRadialGradient(32,32,1,32,32,32);
  g.addColorStop(0,'rgba(16,40,28,.55)'); g.addColorStop(1,'rgba(16,40,28,0)');
  ctx.fillStyle=g; ctx.fillRect(0,0,64,64);
  const shadow=new T.Sprite(new T.SpriteMaterial({map:new T.CanvasTexture(plane),transparent:true,depthWrite:false}));
  shadow.renderOrder=-1; scene.add(shadow);

  const carrier=new T.Group(); scene.add(carrier);
  const actor=gltf.scene; carrier.add(actor);
  const mixer=new T.AnimationMixer(actor);

  // Full PBR dragon scales (Albedo + Tangent Normal Map + Roughness Map) + warm golden sunset Fresnel rim!
  const addSoftRim=(mat,strength=.22)=>{
    mat.onBeforeCompile=shader=>{
      shader.fragmentShader=shader.fragmentShader.replace(
        '#include <dithering_fragment>',
        `float _fres = pow(1.0 - max(0.0, dot(normalize(vNormal), normalize(vViewPosition))), 2.5);
         gl_FragColor.rgb += vec3(1.0, 0.90, 0.62) * _fres * ${strength.toFixed(2)};
         #include <dithering_fragment>`
      );
    };
  };

  actor.traverse(mesh=>{
    if(!mesh.isMesh)return;
    mesh.frustumCulled=false;
    const orig=mesh.material;
    if(orig && orig.map){
      const aniso=renderer.capabilities.getMaxAnisotropy();
      orig.map.colorSpace=T.SRGBColorSpace; orig.map.anisotropy=aniso;
      if(orig.normalMap) orig.normalMap.anisotropy=aniso;
      if(orig.roughnessMap) orig.roughnessMap.anisotropy=aniso;
      const mat=new T.MeshStandardMaterial({
        map:orig.map,
        normalMap:orig.normalMap||null,
        normalScale:new T.Vector2(.68,.68),
        roughnessMap:orig.roughnessMap||null,
        roughness:orig.roughnessMap?1.0:.68,
        metalness:0.0,
        side:T.DoubleSide
      });
      addSoftRim(mat,.20);
      mesh.material=mat;
    } else if(mesh.name.includes('DragonEye')){
      mesh.material=new T.MeshStandardMaterial({
        vertexColors:true, roughness:.04, metalness:.06, side:T.FrontSide
      });
    } else {
      const mat=new T.MeshStandardMaterial({
        vertexColors:true, roughness:.68, metalness:0.0, side:T.DoubleSide
      });
      if(mesh.name.includes('Lid')) addSoftRim(mat,.16);
      mesh.material=mat;
    }
  });

  const actions=Object.fromEntries(gltf.animations.map(c=>[c.name,mixer.clipAction(c)]));

  // Playful floating cartoon FX (hearts, sparkles, bite puffs)
  const fxTex={spark:makeParticleTex('spark'),heart:makeParticleTex('heart'),puff:makeParticleTex('puff')};
  const particles=[];
  function burst(kind,count,originY=.45){
    if(reduced.matches)return;
    for(let i=0;i<count;i++){
      const sp=new T.Sprite(new T.SpriteMaterial({map:fxTex[kind],transparent:true,depthWrite:false,opacity:1}));
      const ang=Math.random()*Math.PI*2, spd=.22+Math.random()*.32;
      sp.position.copy(carrier.position).addScaledVector(right,(Math.random()-.5)*.22);
      sp.position.y+=originY+(Math.random()-.3)*.18;
      sp.position.addScaledVector(toCamera,.14);
      const sz=kind==='heart'?.075:.065;
      sp.scale.setScalar(sz*(.7+Math.random()*.5));
      scene.add(sp);
      particles.push({sp,vx:Math.cos(ang)*spd*.65,vy:.26+Math.random()*.30,life:0,max:.75+Math.random()*.45,sz});
    }
  }

  let current, state, age=0, time=0, wait=7.5, auto=0, h=0, x=0, fromX=0, toX=0, fromH=0, walkTime=0;
  let goalX=0, goalH=.45, dx=0, dh=0, lean=0, face=0, dir=1, autonomousFlight=false;
  let eyeHappy=0, eyeAngry=0;
  const pointers=new Map(); let grip=false, holdTimer, pokes=0, lastPoke=0, lastSkyTap=0;

  function stateTo(next,fx=true){
    if(!actions[next])return;
    const prev=current; current=actions[next];
    const fade=prev && prev!==current ? (next==='Bite'?.08:.20) : 0;
    if(prev && prev!==current) prev.fadeOut(fade);
    current.reset().setEffectiveWeight(1).fadeIn(fade);
    const loop=['Idle','Flight','Walk','Held'].includes(next);
    current.setLoop(loop?T.LoopRepeat:T.LoopOnce, loop?Infinity:1);
    current.clampWhenFinished=!loop;
    current.play();
    state=next; age=0; fromH=h; fromX=x;
    mood.textContent=labels[next]||next;
    canvas.dataset.state=next;
    flightButton.textContent=['Flight','Takeoff'].includes(next)?'Сесть':'Взлететь';
    liftButton.textContent=next==='Held'?'Отпустить':'Взять на руки';
    if(next==='Idle') wait=7.5+Math.random()*5.5;
    if(fx){
      if(sounds[next]) aud.play(sounds[next]);
      if(next==='Pet') burst('heart',5,.50);
      else if(next==='Play'||next==='Wave') burst('spark',6,.48);
      else if(next==='Growl'||next==='Bite') burst('puff',4,.46);
      else if(next==='Takeoff'||next==='Land') burst('spark',4,.08);
    }
  }

  function groundAction(name){
    autonomousFlight=false;
    if(name==='Held'){
      if(state==='Held'){grip=false;stateTo('Land');return;}
      goalX=x; goalH=Math.max(h,.38); stateTo('Held'); return;
    }
    if(name==='Flight'){
      if(state==='Flight'||state==='Takeoff'){stateTo('Land');return;}
      stateTo('Takeoff'); return;
    }
    if(state==='Flight'||state==='Takeoff'||state==='Held'||state==='Land'){
      pending=name; grip=false; stateTo('Land'); return;
    }
    if(name==='Walk'){
      toX=Math.abs(toX-x)>.04?toX:dir*(.11+Math.random()*.14);
      dir*=-1;
      walkTime=Math.max(.55,Math.abs(toX-x)/.22);
    }
    stateTo(name);
  }

  let pending=null;
  mixer.addEventListener('finished',e=>{
    if(e.action!==current)return;
    if(state==='Takeoff') stateTo('Flight',false);
    else if(state==='Land'){
      h=0; stateTo('Idle',false);
      if(pending){const a=pending; pending=null; groundAction(a);}
    } else stateTo('Idle',false);
  });

  document.querySelectorAll('[data-do]').forEach(b=>b.onclick=()=>{
    more.open=false; pending=null; toX=x; groundAction(b.dataset.do);
  });

  let zoomGoal=1;
  const overview=document.getElementById('view');
  overview.onclick=()=>{
    const wide=overview.getAttribute('aria-pressed')!=='true';
    overview.setAttribute('aria-pressed',String(wide));
    overview.textContent=wide?'К Листику':'Весь остров';
    zoomGoal=wide?.45:1;
  };

  function size(){
    const {clientWidth:w,clientHeight:height}=canvas;
    renderer.setSize(w,height,false);
    const aspect=w/height, half=Math.max(.79,.715/aspect);
    Object.assign(camera,{left:-half*aspect,right:half*aspect,top:half,bottom:-half});
    camera.setViewOffset(w,height,0,-height*.043,w,height);
    camera.updateProjectionMatrix();
  }
  new ResizeObserver(size).observe(canvas); size();

  const ray=new T.Raycaster();
  function coord(e){const b=canvas.getBoundingClientRect();return{x:(e.clientX-b.left)/b.width,y:(e.clientY-b.top)/b.height};}
  function hit(p){
    ray.setFromCamera({x:p.x*2-1,y:1-p.y*2},camera);
    return ray.intersectObject(actor,true).length>0;
  }

  let firstX=0,firstY=0,grabX=0,grabH=0;
  function centroid(){
    const active=[...pointers.values()];
    return active.reduce((a,p)=>({x:a.x+p.x/active.length,y:a.y+p.y/active.length}),{x:0,y:0});
  }
  function grab(){
    if(!pointers.size||grip)return;
    clearTimeout(holdTimer);
    const center=centroid(); firstX=center.x; firstY=center.y; grabX=x; grabH=Math.max(.10,h);
    goalX=x; goalH=grabH; grip=true; pending=null; stateTo('Held');
    if(navigator.vibrate)navigator.vibrate(15);
  }

  canvas.addEventListener('pointerdown',e=>{
    if(e.button!==0)return;
    more.open=false;
    const p=coord(e); p.hit=hit(p); p.startX=p.x; p.startY=p.y;
    pointers.set(e.pointerId,p); canvas.setPointerCapture(e.pointerId);
    if(pointers.size===2 && [...pointers.values()].some(q=>q.hit)){grab();return;}
    if(pointers.size===1 && p.hit) holdTimer=setTimeout(grab,380);
  });
  canvas.addEventListener('pointermove',e=>{
    const p=pointers.get(e.pointerId); if(!p)return; Object.assign(p,coord(e));
    if(!grip && Math.hypot(p.x-p.startX,p.y-p.startY)>.018){clearTimeout(holdTimer); if(p.hit)grab();}
    if(grip){
      const q=centroid();
      goalX=T.MathUtils.clamp(grabX+(q.x-firstX)*(camera.right-camera.left),-camera.right*.68,camera.right*.68);
      goalH=T.MathUtils.clamp(grabH+(firstY-q.y)*(camera.top-camera.bottom),.07,camera.top*.71);
    }
  });
  function release(e,cancel){
    const p=pointers.get(e.pointerId); if(!p)return; clearTimeout(holdTimer); pointers.delete(e.pointerId);
    if(grip){grip=false;pointers.clear();pending=null;stateTo('Land');return;}
    if(cancel||pointers.size)return;
    if(p.hit){
      pokes=time-lastPoke<1.45?pokes+1:1; lastPoke=time;
      groundAction(pokes>=4?'Bite':pokes===3?'Growl':'Pet');
      if(pokes>=4)pokes=0;
    } else if(p.y>.46&&p.y<.78){
      toX=T.MathUtils.clamp((p.x-.5)*2*camera.right,-.32,.32); groundAction('Walk');
    } else if(p.y<=.46){
      if(time-lastSkyTap<.45){groundAction('Flight'); lastSkyTap=0;}
      else lastSkyTap=time;
    }
  }
  canvas.addEventListener('pointerup',e=>release(e,false));
  for(const type of ['pointercancel','lostpointercapture']) canvas.addEventListener(type,e=>release(e,true));

  // Ambient floating forest fireflies
  const stars=[];
  for(let i=0;i<14;i++){
    const s=new T.Sprite(new T.SpriteMaterial({color:i%3?0xffeb9b:0xf3d2a5,transparent:true,depthWrite:false,opacity:.6}));
    s.scale.setScalar(.0055+(i%3)*.0015); stars.push(s); scene.add(s);
  }

  let last=performance.now();
  function tick(now){
    const dt=Math.min(.075,(now-last)/1000); last=now; time+=dt; age+=dt;
    if(Math.abs(camera.zoom-zoomGoal)>.001){
      camera.zoom=T.MathUtils.lerp(camera.zoom,zoomGoal,1-Math.exp(-7*dt));
      camera.updateProjectionMatrix();
    }
    mixer.update(dt);

    // Rich lively autonomous island cycle!
    if(state==='Idle'&&age>wait){
      auto++;
      const pick=auto%6;
      if(pick===1) stateTo('Wave');
      else if(pick===2){toX=x>.02?-.18:.18; groundAction('Walk');}
      else if(pick===3) stateTo('Play');
      else if(pick===4) stateTo('Yawn');
      else if(pick===5){autonomousFlight=true; stateTo('Takeoff');}
      else {toX=x>.02?-.14:.14; groundAction('Walk');}
    }
    if(state==='Flight'&&autonomousFlight&&age>4.4){autonomousFlight=false; stateTo('Land');}

    if(state==='Walk'){
      const p=Math.min(1,age/walkTime);
      x=T.MathUtils.lerp(fromX,toX,easing(p));
      face=toX<fromX?-.34:1.62;
      if(p===1)stateTo('Idle',false);
    } else if(state==='Takeoff'){
      h=T.MathUtils.lerp(fromH,.36,easing(Math.min(1,age/.78)));
    } else if(state==='Flight'){
      h=.36+.085*Math.sin(age*2.8);
      x=fromX+.20*Math.sin(age*1.45);
      face=.28*Math.cos(age*1.45);
    } else if(state==='Land'){
      const p=Math.min(1,age/.72);
      h=fromH*(1-easing(p));
      x=T.MathUtils.lerp(fromX,T.MathUtils.clamp(fromX,-.31,.31),easing(p));
    } else if(state==='Held'){
      const factor=1-Math.exp(-17*dt), oldX=x;
      x+=(goalX-x)*factor; h+=(goalH-h)*factor;
      dx=(x-oldX)/Math.max(.001,dt);
      dh+=((-.26*dx-lean)*36-dh*6.5)*dt;
      lean+=dh*dt;
    } else if(state==='Wave'){
      face=.22; // Turn slightly toward viewer to wave warmly!
    } else {
      face=0;
    }
    if(state!=='Held'){lean*=Math.exp(-8*dt); dh=0;}

    carrier.position.copy(right).multiplyScalar(x);
    carrier.position.y+=h;
    actor.rotation.y=T.MathUtils.lerp(actor.rotation.y,face,1-Math.exp(-7*dt));
    carrier.quaternion.setFromAxisAngle(toCamera,lean+(state==='Flight'?.08*Math.cos(age*1.45):0));

    shadow.position.copy(right).multiplyScalar(x).addScaledVector(toCamera,-.025);
    shadow.scale.set(.66*(1-h*.52),.108*(1-h*.58),1);
    shadow.material.opacity=Math.max(.14,1-h*1.55);

    // 3D eyelids animate natively via LidUp / LidLo bones in each clip!

    // Update particle bursts
    for(let i=particles.length-1;i>=0;i--){
      const pt=particles[i]; pt.life+=dt;
      const u=pt.life/pt.max;
      if(u>=1){scene.remove(pt.sp); pt.sp.material.dispose(); particles.splice(i,1); continue;}
      pt.sp.position.addScaledVector(right,pt.vx*dt);
      pt.sp.position.y+=pt.vy*dt;
      pt.vy-=.18*dt;
      pt.sp.material.opacity=1-u*u;
      pt.sp.scale.setScalar(pt.sz*(1+.35*u));
    }

    far.position.copy(right).multiplyScalar(-camera.right*.68).addScaledVector(up,.65+.012*Math.sin(time*.35)).addScaledVector(toCamera,-1.8);
    cloud.position.copy(right).multiplyScalar(camera.right*(.60+.08*Math.sin(time*.08))).addScaledVector(up,.71).addScaledVector(toCamera,-1.3);
    stars.forEach((s,i)=>{
      s.visible=!reduced.matches;
      s.position.copy(right).multiplyScalar(camera.right*Math.sin(i*8.61+time*.11)).addScaledVector(up,.06+(i%6)*.115+.034*Math.sin(i+time*.9)).addScaledVector(toCamera,-.4);
      s.material.opacity=.34+.34*Math.sin(time*1.6+i);
    });
    renderer.render(scene,camera);
  }

  function resume(){
    last=performance.now();
    if(document.hidden){clearTimeout(holdTimer); if(grip){grip=false;pointers.clear();stateTo('Land',false);}}
    renderer.setAnimationLoop(document.hidden?null:tick);
  }
  stateTo('Idle',false);
  document.addEventListener('visibilitychange',resume);
  resume();
}

playIsland().catch(error=>{
  console.error(error);
  mood.textContent='Не удалось открыть остров';
  document.querySelector('#hint').textContent='Перезагрузи страницу в браузере с поддержкой WebGL 2.';
});
