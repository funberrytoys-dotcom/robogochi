import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
const canvas=document.querySelector('canvas'), scene=new T.Scene(), camera=new T.PerspectiveCamera(31,1,.006,30);
const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:true,preserveDrawingBuffer:true}); renderer.setPixelRatio(Math.min(devicePixelRatio,2)); renderer.outputColorSpace=T.SRGBColorSpace;
const mount=new T.Group();scene.add(mount);const hemi=new T.HemisphereLight(0xffebd2,0xb0bcc3,1.65);scene.add(hemi);
const key=new T.DirectionalLight(0xffe1b6,1.95);key.position.set(-2,4,3);scene.add(key);
const rim=new T.DirectionalLight(0x8cced9,1.6);rim.position.set(2,2,-3);scene.add(rim);
const ground=document.createElement('canvas');ground.width=ground.height=128;const c=ground.getContext('2d'),gr=c.createRadialGradient(64,64,2,64,64,64);gr.addColorStop(0,'rgba(10,12,16,0.5)');gr.addColorStop(1,'rgba(10,12,16,0)');c.fillStyle=gr;c.fillRect(0,0,128,128);
const shadow=new T.Mesh(new T.PlaneGeometry(.9,1.3),new T.MeshBasicMaterial({map:new T.CanvasTexture(ground),transparent:true,depthWrite:false}));shadow.rotation.x=-Math.PI/2;shadow.position.y=-.003;scene.add(shadow);
const bytes=Uint8Array.from(atob(document.querySelector('#glb').textContent),c=>c.charCodeAt(0));
let mixer,acts,active='Idle',selected,manual=false;
const names={Idle:'Покой',Walk:'Шаг',Takeoff:'Взлёт',Flight:'Полёт',Land:'Посадка',Roar:'Рык',Fire:'Огонь'};
let yaw=.95,pitch=.22,distance=2.22,orbit=false,px=0,py=0,travel=0;
function view(){const w=canvas.clientWidth,h=canvas.clientHeight;renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();const fire=active==="Fire"?1:0; const dist=distance*Math.max(1,.96/camera.aspect)*(1+fire*.22);const target=new T.Vector3(0,.37+.10*(active==="Flight"?1:0),.04+fire*.37);
 camera.position.set(target.x+dist*Math.sin(yaw)*Math.cos(pitch),target.y+dist*Math.sin(pitch),target.z+dist*Math.cos(yaw)*Math.cos(pitch));camera.lookAt(target);}
