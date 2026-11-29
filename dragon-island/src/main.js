import * as T from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import './ui/style.css';
import {loadAssets} from './assets.js';
import {makeSky} from './world/sky.js';
import {buildIsland} from './world/island.js';
import {Dragon} from './dragon/dragon.js';
import {KOCHKAR_ELDER} from './dragon/profiles.js';
import {createFx} from './fx/fx.js';
import {createAudio} from './audio/audio.js';
import {createState} from './game/state.js';
import {createCare} from './game/care.js';
import {createHud} from './ui/hud.js';
import {createCameraRig} from './camera.js';

const params=new URLSearchParams(location.search);
const isMobile=/Android|iPhone|iPad|iPod/i.test(navigator.userAgent)||(matchMedia('(pointer:coarse)').matches&&innerWidth<900);
const canvas=document.querySelector('#scene');
const fill=document.querySelector('#load-fill'),loadText=document.querySelector('#load-text');

async function main(){
  const renderer=new T.WebGLRenderer({canvas,antialias:!isMobile||devicePixelRatio<2,powerPreference:'high-performance'});
  renderer.setPixelRatio(Math.min(devicePixelRatio,isMobile?1.5:1.75));
  renderer.outputColorSpace=T.SRGBColorSpace;renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.08;
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap;

  const assets=await loadAssets(p=>{fill.style.width=Math.round(p*100)+'%'});
  loadText.textContent='Почти готово…';
  await new Promise(r=>setTimeout(r,30));

  const scene=new T.Scene();
  const camera=new T.PerspectiveCamera(42,1,.07,180);
  const controls=new OrbitControls(camera,canvas);
  controls.enableDamping=true;controls.enablePan=false;controls.minDistance=3.5;controls.maxDistance=22;
  controls.minPolarAngle=.45;controls.maxPolarAngle=1.42;controls.rotateSpeed=.6;controls.zoomSpeed=.8;

  const sky=makeSky(scene,assets.sky,{isMobile});
  const island=buildIsland(scene,assets.island,{isMobile});
  const audio=createAudio();
  const fx=createFx(scene);
  const state=createState();
  const nav=island.navFor(KOCHKAR_ELDER.navRadius);
  const dragon=new Dragon({gltf:assets.dragon,profile:KOCHKAR_ELDER,island,nav,scene,audio,fx});
  const hud=createHud({state,audio,camera,profile:KOCHKAR_ELDER});
  const care=createCare({dragon,island,scene,fx,audio,state,hud,camera});
  const rig=createCameraRig({camera,canvas,controls,dragon,island,care,hud});
  dragon.events.addEventListener('step',e=>{if(e.front)fx.dust(dragon.center(new T.Vector3()).setY(dragon.root.position.y+.05),1,.5)});

  hud.on('feed',()=>{care.feed();rig.focus('close',6)});
  hud.on('pet',()=>{care.petHint();rig.focus('close',5)});
  hud.on('play',()=>{care.play();rig.focus('sky',5)});
  hud.on('sleep',()=>{care.sleep();rig.focus('close',4)});

  function resize(){
    const w=innerWidth,h=innerHeight;renderer.setSize(w,h,false);camera.aspect=w/h;camera.fov=w/h<.8?52:38;camera.updateProjectionMatrix();
  }
  resize();addEventListener('resize',resize);
  // Start looking at the dragon's face from the front-right, a little from above.
  const c0=dragon.center(new T.Vector3()),y0=dragon.yaw+.75;
  controls.target.copy(c0);camera.position.set(c0.x+Math.sin(y0)*10,c0.y+4.2,c0.z+Math.cos(y0)*10);controls.update();

  if(params.has('debug'))(await import('./debug.js')).debugPanel({dragon,scene,sky,camera,controls});

  let last=performance.now(),clock=0;
  const app={renderer,scene,camera,controls,sky,island,dragon,state,care,hud,fx,audio,rig,paused:false,render:()=>renderer.render(scene,camera)};
  window.app=app;
  function step(dt){
    const s=sky.update(dt,camera,audio);
    island.update(clock,dt,s);
    dragon.c.jawVoice=audio.jaw();
    dragon.update(dt,{camera});
    care.update(dt);
    fx.update(dt);
    rig.update(dt);
    controls.update();
    app.render();
  }
  function frame(t){
    requestAnimationFrame(frame);
    if(document.hidden||app.paused)return;
    const dt=Math.min(.1,(t-last)/1000);last=t;clock+=dt;
    step(dt);
  }
  app.step=(sec,n=1)=>{for(let i=0;i<n;i++){clock+=sec;step(sec)}};
  document.addEventListener('visibilitychange',()=>{last=performance.now();if(document.hidden){audio.suspend();state.save()}else audio.resume()});
  canvas.addEventListener('pointerdown',()=>audio.start(),{once:true});
  document.querySelector('#loading').classList.add('gone');
  hud.show();
  requestAnimationFrame(frame);
}
main().catch(e=>{console.error(e);loadText.textContent='Не получилось открыть остров: '+e.message});
