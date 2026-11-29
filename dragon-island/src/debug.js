import * as T from 'three';
// ?debug — sliders to tune poses live, skeleton overlay, act buttons.
export function debugPanel({dragon,scene,sky}){
  const box=document.createElement('div');
  box.style.cssText='position:fixed;right:6px;top:70px;z-index:50;background:#0009;color:#fff;font:11px/1.25 monospace;padding:6px;max-height:80vh;overflow:auto;width:230px;border-radius:8px';
  document.body.append(box);
  const helper=new T.SkeletonHelper(dragon.model);helper.visible=false;helper.material.depthTest=false;scene.add(helper);
  const ctl={freeze:false,speed:0,lie:0,crouch:0,fly:0,flap:0,wing:0,jaw:0,wag:0,useWing:false};
  const wing={sh:[...dragon.P.wingPose.fold.sh],el:[...dragon.P.wingPose.fold.el],wr:[...dragon.P.wingPose.fold.wr],fingers:dragon.P.wingPose.fold.fingers};
  function slider(label,get,set,min,max,step=1){
    const row=document.createElement('label');row.style.cssText='display:flex;gap:4px;align-items:center';
    const span=document.createElement('span');span.style.width='70px';span.textContent=label;
    const inp=document.createElement('input');inp.type='range';inp.min=min;inp.max=max;inp.step=step;inp.value=get();inp.style.flex='1';
    const val=document.createElement('b');val.textContent=get();val.style.width='34px';
    inp.oninput=()=>{set(Number(inp.value));val.textContent=inp.value};
    row.append(span,inp,val);box.append(row);
  }
  function check(label,get,set){const row=document.createElement('label');const c=document.createElement('input');c.type='checkbox';c.checked=get();c.onchange=()=>set(c.checked);row.append(c,' '+label);box.append(row)}
  function button(label,fn){const b=document.createElement('button');b.textContent=label;b.style.margin='2px';b.onclick=fn;box.append(b)}
  check('skeleton',()=>helper.visible,v=>helper.visible=v);
  check('manual pose (freeze brain)',()=>ctl.freeze,v=>ctl.freeze=v);
  for(const k of ['speed','lie','crouch','fly','flap','wing','jaw','wag'])slider(k,()=>ctl[k],v=>ctl[k]=v,0,k==='speed'?1.2:1,.01);
  check('wing sliders',()=>ctl.useWing,v=>{ctl.useWing=v;dragon.motion.state.debugWing=v?wing:null});
  for(const part of ['sh','el','wr'])for(let i=0;i<3;i++)slider(part+'.'+'xyz'[i],()=>wing[part][i],v=>wing[part][i]=v,-120,120,1);
  slider('fingers',()=>wing.fingers,v=>wing.fingers=v,0,1.5,.05);
  button('print wing',()=>console.log(JSON.stringify(wing)));
  for(const g of ['eat','roar','shake','stretch','hop','sniff'])button(g,()=>dragon.interrupt(dragon.gesture(g,2.2)));
  button('sleep',()=>dragon.interrupt(dragon.sleep(8)));
  button('wander',()=>dragon.interrupt(dragon.wander()));
  slider('hour',()=>sky.hour,v=>sky.setHour(v),0,24,.1);
  const orig=dragon.update.bind(dragon);
  dragon.update=(dt,ctx)=>{
    if(!ctl.freeze)return orig(dt,ctx);
    const c={speed:ctl.speed,lie:ctl.lie,crouch:ctl.crouch,fly:ctl.fly,flap:ctl.flap,wing:ctl.wing,jaw:ctl.jaw,wag:ctl.wag};
    dragon.act={name:'debug',t:0,idle:true,frame(){}};
    const out=dragon.motion.update(dt,c);
    dragon.root.position.set(dragon.pos.x,dragon.island.surface(dragon.pos.x,dragon.pos.y)+(out.bob+out.drop)*dragon.P.scale,dragon.pos.y);
    dragon.root.rotation.set(0,dragon.yaw,0);
  };
  // view('side'|'left'|'front'|'back'|'q', distance, height): park the camera around the dragon.
  window.view=(k='side',dist=6.5,h=1)=>{
    const {camera,controls}=window.app,p=dragon.root.position,y=dragon.yaw,f=[Math.sin(y),Math.cos(y)],l=[Math.cos(y),-Math.sin(y)];
    const dir={side:[-l[0],-l[1]],left:[l[0],l[1]],front:[f[0],f[1]],back:[-f[0],-f[1]],q:[f[0]*.7-l[0]*.7,f[1]*.7-l[1]*.7]}[k];
    camera.position.set(p.x+dir[0]*dist,p.y+h+.9,p.z+dir[1]*dist);controls.target.set(p.x,p.y+.9,p.z);controls.update();
  };
  window.clean=()=>{document.querySelector('#hud').style.display='none';box.style.opacity='0'};
  // quad(true): four views of the dragon in one frame (side, front, top, 3/4).
  const cams=[0,1,2,3].map(()=>new T.PerspectiveCamera(30,1,.05,100));
  window.quad=(on=true,dist=5.2)=>{
    const app=window.app,r=app.renderer;
    if(!on){app.render=()=>r.render(app.scene,app.camera);r.setScissorTest(false);return}
    app.render=()=>{
      const p=dragon.root.position,y=dragon.yaw,f=new T.Vector3(Math.sin(y),0,Math.cos(y)),l=new T.Vector3(Math.cos(y),0,-Math.sin(y));
      const c=new T.Vector3(p.x,p.y+.85,p.z);
      const spots=[l.clone().multiplyScalar(-dist).add(new T.Vector3(0,.3,0)),f.clone().multiplyScalar(dist).add(new T.Vector3(0,.4,0)),new T.Vector3(0,dist*1.1,0).addScaledVector(f,.01),f.clone().multiplyScalar(dist*.7).addScaledVector(l,dist*.7).add(new T.Vector3(0,1.4,0))];
      const W=r.domElement.clientWidth,H=r.domElement.clientHeight;r.setScissorTest(true);
      cams.forEach((cam,i)=>{const x=(i%2)*W/2,yy=(i<2?H/2:0);r.setViewport(x,yy,W/2,H/2);r.setScissor(x,yy,W/2,H/2);cam.aspect=W/H;cam.updateProjectionMatrix();cam.position.copy(c).add(spots[i]);cam.lookAt(c);r.render(app.scene,cam)});
    };
  };
  window.dbg={ctl,wing,helper,box};
}
