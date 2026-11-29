import * as T from 'three';

// Camera that keeps the dragon in frame on a phone, plus touch routing:
// a finger on the dragon pets it (or taps it), a finger elsewhere turns/zooms the island.
export function createCameraRig({camera,canvas,controls,dragon,island,care,hud}){
  const ray=new T.Raycaster(),ndc=new T.Vector2(),tmp=new T.Vector3(),goal=new T.Vector3(),off=new T.Vector3();
  let userUntil=0,focus='normal',focusUntil=0,userDist=null;

  // Invisible hit spheres on the body (cheap to raycast, unlike the skinned mesh).
  const hits=[];
  const mat=new T.MeshBasicMaterial({visible:false});
  for(const [bone,r] of dragon.P.hitSpheres){
    const b=dragon.rig.find(bone);if(!b)continue;
    const m=new T.Mesh(new T.SphereGeometry(r,10,8),mat);b.add(m);hits.push(m);
  }
  const pick=(e,objs)=>{const r=canvas.getBoundingClientRect();ndc.set((e.clientX-r.left)/r.width*2-1,-(e.clientY-r.top)/r.height*2+1);ray.setFromCamera(ndc,camera);return ray.intersectObjects(objs,true)[0]};

  // ---- touch routing ----
  let g=null;
  canvas.addEventListener('pointerdown',e=>{
    if(!e.isPrimary){if(g){g=null;controls.enabled=true}return}
    const hit=pick(e,hits);
    if(hit){g={kind:'dragon',x:e.clientX,y:e.clientY,moved:0,point:hit.point.clone(),id:e.pointerId};controls.enabled=false;canvas.setPointerCapture?.(e.pointerId);return}
    const tree=pick(e,[island.tree]);
    g={kind:tree?'tree':'world',x:e.clientX,y:e.clientY,moved:0,point:tree?.point};
    userUntil=performance.now()+8000;
  },{capture:true});
  canvas.addEventListener('pointermove',e=>{
    if(!g||!e.isPrimary)return;
    g.moved=Math.max(g.moved,Math.hypot(e.clientX-g.x,e.clientY-g.y));
    if(g.kind==='dragon'&&g.moved>10){const hit=pick(e,hits);if(hit){care.stroke(hit.point);hud.showHand(false)}}
  });
  const up=e=>{
    if(!g||!e.isPrimary)return;
    if(g.moved<10){if(g.kind==='dragon')care.poke(g.point);else if(g.kind==='tree')care.tapTree(g.point)}
    if(g.kind==='dragon')controls.enabled=true;
    g=null;
  };
  canvas.addEventListener('pointerup',up);canvas.addEventListener('pointercancel',up);
  controls.addEventListener('start',()=>{userUntil=performance.now()+8000});
  controls.addEventListener('end',()=>{userDist=camera.position.distanceTo(controls.target)/autoDist();userUntil=performance.now()+8000});

  // ---- framing ----
  function autoDist(){
    const vf=camera.fov*Math.PI/180,hf=2*Math.atan(Math.tan(vf/2)*camera.aspect);
    const width=dragon.P.scale*1.15*({close:.86,normal:1.05,wide:1.5,sky:1.6}[focus]);
    const d=Math.max(width/2/Math.tan(hf/2)*.9,(width*.75)/2/Math.tan(vf/2)*1.25); // fit across and up
    return T.MathUtils.clamp(d,4.2,17);
  }
  function update(dt){
    if(focus!=='normal'&&performance.now()>focusUntil)focus='normal';
    const lift={close:.2,normal:.35,wide:.6,sky:2.2}[focus]*dragon.P.scale/3.55;
    dragon.center(goal);goal.y+=lift+(camera.aspect<.8?-.25:0);
    // Follow the dragon: move target and camera together so the user's orbit angle is kept.
    const k=1-Math.exp(-dt*2.6);
    tmp.copy(goal).sub(controls.target).multiplyScalar(k);
    controls.target.add(tmp);camera.position.add(tmp);
    // Ease the distance back to a comfortable framing (respecting a recent pinch for a while).
    const user=performance.now()<userUntil;
    const want=autoDist()*(user&&userDist?userDist:1);
    off.copy(camera.position).sub(controls.target);
    const len=off.length();if(!user||focus!=='normal'){off.setLength(len+(want-len)*(1-Math.exp(-dt*1.8)));camera.position.copy(controls.target).add(off)}
    if(!user&&!userDist)userDist=null;
  }
  return {
    update,hits,
    focus(kind,seconds=4){focus=kind;focusUntil=performance.now()+seconds*1000;userDist=null},
    reset(){userDist=null;userUntil=0}
  };
}
