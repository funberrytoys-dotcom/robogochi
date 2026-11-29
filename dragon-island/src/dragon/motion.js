// Layered procedural motion for a four-legged Tripo dragon.
// The brain sets *targets* (speed, lie, look, jaw, gestures...); this module smooths them and
// turns them into bone rotations every frame. Layers add up in model space:
//   posture (crouch / lie / fly) + gait + breathing + look + tail + wings + jaw + gestures.
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const sm=x=>{x=clamp(x,0,1);return x*x*(3-2*x)};
const bell=(t,a,b,c,d)=>sm((t-a)/Math.max(1e-5,b-a))*(1-sm((t-c)/Math.max(1e-5,d-c)));
const ease=(cur,target,rate,dt)=>cur+(target-cur)*(1-Math.exp(-rate*dt));
const TAU=Math.PI*2;

// Lateral-sequence walk of heavy quadrupeds: RH -> RF -> LH -> LF.
const PAW_OFFSET={RH:0,RF:.25,LH:.5,LF:.75};

export function createMotion(rig,P){
  const M=P.motion,W=P.wingPose;
  const s={speed:0,turn:0,crouch:0,lie:0,fly:0,wing:0,jaw:0,wag:0,lookYaw:0,lookPitch:0,chew:0,flap:0,happy:0,
    debugWing:null};
  let gait=0,clock=0,flapPhase=0,breathPhase=0,idleGaze=0,gazeYaw=0,gazePitch=0,nextGaze=2;
  const legs=Object.entries(P.legs).map(([id,l])=>({id,...l}));

  // ---- legs -------------------------------------------------------------------------------
  function frontLeg(l,cyc,amp,lean){
    const phi=((cyc%1)+1)%1*TAU;
    const swing=Math.pow(.5-.5*Math.cos(phi-2.35),2.1);
    const upperX=-19.5*Math.cos(phi-.18)-3.2*Math.sin(2*phi);
    const midX=30*swing-5.5*Math.max(0,Math.sin(phi))*(1-swing);
    const footX=-(upperX*.48)+16*swing;
    const upperZ=l.side*(2.4*Math.sin(phi)-3.6*swing+lean*3.2);
    rig.add(l.scap,upperX*.18*amp,0,0);
    rig.add(l.upper,upperX*amp,0,upperZ*amp);
    rig.add(l.mid,midX*amp,0,0);
    rig.add(l.foot,footX*amp,0,0);
    return swing;
  }
  function hindLeg(l,cyc,amp,lean){
    const phi=((cyc%1)+1)%1*TAU;
    const swing=Math.pow(.5-.5*Math.cos(phi-2.35),2.1);
    const push=Math.pow(.5+.5*Math.sin(phi-.55),2)*(1-swing);
    const upperX=-17*Math.cos(phi-.25)+4.5*push;
    const midX=28*swing-9*push+5*Math.max(0,Math.sin(phi))*(1-swing);
    const hockX=-16*swing+12*push-upperX*.24;
    const footX=12*swing+7.5*push-upperX*.28;
    const upperZ=l.side*(2.2*Math.sin(phi)-3.2*swing-lean*2.8);
    hindChain(l,upperX*amp,midX*amp,hockX*amp,footX*amp,upperZ*amp);
    return swing;
  }
  function hindChain(l,u,m,h,f,uz=0){
    rig.add(l.upper,u,0,uz);rig.add(l.mid,m,0,0);rig.add(l.hock,h,0,0);rig.add(l.foot,f*(l.footScale??1),0,0);
    if(l.toe)rig.add(l.toe,f*.45,0,0);
    if(l.aux){rig.add(l.aux[0],u*.92,0,uz*.85);rig.add(l.aux[1],m*.92,0,0);rig.add(l.aux[2],h*.85,0,0);rig.add(l.aux[3],f*.8,0,0)}
  }
  // Folding the legs under the body (crouch, lying down). Paws stay where they are; the body sinks.
  function fold(a,splay=1){
    if(a<1e-4)return;
    for(const l of legs){
      if(l.front){
        rig.add(l.upper,-22*a,0,l.side*8*a*splay);rig.add(l.mid,46*a,0,0);rig.add(l.foot,-26*a,0,0);rig.add(l.scap,-4*a,0,0);
      }else hindChain(l,-30*a,52*a,-26*a,10*a,l.side*7*a*splay);
    }
  }
  function tuck(t,reach){
    const k=clamp(t*(1-reach*.85),0,1);
    for(const l of legs){
      if(l.front){rig.add(l.upper,34*k-32*reach,0,l.side*(-7*k+5*reach));rig.add(l.mid,46*k-8*reach,0,0);rig.add(l.foot,22*k+14*reach,0,0)}
      else hindChain(l,48*k-22*reach,32*k-12*reach,-14*k+8*reach,24*k+10*reach,l.side*(-6*k+4*reach));
    }
  }

  // ---- wings ------------------------------------------------------------------------------
  function wingPose(w,sh,el,wr,fk){
    const sg=w.side;
    rig.add(w.sh,sh[0],sg*sh[1],sg*sh[2]);rig.add(w.el,el[0],sg*el[1],sg*el[2]);rig.add(w.wr,wr[0],sg*wr[1],sg*wr[2]);
    for(const [name,depth] of w.fingers){const k=depth===1?fk:fk*.7;rig.add(name,wr[0]*k*.45,sg*wr[1]*k*.55,sg*wr[2]*k)}
  }
  const mix3=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t];
  function wings(open,flapAmt,phase,shiver){
    const f=W.fold,o=W.spread;
    for(const w of Object.values(P.wings)){
      const dbg=s.debugWing;
      let sh=mix3(f.sh,o.sh,open),el=mix3(f.el,o.el,open),wr=mix3(f.wr,o.wr,open);
      if(dbg){sh=dbg.sh;el=dbg.el;wr=dbg.wr}
      const fk=dbg?dbg.fingers:f.fingers+(o.fingers-f.fingers)*open;
      // Flap: the whole arm beats, the hand lags behind the shoulder.
      const beat=Math.sin(phase),lag=Math.sin(phase-.7),lag2=Math.sin(phase-1.3);
      sh=[sh[0]-4*flapAmt*beat,sh[1]+6*flapAmt*lag,sh[2]-34*flapAmt*beat];
      el=[el[0],el[1],el[2]-14*flapAmt*lag];
      wr=[wr[0],wr[1],wr[2]-18*flapAmt*lag2+shiver];
      wingPose(w,sh,el,wr,fk);
    }
  }

  // ---- update -----------------------------------------------------------------------------
  // c: {speed, turn, crouch, lie, fly, wing, flap, jaw, chew, wag, look:{yaw,pitch}|null, gesture:{name,t,w}}
  function update(dt,c,onStep){
    clock+=dt;
    s.speed=ease(s.speed,c.speed||0,7,dt);
    s.turn=ease(s.turn,c.turn||0,5/M.heavy,dt);
    s.crouch=ease(s.crouch,c.crouch||0,5,dt);
    s.lie=ease(s.lie,c.lie||0,c.lie?1.6:2.4,dt);
    s.fly=ease(s.fly,c.fly||0,3,dt);
    s.wing=ease(s.wing,c.wing??0,4,dt);
    s.flap=ease(s.flap,c.flap||0,4,dt);
    s.jaw=ease(s.jaw,c.jaw||0,14,dt);
    s.chew=ease(s.chew,c.chew||0,8,dt);
    s.wag=ease(s.wag,c.wag||0,4,dt);
    s.happy=ease(s.happy,c.happy||0,3,dt);
    rig.clear();

    const ground=(1-s.fly)*(1-s.lie);
    // Gait phase follows the distance travelled, so paws do not skate.
    const prev=gait;gait+=s.speed*dt/M.stride;
    const amp=clamp(s.speed/M.walkSpeed,0,1.2)*ground*M.gaitAmp;
    const lean=clamp(s.turn/1.4,-1,1);
    if(amp>.02){
      for(const l of legs){
        const off=PAW_OFFSET[l.id];
        if(l.front)frontLeg(l,gait+off,amp,lean);else hindLeg(l,gait+off,amp,lean);
        // Footfall: the moment the swing ends (phase ~ 0.03 after the swing peak).
        const a=((prev+off-.03)%1+1)%1,b=((gait+off-.03)%1+1)%1;
        if(b<a&&amp>.25)onStep?.(l.id,l.front);
      }
    }
    const stepPhase=gait*TAU*2;
    const bob=-M.bob*amp*(.5-.5*Math.cos(stepPhase));

    // Breathing: slow chest swell, the whole body rises a hair.
    breathPhase+=dt*M.breathRate*TAU*(1+s.happy*.6);
    const breath=Math.sin(breathPhase)*M.breath*(1-.5*amp);
    rig.add(P.spine[0],-breath*.5,0,0);rig.add(P.spine[1],-breath*.7,0,0);
    rig.add(P.neck[0],breath*.4,0,0);

    // Walking sway: shoulders roll, spine yaws into turns.
    const sway=Math.sin(gait*TAU)*amp;
    rig.add(P.hips,0,-1.6*sway-6*lean*ground,1.6*sway);
    rig.add(P.spine[0],0,3*lean*ground,-1.2*sway);
    rig.add(P.spine[1],0,4*lean*ground,-1.2*sway);
    rig.add(P.neck[0],2*Math.sin(stepPhase)*amp,-2*sway+5*lean,0);

    // Posture layers.
    fold(s.crouch*.6+s.lie*1.05,1+s.lie*.6);
    if(s.lie>.01){
      // Lying down: head rests low, tail curls toward the head.
      rig.add(P.neck[0],10*s.lie,0,0);rig.add(P.neck[1],8*s.lie,0,0);rig.add(P.head,-6*s.lie,0,0);
      P.tail.forEach((b,i)=>rig.add(b,-4*s.lie,(10+i*5)*s.lie,0));
    }
    if(s.fly>.01){
      tuck(s.fly,c.reach||0);
      rig.add(P.hips,-4*s.fly,0,0);rig.add(P.neck[0],-8*s.fly,0,0);rig.add(P.head,6*s.fly,0,0);
      P.tail.forEach((b,i)=>rig.add(b,(-3-i*1.5)*s.fly+3*Math.sin(flapPhase-1.2-i*.5)*s.flap,0,0));
    }

    // Look: idle glances when nobody gives a target.
    let lookYaw=0,lookPitch=0;
    if(c.look){lookYaw=c.look.yaw;lookPitch=c.look.pitch;nextGaze=clock+2+Math.random()*3}
    else if(ground>.5){
      if(clock>nextGaze){idleGaze=(Math.random()-.5)*60;gazePitch=(Math.random()-.3)*14;nextGaze=clock+2.5+Math.random()*4}
      lookYaw=idleGaze*(1-amp);lookPitch=gazePitch*(1-amp);
    }
    gazeYaw=ease(gazeYaw,clamp(lookYaw,-65,65),c.look?6:2.2,dt);
    gazeYaw=clamp(gazeYaw,-65,65);
    s.lookYaw=gazeYaw;s.lookPitch=ease(s.lookPitch,clamp(lookPitch,-30,35),c.look?6:2.2,dt);
    const ly=s.lookYaw*(1-s.lie*.6),lp=s.lookPitch;
    rig.add(P.neck[0],-lp*.25,ly*.25,0);rig.add(P.neck[1],-lp*.3,ly*.32,0);rig.add(P.head,-lp*.45,ly*.43,-ly*.08);

    // Tail: slow idle sway, happy wag, swing against turns.
    const wagHz=.35+s.wag*1.8,wagAmp=M.tailSway*(1-amp*.4)+s.wag*9;
    P.tail.forEach((b,i)=>{
      const lag=i*.55;
      rig.add(b,(1.5+i*.6)*Math.sin(clock*.9-lag)*.4-1.5*amp,wagAmp*(.4+i*.2)*Math.sin(clock*wagHz*TAU-lag)-lean*(4+i*2)*ground+sway*2,0);
    });

    // Wings.
    flapPhase+=dt*TAU*(1.1+1.4*s.flap);
    const shiver=s.happy*3*Math.sin(clock*22);
    wings(Math.max(s.wing,s.fly*.95),s.flap,flapPhase,shiver);

    // Jaw: open amount plus chewing.
    const chew=s.chew*(.5-.5*Math.cos(clock*TAU*2.3));
    rig.add(P.jaw,(s.jaw+chew*.45)*M.jawMax,0,0);
    if(s.chew>.01)rig.add(P.head,-3*chew,0,0);

    // Gestures (one-shot curves driven by the brain with t: 0..1).
    const g=c.gesture;
    if(g){const t=g.t,w=g.w??1;
      if(g.name==='eat'){ // head goes down to the food and chews
        const down=bell(t,.0,.18,.85,1)*w;
        rig.add(P.neck[0],16*down,0,0);rig.add(P.neck[1],14*down,0,0);rig.add(P.head,10*down,0,0);fold(.25*down);
      }
      if(g.name==='roar'){ // rear the head, then thrust it forward
        const up=bell(t,0,.2,.35,.55)*w,out=bell(t,.3,.45,.8,1)*w;
        rig.add(P.neck[0],-14*up+6*out,0,0);rig.add(P.neck[1],-10*up+8*out,0,0);rig.add(P.head,-12*up-6*out,0,0);
        rig.add(P.spine[1],-5*up,0,0);fold(.2*out);
      }
      if(g.name==='shake'){ // a wet-dog shake from the shoulders down the tail
        const env=bell(t,0,.12,.75,1)*w,osc=Math.sin(t*TAU*6);
        rig.add(P.spine[1],0,0,9*osc*env);rig.add(P.spine[0],0,0,-7*osc*env);rig.add(P.neck[1],0,6*osc*env,10*osc*env);rig.add(P.head,0,0,-8*osc*env);
        P.tail.forEach((b,i)=>rig.add(b,0,14*Math.sin(t*TAU*6-i*.6)*env,0));
      }
      if(g.name==='stretch'){ // play bow: front low, rump high, wings open wide
        const env=bell(t,0,.3,.7,1)*w;
        for(const l of legs){if(l.front){rig.add(l.upper,-30*env,0,0);rig.add(l.mid,36*env,0,0);rig.add(l.foot,-12*env,0,0)}}
        rig.add(P.spine[1],8*env,0,0);rig.add(P.neck[0],-8*env,0,0);rig.add(P.head,-10*env,0,0);
        P.tail.forEach((b,i)=>rig.add(b,-6*env*(1+i*.3),0,0));
      }
      if(g.name==='hop'){ // tiny happy stomp
        const env=bell(t,0,.25,.45,.7)*w;fold(.35*env);rig.add(P.neck[0],-6*env,0,0);
      }
      if(g.name==='sniff'){
        const env=bell(t,0,.2,.8,1)*w,nod=Math.sin(t*TAU*5)*env;
        rig.add(P.neck[0],12*env,0,0);rig.add(P.head,6*env+4*nod,0,0);
      }
    }

    rig.apply();
    const drop=-(M.lieDrop*s.lie+M.crouchDrop*s.crouch);
    return {bob,drop,amp,lean,breath};
  }
  return {update,state:s,get gait(){return gait}};
}
