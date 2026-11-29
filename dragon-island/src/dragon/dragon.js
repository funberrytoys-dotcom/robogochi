import * as T from 'three';
import {Rig} from './rig.js';
import {createMotion} from './motion.js';

const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const sm=x=>{x=clamp(x,0,1);return x*x*(3-2*x)};
const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));

// One dragon living on the island: model + rig + motion + a small behaviour brain.
// The brain runs a queue of "acts"; each act sets motion targets until it finishes.
export class Dragon{
  constructor({gltf,profile,island,nav,scene,audio,fx}){
    this.P=profile;this.island=island;this.nav=nav;this.audio=audio;this.fx=fx;
    this.root=new T.Group();this.pose=new T.Group();this.root.add(this.pose);
    this.model=gltf.scene;this.pose.add(this.model);this.pose.scale.setScalar(profile.scale);
    this.model.traverse(n=>{if(n.isMesh){n.castShadow=true;n.frustumCulled=false}});
    this.skin=this.model.getObjectByProperty('isSkinnedMesh',true);
    const fireFx=this.model.getObjectByName('Fireball_FX');if(fireFx)fireFx.visible=false;
    this.rig=new Rig(this.model,profile);
    this.motion=createMotion(this.rig,profile);
    scene.add(this.root);

    // Paw contact: lowest skinned vertices, one per small cell, keep the paws on the ground.
    this.feet=[];
    const pts=this.skin.geometry.getAttribute('position'),cells=new Map();
    for(let i=0;i<pts.count;i++){const y=pts.getY(i);if(y>.05)continue;
      const key=Math.round(pts.getX(i)*12)+','+Math.round(pts.getZ(i)*12);
      if(!cells.has(key)||y<pts.getY(cells.get(key)))cells.set(key,i)}
    this.feet=[...cells.values()];

    this.pos=nav.nearest(new T.Vector2(0,.12));this.yaw=-.43;this.height=0;this.lift=0;this.pitch=0;
    this.c={speed:0,turn:0,wing:0};       // motion targets for this frame
    this.queue=[];this.act=null;this.clock=0;
    this.mood={hunger:.35,energy:.8,fun:.6};
    this.lookTarget=null;this.lookUntil=0;
    this.events=new T.EventDispatcher();
    this._v=new T.Vector3();this._w=new T.Vector3();
  }

  // ---- commands -----------------------------------------------------------------------------
  do(...acts){this.queue.push(...acts.filter(Boolean));return this}
  interrupt(...acts){this.queue=acts.filter(Boolean);if(this.act){this.act.interrupted=true;this.act.end?.(this.act)}this.act=null;return this}
  get busy(){return Boolean(this.act&&!this.act.idle)}
  get state(){return this.act?.name||'idle'}
  lookAt(point,seconds=2.5){this.lookTarget=point.clone();this.lookUntil=this.clock+seconds}

  // ---- acts -----------------------------------------------------------------------------------
  idle(seconds=3){return {name:'idle',idle:true,dur:seconds}}
  walkTo(target,{name='walk',speed=1}={}){
    return {name,start:a=>{a.route=this.nav.path(this.pos,target);a.leg=1;a.speed=speed;if(a.route.length<2||a.route[0].distanceTo(a.route.at(-1))<.05)a.done=true}}
  }
  wander(){const stops=[[0,.12],[1.05,-.48],[-.77,-.50],[.38,.58],[-.85,.41],[1.3,.3]];
    const [x,z]=stops[Math.floor(Math.random()*stops.length)];return this.walkTo(new T.Vector2(x,z))}
  face(point,name='turn'){return {name,face:point.clone(),dur:1.6}}
  gesture(name,dur,extra={}){return {name,gesture:name,dur,...extra}}
  sleep(dur=12){return {name:'sleep',dur,lie:1,sleeping:true}}

