'use strict';

function createDragonGrab(canvas,scale,canGrab,onChange) {
  const canvasWidth=canvas.width,canvasHeight=canvas.height;
  const joints=rigData.joints;
  const motion=joints.map(({name})=>{
    if(name==='Torso')return {rest:-.26,drag:.25};
    if(name.startsWith('Neck'))return {rest:.31,drag:-.24};
    if(name==='Upper neck'||name.startsWith('Head'))return {rest:.09,drag:-.15};
    if(name.startsWith('Tail')||name==='Magnolia')return {rest:-.065,drag:.15};
    if(name.startsWith('Wing'))return {rest:name.endsWith('.0')?-1.15:.04,drag:.24};
    const part=Number(name.at(-1));
    const rear=name.startsWith('Hind');
    return {rest:(rear?-.47:.49)*[1,-.39,-.27][part],drag:(rear?.38:.49)*[1,.44,.31][part]};
  });
  const springs=motion.map(()=>({value:0,velocity:0}));
  const corrections=joints.map(()=>new Float32Array(4));
  const lift={value:0,velocity:0};
  const position={x:0,y:0};
  let grip=null,pointer=null,returning=null,lateral=0,vertical=0,lastTime=null;
  const limit=(value,range)=>Math.max(-range,Math.min(range,value));

  function local(event){
    const box=canvas.getBoundingClientRect();
    return {x:(event.clientX-box.left)*canvasWidth/box.width,
            y:(event.clientY-box.top)*canvasHeight/box.height};
  }
  function inTorso({x,y}){
    return ((x-473)/134)**2+((y-430)/59)**2<1;
  }
  canvas.addEventListener('pointerdown',event=>{
    if(!event.isPrimary||event.button!==0||!canGrab()||grip||returning)return;
    const at=local(event);
    if(!inTorso(at))return;
    grip={...at,poseTime:onChange('held')};
    pointer={...at,id:event.pointerId};
    canvas.setPointerCapture(event.pointerId);
    canvas.dataset.grabbing='';
    event.preventDefault();
  });
  canvas.addEventListener('pointermove',event=>{
    const at=local(event);
    canvas.toggleAttribute('data-can-grab',Boolean(!grip&&!returning&&canGrab()&&inTorso(at)));
    if(!pointer||event.pointerId!==pointer.id)return;
    pointer={...at,id:event.pointerId};
  });
  function release(event){
    if(!pointer||event.pointerId!==pointer.id)return;
    pointer=null;
    returning={start:performance.now(),x:position.x,y:position.y};
    delete canvas.dataset.grabbing;
    onChange('returning');
  }
  for(const event of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(event,release);

  function step(spring,target,dt,stiffness){
    spring.velocity+=(stiffness*(target-spring.value)-12*spring.velocity)*dt;
    spring.value+=spring.velocity*dt;
  }
  function update(now){
    const dt=Math.min(.025,Math.max(0,(now-(lastTime??now))/1000));
    lastTime=now;
    if(!grip)return null;
    let held=0;
    const oldX=position.x,oldY=position.y;
    if(pointer){
      position.x=Math.max(150-grip.x,Math.min(canvasWidth-150-grip.x,pointer.x-grip.x));
      position.y=Math.max(-grip.y+110,Math.min(543-grip.y,pointer.y-grip.y));
      held=smooth(3,48,Math.hypot(position.x,position.y));
    }else{
      const elapsed=(now-returning.start)/1000;
      const settle=1-smooth(0,.64,elapsed);
      position.x=returning.x*settle;
      position.y=returning.y*settle;
      held=.28*settle;
      if(elapsed>.81){
        grip=returning=null;
        for(const spring of [lift,...springs])spring.value=spring.velocity=0;
        lateral=vertical=0;
        onChange('idle');
        return null;
      }
    }
    const follow=1-Math.exp(-dt*12);
    const rate=Math.max(.008,dt);
    lateral+=(limit((position.x-oldX)/(rate*420),1)-lateral)*follow;
    vertical+=(limit((position.y-oldY)/(rate*420),1)-vertical)*follow;
    step(lift,held,dt,100);
    for(const [i,spring] of springs.entries()){
      const {rest,drag}=motion[i];
      const sway=(lateral+Math.min(.7,Math.abs(vertical))*.46*Math.sin(now*.010-i*.73))*lift.value;
      const response=joints[i].name.startsWith('Tail')?58-i*1.4:110;
      step(spring,lift.value*rest-sway*drag,dt,response);
    }
    return {time:grip.poseTime,deform};
  }

  // Each joint inherits its parent's correction before rotating about its own
  // evaluated pivot. Skin weights and the original contact pose stay intact.
  function deform(matrices,camera){
    for(let i=0;i<joints.length;i++){
      const {parent,anchor:[x,y,z]}=joints[i];
      const off=i*16;
      const inherited=parent>=0?corrections[parent]:[1,0,position.x/scale,-position.y/scale];
      const [pc,ps,px,py]=inherited;
      let pivotX=x*matrices[off]+y*matrices[off+4]+z*matrices[off+8]+matrices[off+12];
      let pivotY=x*matrices[off+1]+y*matrices[off+5]+z*matrices[off+9]+matrices[off+13];
      if(parent<0){
        pivotX=camera[0]+(grip.x-canvasWidth/2)/scale;
        pivotY=camera[1]-(grip.y-canvasHeight/2)/scale;
      }
      const c=Math.cos(springs[i].value),s=Math.sin(springs[i].value);
      const cc=c*pc-s*ps,ss=s*pc+c*ps;
      const worldX=pc*pivotX-ps*pivotY+px, worldY=ps*pivotX+pc*pivotY+py;
      const tx=worldX-cc*pivotX+ss*pivotY,ty=worldY-ss*pivotX-cc*pivotY;
      corrections[i].set([cc,ss,tx,ty]);
      for(let col=0;col<16;col+=4){
        const index=off+col,mx=matrices[index],my=matrices[index+1];
        matrices[index]=cc*mx-ss*my+(col===12?tx:0);
        matrices[index+1]=ss*mx+cc*my+(col===12?ty:0);
      }
    }
  }
  return {update};
}
