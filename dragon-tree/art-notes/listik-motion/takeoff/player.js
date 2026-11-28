'use strict';
// rigData holds the skinning transforms evaluated by Blender. Frames in this
// track are spaced three display frames apart, except for its last interval.
const screenCanvas=document.querySelector('canvas');
const screenCtx=screenCanvas.getContext('2d');
const button=document.querySelector('button');
const clock=document.querySelector('output');
const smooth=(a,b,x)=>{let u=Math.max(0,Math.min(1,(x-a)/(b-a)));return u*u*(3-2*u)};
const files=Object.fromEntries(Object.entries(pictures).map(([name,b64])=>{
  const img=new Image();img.src='data:image/webp;base64,'+b64;return [name,img];
}));
async function run(){
  await Promise.all(Object.values(files).map(img=>img.decode()));
  const dragon=createListikRenderer(files.atlas,rigData),scale=1200/1850;
  const reduce=matchMedia('(prefers-reduced-motion: reduce)');
  let start=performance.now(),launch=null,lastIdle=0,from=0;
  let holdState='idle';
  const grab=createDragonGrab(screenCanvas,scale,()=>launch===null,state=>{
    holdState=state;
    button.disabled=state!=='idle';
    if(state==='idle')start=performance.now();
    return lastIdle;
  });
  button.disabled=false;
  button.onclick=()=>{
    if(launch===null){launch=performance.now();from=lastIdle;button.disabled=true;button.textContent='В полёте';}
    else{launch=null;start=performance.now();button.textContent='Взлететь';}
  };
  const capture=new URLSearchParams(location.search).has('capture');
  function tick(now,fixed){
    const elapsed=(now-start)/1000,active=launch!==null;
    const held=fixed===undefined?grab.update(now):null;
    let t,blend=1,drift=0;
    if(held){t=held.time;}
    else if(!active){lastIdle=t=.48-.48*Math.cos(elapsed*1.95);}
    else{
      const age=(now-launch)/1000;t=1.02+age;blend=smooth(0,.20,age);
      if(t>6.98){
        // Follow the airborne dragon. Pose and tail continue on a smooth glide
        // loop while the distant trees drift independently of its wings.
        const glide=t-6.98;t=6.98-.34*(1-Math.cos(glide*1.85));
        drift=28*glide;
      }
      if(age>3.6){button.disabled=false;button.textContent='Повторить';}
    }
    if(fixed!==undefined){t=fixed;blend=1;drift=0;}
    const camera=[746-1215*smooth(1.88,6.78,t),-140+122*smooth(1.94,4.83,t)];
    const sx=x=>600+(x-camera[0])*scale,sy=y=>360+(y+camera[1])*scale;
    const val=files.valley;
    const backgroundX=sx(-1490-820*smooth(2.07,6.7,t));
    const skyWidth=3450*scale;
    const x=backgroundX+drift*scale*.20;
    const offset=((x%skyWidth)+skyWidth)%skyWidth;
    for(let j=-1;j<1;j++){
      const left=offset+j*skyWidth,top=sy(-918),height=2560*scale;
      screenCtx.drawImage(val,0,val.height*.16,val.width,val.height*.69,left,top,skyWidth+1,height);
      if(!reduce.matches)GroveWaterfalls.draw(screenCtx,fixed??elapsed,left,top-height*.16/.69,skyWidth,height/.69,.57);
    }
    screenCtx.fillStyle='rgba(28,53,67,.075)';screenCtx.fillRect(0,0,1200,720);
    screenCtx.drawImage(files.perch,sx(-35+drift),sy(186),2190*scale,548*scale);
    screenCtx.drawImage(dragon(t,from,blend,camera,held?.deform),0,0);
    const state=holdState==='held'?'На руках':holdState==='returning'?'На ветку':
      !active?'На ветви':t<1.7?'Присед':t<1.97?'Толчок':t<2.49?'Отрыв':t<4.7?'Взмахи':'Планирование';
    if(clock.value!==state)clock.value=state;
    if(!capture)requestAnimationFrame(tick);
  }
  if(capture){window.drawTakeoffFrame=t=>tick(performance.now(),t);window.drawTakeoffFrame(0);}
  else requestAnimationFrame(tick);
}
run().catch(e=>{clock.value=e.message;button.disabled=true});