canvas.onpointerdown=e=>{orbit=true;px=e.clientX;py=e.clientY;canvas.setPointerCapture(e.pointerId)};canvas.onpointermove=e=>{if(!orbit)return;yaw-=(e.clientX-px)*.009;pitch=Math.max(-.05,Math.min(.95,pitch+(e.clientY-py)*.007));px=e.clientX;py=e.clientY;view()};canvas.onpointerup=canvas.onpointercancel=()=>orbit=false;
canvas.onwheel=e=>{e.preventDefault();distance=Math.max(1.12,Math.min(3.4,distance+e.deltaY*.0013));view()};new ResizeObserver(view).observe(canvas);
const growl=document.querySelector('audio');let ac;
function sound(name){
 if(name==='Roar'){growl.currentTime=0;growl.playbackRate=.78;growl.volume=.66;growl.play().catch(()=>{});}
 if(name!=='Fire')return;
 ac||=new AudioContext();ac.resume();const n=ac.createBuffer(1,Math.ceil(ac.sampleRate*.75),ac.sampleRate),a=n.getChannelData(0);let old=0;for(let i=0;i<a.length;i++){old=old*.64+(Math.random()-.5)*.36;a[i]=old;}
 const s=ac.createBufferSource(),f=ac.createBiquadFilter(),gain=ac.createGain(),t=ac.currentTime+.59;s.buffer=n;f.type='lowpass';f.frequency.setValueAtTime(2600,t);f.frequency.exponentialRampToValueAtTime(240,t+.68);gain.gain.setValueAtTime(.01,t);gain.gain.exponentialRampToValueAtTime(.85,t+.065);gain.gain.exponentialRampToValueAtTime(.008,t+.70);s.connect(f).connect(gain).connect(ac.destination);s.start(t);
}
function play(name,sfx=false){if(!acts)return;const next=acts[name];if(selected)selected.stop();active=name;view();selected=next;next.reset();next.clampWhenFinished=true;next.setLoop(['Walk','Idle','Flight'].includes(name)?T.LoopRepeat:T.LoopOnce,Infinity).play();document.querySelector('#status').textContent=names[name];document.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.action===name)));if(sfx)sound(name);}
(async()=>{const gltf=await new GLTFLoader().parseAsync(bytes.buffer,'');mount.add(gltf.scene);mixer=new T.AnimationMixer(gltf.scene);acts=Object.fromEntries(gltf.animations.map(c=>[c.name,mixer.clipAction(c)]));
 const jaw=gltf.scene.getObjectByName('Jaw_Kochkar'),shot=gltf.scene.getObjectByName('Fireball_FX');const plume=document.createElement('canvas');plume.width=plume.height=96;const pc=plume.getContext('2d'),grad=pc.createRadialGradient(48,48,1,48,48,47);grad.addColorStop(0,'rgba(255,238,154,.92)');grad.addColorStop(.17,'rgba(255,166,40,.70)');grad.addColorStop(.47,'rgba(255,72,10,.28)');grad.addColorStop(1,'rgba(243,49,6,0)');pc.fillStyle=grad;pc.fillRect(0,0,96,96);
 const emberTex=new T.CanvasTexture(plume);const puffs=[];for(let i=0;i<13;i++){const m=new T.SpriteMaterial({map:emberTex,transparent:true,blending:T.AdditiveBlending,depthWrite:false});const fx=new T.Sprite(m);shot.add(fx);puffs.push(fx);}
 function firelight(t){puffs.forEach((f,i)=>{const u=i/12;f.visible=active==='Fire'&&shot.scale.x>.001;f.position.set(.017*u*Math.sin(i*1.7+t*23),.018*u*Math.cos(i+t*18),.025-.30*u);f.scale.setScalar((.14+.035*Math.sin(i+t*20))*(1-.65*u)*Math.max(.02,shot.scale.x));f.material.opacity=.75*(1-u*.6)*shot.scale.x;});}
 mixer.addEventListener('finished',e=>{if(!manual&&e.action===selected)queueMicrotask(()=>play(active==='Takeoff'?'Flight':'Idle'))});
 for(const [action,label] of Object.entries(names)){if(action==='Flight')continue;let btn=document.createElement('button');btn.dataset.action=action;btn.textContent=label;btn.onclick=()=>play(action,true);document.querySelector('nav').append(btn);}
 play('Idle');view();window.study={sample(name,t){manual=true;play(name);mixer.update(t);firelight(t);gltf.scene.updateMatrixWorld(true);renderer.render(scene,camera);return {jaw:jaw.quaternion.toArray(),fire:shot.scale.x,alt:gltf.scene.getObjectByName('tripoRoot')?.position.y,clips:Object.keys(acts)}},resume(){manual=false;play('Idle')}};
 let last=performance.now();function frame(now){const dt=Math.min(.08,(now-last)/1000);last=now;if(!manual){mixer.update(dt);firelight(selected.time);shadow.material.opacity=active==='Flight'?.32:active==='Takeoff'?1-.65*Math.min(1,selected.time):active==='Land'?.32+.68*Math.min(1,selected.time):1;renderer.render(scene,camera);}requestAnimationFrame(frame)}requestAnimationFrame(frame);
})().catch(e=>{document.querySelector('#status').textContent=e.message;console.error(e)});

