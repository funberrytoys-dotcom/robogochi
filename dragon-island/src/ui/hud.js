import * as T from 'three';
import {ICONS,gemDataUrl} from './icons.js';

// The kid-facing interface: four big action buttons, crystals, friendship, need bubbles, toasts.
export function createHud({state,audio,camera,profile}){
  const $=s=>document.querySelector(s);
  const hud=$('#hud'),gems=$('#gems'),level=$('#level'),bond=$('#bond-fill'),bubble=$('#bubble'),toastEl=$('#toast'),sound=$('#sound');
  document.querySelectorAll('.gem').forEach(g=>g.style.backgroundImage=`url("${gemDataUrl}")`);
  $('.profile .avatar').style.backgroundImage=`url("${import.meta.env.BASE_URL}ui/${profile.avatar}")`;
  $('#dragon-name').textContent=profile.name;
  const buttons={};
  document.querySelectorAll('.act').forEach(b=>{const k=b.dataset.act;buttons[k]=b;b.querySelector('.ico').innerHTML=ICONS[k]});
  const showSound=on=>{sound.innerHTML=on?ICONS.soundOn:ICONS.soundOff;sound.setAttribute('aria-pressed',String(on))};
  showSound(audio.enabled);audio.onChange(showSound);
  sound.onclick=()=>{audio.start();audio.setEnabled(!audio.enabled)};

  let shownGems=state.data.gems;
  function render(){
    const d=state.data;level.textContent=d.level;bond.style.width=Math.round(state.progress()*100)+'%';
  }
  function countTo(target){
    const from=shownGems,t0=performance.now();
    const tick=t=>{const u=Math.min(1,(t-t0)/500);shownGems=Math.round(from+(target-from)*u);gems.textContent=shownGems;if(u<1)requestAnimationFrame(tick)};
    requestAnimationFrame(tick);
  }
  gems.textContent=shownGems;render();
  state.on(e=>{render();if(e.type==='reward'||e.type==='reset')countTo(state.data.gems)});

  const v=new T.Vector3();
  function toScreen(world){v.copy(world).project(camera);return {x:(v.x*.5+.5)*innerWidth,y:(-v.y*.5+.5)*innerHeight,front:v.z<1}}
  let toastTimer=0;
  const hand=document.createElement('div');hand.className='hand-hint';hand.innerHTML=ICONS.pet;hand.hidden=true;hud.append(hand);

  return {
    on(act,fn){buttons[act].onclick=()=>{fn();buttons[act].blur()}},
    toast(text,icon){
      toastEl.innerHTML=(icon?ICONS[icon]:'')+`<span>${text}</span>`;toastEl.hidden=false;
      toastEl.style.animation='none';toastEl.offsetWidth;toastEl.style.animation='';
      clearTimeout(toastTimer);toastTimer=setTimeout(()=>toastEl.hidden=true,2600);
    },
    float(text,world){
      const p=toScreen(world);if(!p.front)return;
      const el=document.createElement('div');el.className='float';el.innerHTML=`<span class="gem" style="background-image:url('${gemDataUrl}')"></span>${text}`;
      el.style.left=(p.x-30)+'px';el.style.top=(p.y-20)+'px';document.body.append(el);setTimeout(()=>el.remove(),1400);
    },
    bubble(need){if(!need){bubble.hidden=true;return}bubble.innerHTML=ICONS[need];bubble.hidden=false},
    placeBubble(world){const p=toScreen(world);bubble.style.left=Math.max(40,Math.min(innerWidth-40,p.x))+'px';bubble.style.top=Math.max(150,p.y)+'px'},
    pulse(act,on){buttons[act]?.classList.toggle('glow',on)},
    setSleeping(on){
      const b=buttons.sleep;b.querySelector('.ico').innerHTML=on?ICONS.wake:ICONS.sleep;b.querySelector('.lbl').textContent=on?'Разбудить':'Спать';
    },
    showHand(on,world){
      hand.hidden=!on;if(on){clearTimeout(hand._t);hand._t=setTimeout(()=>hand.hidden=true,3200)}
    },
    placeHand(world){if(hand.hidden)return;const p=toScreen(world);hand.style.left=p.x+'px';hand.style.top=p.y+'px'},
    show(){hud.hidden=false}
  };
}