  // ---- per frame ------------------------------------------------------------------------------
  update(dt,{camera}){
    this.clock+=dt;
    const c=this.c;c.speed=0;c.turn=0;c.crouch=0;c.lie=0;c.fly=0;c.flap=0;c.jaw=0;c.chew=0;c.wag=0;c.happy=0;c.gesture=null;c.wing=0;c.look=null;c.reach=0;
    if(!this.act){this.act=this.queue.shift()||this.autonomous();this.act.t=0;this.act.start?.(this.act)}
    const a=this.act;a.t+=dt;
    let yawRate=0;

    if(a.route&&!a.done){ // follow a path
      const goal=a.route[a.leg],to=goal.clone().sub(this.pos),dist=to.length();
      if(dist<.08){if(++a.leg>=a.route.length)a.done=true}
      else{
        const want=Math.atan2(to.x,to.y),err=wrap(want-this.yaw);
        const turnMax=1.6/this.P.motion.heavy;
        yawRate=clamp(err*2.4,-turnMax,turnMax);
        const v=this.P.motion.walkSpeed*a.speed*sm(1-Math.abs(err)/1.2)*Math.min(1,dist/.25+.35);
        this.pos.addScaledVector(to.normalize(),Math.min(dist,v*dt));c.speed=v;
      }
    }
    if(a.face){
      const want=Math.atan2(a.face.x-this.pos.x,a.face.y-this.pos.y),err=wrap(want-this.yaw);
      yawRate=clamp(err*3,-1.5,1.5);if(Math.abs(err)<.05)a.done=true;
    }
    if(a.lie)c.lie=a.lie;
    if(a.gesture)c.gesture={name:a.gesture,t:clamp(a.t/a.dur,0,1)};
    a.frame?.(a,c,dt);
    if(!c.lie)c.jaw=Math.max(c.jaw,(c.jawVoice||0)*.8); // the mouth moves with the voice
    if(a.dur&&a.t>=a.dur)a.done=true;

    // Turning in place still moves the feet.
    this.yaw+=yawRate*dt;c.turn=yawRate;
    c.speed=Math.max(c.speed,Math.abs(yawRate)*.32);

    // Look at the finger / food / camera when asked.
    if(this.lookTarget&&this.clock<this.lookUntil&&!c.lie){
      const local=this.model.worldToLocal(this._v.copy(this.lookTarget));
      const head=this.rig.rec(this.P.head)?.restP; // rough: from the head height
      const yaw=Math.atan2(local.x,Math.max(.05,local.z))*180/Math.PI;
      const pitch=Math.atan2(local.y-.32,Math.hypot(local.x,local.z))*180/Math.PI;
      c.look={yaw,pitch};
    }

    // Motion + placement on the ground.
    const out=this.motion.update(dt,c,(id,front)=>{this.audio?.play('step');this.events.dispatchEvent({type:'step',front})});
    const S=this.P.scale,ground=this.island.surface(this.pos.x,this.pos.y);
    const fwd=new T.Vector2(Math.sin(this.yaw),Math.cos(this.yaw));
    const hF=this.nav.height(this.pos.x+fwd.x*.9,this.pos.y+fwd.y*.9),hB=this.nav.height(this.pos.x-fwd.x*.9,this.pos.y-fwd.y*.9);
    const slope=(hF>-4&&hB>-4)?Math.atan2(hB-hF,1.8):0;
    this.pitch+=(clamp(slope,-.25,.25)-this.pitch)*(1-Math.exp(-dt*4));
    this.root.position.set(this.pos.x,ground+this.height+(out.bob+out.drop)*S,this.pos.y);
    this.root.rotation.set(0,this.yaw,0);this.pose.rotation.set(this.pitch,0,0);

    // Never let a paw sink into the moss (only while standing).
    if(this.motion.state.lie<.3&&this.height<.05){
      this.root.updateMatrixWorld(true);let need=0;
      for(const i of this.feet){this.skin.getVertexPosition(i,this._w).applyMatrix4(this.skin.matrixWorld);
        need=Math.max(need,this.nav.height(this._w.x,this._w.z)-this._w.y)}
      if(need>=this.lift)this.lift=need;else this.lift+=(need-this.lift)*(1-Math.exp(-dt*12));
      this.root.position.y+=this.lift;
    }else this.lift*=Math.exp(-dt*6);

    if(a.done){a.end?.(a);this.events.dispatchEvent({type:'done',act:a.name});this.act=null}
  }

  // What the dragon does by itself when nobody asks.
  autonomous(){
    const r=Math.random();
    if(r<.38)return this.idle(3+Math.random()*3);
    if(r<.75)return this.wander();
    if(r<.85)return this.gesture('sniff',2.2);
    if(r<.93)return this.gesture('stretch',2.6);
    return this.gesture('shake',1.6);
  }

  mouth(out=new T.Vector3()){return this.rig.worldPos(this.P.mouth,out)}
  center(out=new T.Vector3()){return out.set(this.pos.x,this.root.position.y+.3*this.P.scale,this.pos.y)}
}
