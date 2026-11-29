import * as T from 'three';
import {makeBerries} from '../fx/fx.js';

const sm=x=>{x=Math.max(0,Math.min(1,x));return x*x*(3-2*x)};

// Care actions: what happens when the child feeds, pets, plays with or puts the dragon to bed.
// Each action is a short script of dragon "acts" plus effects, sounds and rewards.
export function createCare({dragon,island,scene,fx,audio,state,hud,camera}){
  const berries=makeBerries();berries.visible=false;scene.add(berries);
  const v=new T.Vector3(),w=new T.Vector3();
  let petUntil=0,petHeartAt=0,petPurrAt=0,petXp=0,treeCooldown=0,playCount=0;
  const S=dragon.P.scale;
  const sleeping=()=>dragon.state==='sleep';
  const fwd=()=>new T.Vector2(Math.sin(dragon.yaw),Math.cos(dragon.yaw));
  const head=(out=v)=>dragon.mouth(out);
  const cameraPoint=()=>camera.position.clone();

  function float(text,at){hud.float(text,at)}
  function reward(gems,xp,at){
    const up=state.reward(gems,xp);
    if(gems)float('+'+gems,at||dragon.center(w).add(new T.Vector3(0,1.4,0)));
    if(gems)audio.play('gem');
    if(up)levelUp();
  }
  function levelUp(){
    const lvl=state.data.level;
    hud.toast(`Уровень ${lvl}! Дружба крепнет`,'heart');audio.play('level');
    const c=dragon.center(w);fx.sparkles(c.clone().add(new T.Vector3(0,1.6,0)),30,1.2);fx.hearts(c.clone().add(new T.Vector3(0,1.2,0)),10);
    dragon.interrupt(dragon.gesture('hop',1.1),dragon.gesture('shake',1.4));
  }

  // --- waking up: yawn, stretch, shake ---------------------------------------------------------
  function wakeActs(){
    return [
      {name:'wake',dur:1.6,lie:1,frame:(a,c)=>{c.lie=1-sm(a.t/1.6)}},
      {name:'yawn',dur:1.8,frame:(a,c)=>{const t=a.t/1.8;c.jaw=sm(t/.3)*(1-sm((t-.65)/.3));c.look={yaw:0,pitch:20*sm(t/.3)*(1-sm((t-.7)/.3))};if(!a.s){a.s=1;audio.play('yawn')}}},
      dragon.gesture('stretch',2.2,{frame:(a,c)=>{c.wing=.9*Math.sin(Math.PI*Math.min(1,a.t/2.2))}}),
      dragon.gesture('shake',1.4)
    ];
  }
  function wake(then=[]){dragon.interrupt(...wakeActs(),...then);hud.setSleeping(false)}

  // --- feeding ----------------------------------------------------------------------------------
  function feed(){
    audio.start();
    if(berries.visible)return;
    const spot=dragon.nav.berry(dragon.nav.nearest(dragon.pos.clone().addScaledVector(fwd(),.5)),dragon.yaw);
    berries.position.set(spot.x,island.surface(spot.x,spot.y),spot.y);berries.scale.setScalar(.01);berries.visible=true;berries.userData.t=0;
    fx.sparkles(berries.position.clone().add(new T.Vector3(0,.3,0)),10,.3,0xff9ab5);audio.play('pop',2);
    const dir=new T.Vector2(spot.x-dragon.pos.x,spot.y-dragon.pos.y);const dist=dir.length();dir.normalize();
    const stand=spot.clone().addScaledVector(dir,-1.45*S/3.55);
    const eat={name:'eat',gesture:'eat',dur:3.4,frame:(a,c)=>{
      const t=a.t/3.4;c.chew=t>.18&&t<.85?1:0;dragon.lookAt(berries.position,.5);
      if(t>.18&&t<.85&&a.t>(a.next||0)){a.next=a.t+.42;audio.play('crunch')}
      berries.scale.setScalar(Math.max(.01,1-sm((t-.2)/.6)));
      if(t>.85&&berries.visible){berries.visible=false}
    },end:a=>{berries.visible=false;if(a.interrupted)return;state.need('hunger',.45);reward(3,14);fx.hearts(head(v).add(new T.Vector3(0,.3,0)),6);audio.play('purr')}};
    const happy={name:'happy',dur:2.2,frame:(a,c)=>{c.happy=1;c.wag=1;dragon.lookAt(cameraPoint(),.3)}};
    const acts=[dragon.face(spot)];
    if(dist>1.6*S/3.55)acts.push(dragon.walkTo(stand,{name:'go-eat'}));
    acts.push(dragon.face(spot),eat,dragon.gesture('hop',1),happy);
    if(sleeping())wake(acts);else dragon.interrupt(...acts);
    hud.pulse('feed',false);
  }

  // --- petting: stroke the dragon with a finger -----------------------------------------------------
  function stroke(point){
    audio.start();
    const now=performance.now();
    if(sleeping()){if(now>petHeartAt){petHeartAt=now+500;fx.hearts(point,1);reward(0,1)}return}
    if(dragon.state!=='petted')dragon.interrupt({name:'petted',idle:false,frame:(a,c)=>{
      c.happy=1;c.wag=1;c.crouch=.35;dragon.lookAt(cameraPoint(),.4);
      if(performance.now()>petUntil)a.done=true;
    }});
    petUntil=now+900;
    if(now>petHeartAt){petHeartAt=now+260;fx.hearts(point,2)}
    if(now>petPurrAt){petPurrAt=now+2600;audio.play('purr',1.05)}
    petXp+=1;if(petXp%6===0){state.need('fun',.05);reward(petXp%18===0?1:0,4,point)}
  }
  function petHint(){hud.toast('Погладь дракона пальцем','pet');hud.showHand(true)}

  // --- play: a happy roar, a fire breath into the sky and fireworks ----------------------------------
  function play(){
    audio.start();
    if(sleeping()){wake([]);return}
    playCount++;
    const show={name:'fire-show',dur:3.6,frame:(a,c)=>{
      const t=a.t;c.wing=sm(t/.6)*.85;c.look={yaw:0,pitch:38*sm(t/.5)};
      if(!a.r&&t>.25){a.r=1;audio.play('roar',1.18)}
      c.jaw=Math.max(audio.jaw()*.9,t>.9&&t<2.4?.75:0);
      if(t>.95&&t<2.3){
        const m=head(v),dir=w.set(0,1,0).applyAxisAngle(new T.Vector3(1,0,0),0).add(new T.Vector3(Math.sin(dragon.yaw),0,Math.cos(dragon.yaw)).multiplyScalar(.55)).normalize();
        fx.flame(m,dir,2);if(!a.f){a.f=1;audio.play('flame')}
      }
      if(t>1.2&&(a.k||0)<3&&t>1.2+(a.k||0)*.45){
        a.k=(a.k||0)+1;const c0=dragon.center(new T.Vector3());
        const p=c0.add(new T.Vector3((Math.random()-.5)*3,4.2+Math.random()*1.4,(Math.random()-.5)*3));
        setTimeout(()=>{fx.firework(p);audio.play('firework')},500+Math.random()*200);
      }
    },end:a=>{if(a.interrupted)return;state.need('fun',.4);state.need('energy',-.06);reward(4,16)}};
    dragon.interrupt(dragon.gesture('stretch',1.4),show,dragon.gesture('hop',1),{name:'happy',dur:1.6,frame:(a,c)=>{c.wag=1;c.happy=1}});
    hud.pulse('play',false);
  }

  // --- sleep ------------------------------------------------------------------------------------
  function sleep(){
    audio.start();
    if(sleeping()){wake();return}
    const nap={name:'sleep',lie:1,sleeping:true,dur:40,frame:(a,c)=>{
      c.lie=1;c.look=null;
      if(a.t>1.8&&a.t>(a.z||0)){a.z=a.t+1.1;fx.zzz(head(v).add(new T.Vector3(0,.25,0)))}
      if(a.t>2&&a.t>(a.s||0)){a.s=a.t+3.6;audio.play('snore')}
      if(state.data.needs.energy>=.999&&a.t>6)a.done=true;
    },end:a=>{if(a.done&&!a.interrupted){hud.setSleeping(false);dragon.do(...wakeActs())}}};
    dragon.interrupt(dragon.gesture('sniff',1.2),nap);
    hud.setSleeping(true);hud.pulse('sleep',false);
  }

  // --- taps ---------------------------------------------------------------------------------------
  function poke(point){
    audio.start();
    if(sleeping()){fx.zzz(point);audio.play('snore');return}
    dragon.lookAt(cameraPoint(),2.5);
    if(dragon.busy&&dragon.state!=='walk')return;
    dragon.interrupt(dragon.gesture('hop',.9),{name:'happy',dur:1.4,frame:(a,c)=>{c.wag=1;c.happy=1;dragon.lookAt(cameraPoint(),.3);if(!a.s){a.s=1;audio.play('grumble',1.25)}}});
    fx.sparkles(point,6,.2);reward(0,2);
  }
  function tapTree(point){
    audio.start();
    island.heart.boost(1.2);audio.play('chime',state.data.treeTaps++);fx.sparkles(island.heart.worldPos(v),14,.4,0xffd27a);
    const now=performance.now();if(now>treeCooldown){treeCooldown=now+5000;reward(1,3,island.heart.worldPos(new T.Vector3()))}
  }

  // --- per frame: needs, bubbles ---------------------------------------------------------------------
  let bubbleNeed=null;
  function update(dt){
    state.tick(dt,{sleeping:sleeping()});
    if(berries.visible&&berries.userData.t<1){berries.userData.t=Math.min(1,berries.userData.t+dt*3);if(dragon.state!=='eat')berries.scale.setScalar(sm(berries.userData.t))}
    const n=state.data.needs;
    let need=null;
    if(!dragon.busy){if(n.hunger<.3)need='feed';else if(n.energy<.25)need='sleep';else if(n.fun<.3)need='play'}
    if(need!==bubbleNeed){bubbleNeed=need;hud.bubble(need);['feed','sleep','play'].forEach(k=>hud.pulse(k,k===need))}
    if(need)hud.placeBubble(dragon.mouth(v).add(new T.Vector3(0,.9,0)));
  }

  return {feed,stroke,petHint,play,sleep,poke,tapTree,update,wake};
}
