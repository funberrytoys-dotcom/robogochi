import * as T from 'three';

// Cheerful sprite particles: hearts, sparkles, Zzz, dust, fire and fireworks.
function tex(draw,size=128){
  const c=document.createElement('canvas');c.width=c.height=size;const x=c.getContext('2d');draw(x,size);
  const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;return t;
}
function heartPath(x,s,inset=0){
  const k=s/128;x.beginPath();x.moveTo(64*k,(108-inset)*k);
  x.bezierCurveTo((10+inset)*k,(70-inset*.3)*k,(14+inset)*k,(18+inset)*k,64*k,(40+inset*.6)*k);
  x.bezierCurveTo((114-inset)*k,(18+inset)*k,(118-inset)*k,(70-inset*.3)*k,64*k,(108-inset)*k);x.closePath();
}
const TEX={
  heart:()=>tex((x,s)=>{heartPath(x,s);x.fillStyle='#3d2a24';x.fill();heartPath(x,s,9);const g=x.createLinearGradient(0,20,0,110);g.addColorStop(0,'#ff8fab');g.addColorStop(1,'#f0466e');x.fillStyle=g;x.fill();
    x.fillStyle='#fff9';x.beginPath();x.ellipse(44,46,10,7,-.6,0,7);x.fill()}),
  star:()=>tex((x,s)=>{const g=x.createRadialGradient(64,64,2,64,64,60);g.addColorStop(0,'#fffbe0');g.addColorStop(.25,'#ffe27a');g.addColorStop(1,'#ffc93c00');x.fillStyle=g;x.fillRect(0,0,s,s);
    x.fillStyle='#fff8d0';x.beginPath();for(let i=0;i<8;i++){const a=i*Math.PI/4,r=i%2?12:58;x.lineTo(64+Math.cos(a)*r,64+Math.sin(a)*r)}x.fill()}),
  z:()=>tex((x,s)=>{x.font='900 92px Nunito,Arial';x.textAlign='center';x.textBaseline='middle';x.lineWidth=14;x.strokeStyle='#3d2a24';x.strokeText('z',64,64);x.fillStyle='#b9a4ff';x.fillText('z',64,64)}),
  dust:()=>tex((x,s)=>{for(const [cx,cy,r] of [[64,64,54],[46,58,36],[82,60,34],[60,46,32]]){const g=x.createRadialGradient(cx,cy,4,cx,cy,r);g.addColorStop(0,'rgba(206,182,150,.55)');g.addColorStop(1,'rgba(160,136,110,0)');x.fillStyle=g;x.beginPath();x.arc(cx,cy,r,0,7);x.fill()}}),
  fire:()=>tex((x,s)=>{const g=x.createRadialGradient(64,64,2,64,64,62);g.addColorStop(0,'#fff6c8');g.addColorStop(.3,'#ffc23e');g.addColorStop(.65,'#ff6a1acc');g.addColorStop(1,'#ff3a0000');x.fillStyle=g;x.fillRect(0,0,s,s)}),
  dot:()=>tex((x,s)=>{const g=x.createRadialGradient(64,64,2,64,64,62);g.addColorStop(0,'#fff');g.addColorStop(.35,'#fffc');g.addColorStop(1,'#fff0');x.fillStyle=g;x.fillRect(0,0,s,s)}),
  note:()=>tex((x,s)=>{x.font='900 88px Nunito,Arial';x.textAlign='center';x.textBaseline='middle';x.lineWidth=12;x.strokeStyle='#3d2a24';x.strokeText('♪',64,64);x.fillStyle='#7fd3ff';x.fillText('♪',64,64)})
};

export function createFx(scene){
  const textures={};const getTex=k=>textures[k]||(textures[k]=TEX[k]());
  const live=[];const pool=[];
  function spawn(kind,pos,{vel=new T.Vector3(),gravity=0,life=1.2,size=.3,grow=1,spin=0,color=null,additive=false,fadeIn=.1,drag=0,wobble=0}={}){
    let s=pool.pop();
    if(!s){s=new T.Sprite(new T.SpriteMaterial({transparent:true,depthWrite:false}));s.renderOrder=20}
    const m=s.material;m.map=getTex(kind);m.blending=additive?T.AdditiveBlending:T.NormalBlending;m.color.set(color??0xffffff);m.opacity=0;m.rotation=0;m.needsUpdate=true;
    s.position.copy(pos);s.scale.setScalar(size);scene.add(s);
    live.push({s,vel:vel.clone(),gravity,life,t:0,size,grow,spin,fadeIn,drag,wobble,phase:Math.random()*6});
    return s;
  }
  const rnd=(a=1)=>(Math.random()*2-1)*a;
  const api={
    hearts(pos,n=6){for(let i=0;i<n;i++)spawn('heart',pos.clone().add(new T.Vector3(rnd(.35),rnd(.15),rnd(.35))),{vel:new T.Vector3(rnd(.25),.9+Math.random()*.6,rnd(.25)),life:1.4+Math.random()*.5,size:.22+Math.random()*.14,grow:1.4,wobble:.6})},
    sparkles(pos,n=10,spread=.5,color){for(let i=0;i<n;i++)spawn('star',pos.clone().add(new T.Vector3(rnd(spread),rnd(spread*.6),rnd(spread))),{vel:new T.Vector3(rnd(.6),.4+Math.random()*1.2,rnd(.6)),gravity:-1.2,life:.9+Math.random()*.6,size:.16+Math.random()*.16,grow:.3,spin:rnd(4),additive:true,color})},
    zzz(pos){spawn('z',pos,{vel:new T.Vector3(.12,.42,0),life:2.6,size:.24,grow:2.2,wobble:.35,fadeIn:.25})},
    notes(pos,n=3){for(let i=0;i<n;i++)spawn('note',pos.clone().add(new T.Vector3(rnd(.3),0,rnd(.3))),{vel:new T.Vector3(rnd(.3),.8,rnd(.3)),life:1.5,size:.26,grow:1.3,wobble:.5})},
    dust(pos,n=6,power=1){for(let i=0;i<n;i++){const a=Math.random()*6.28;spawn('dust',pos.clone().add(new T.Vector3(Math.cos(a)*.3,.05,Math.sin(a)*.3)),{vel:new T.Vector3(Math.cos(a)*.6*power,.25+Math.random()*.4,Math.sin(a)*.6*power),life:1+Math.random()*.6,size:.45*power,grow:2.6,drag:1.5})}},
    flame(pos,dir,n=3){for(let i=0;i<n;i++)spawn('fire',pos.clone().addScaledVector(dir,Math.random()*.1),{vel:dir.clone().multiplyScalar(4.5+Math.random()*1.5).add(new T.Vector3(rnd(.5),rnd(.5)+.3,rnd(.5))),life:.45+Math.random()*.2,size:.28,grow:3.2,additive:true,drag:1.2})},
    firework(pos){
      const colors=[0xff6fa0,0xffd25e,0x7fe0ff,0xa6ff8f,0xc8a2ff];const c=colors[Math.floor(Math.random()*colors.length)],c2=colors[Math.floor(Math.random()*colors.length)];
      for(let i=0;i<46;i++){const v=new T.Vector3(rnd(),rnd(),rnd()).normalize().multiplyScalar(2.2+Math.random()*.6);spawn('star',pos,{vel:v,gravity:-1.4,life:1.3+Math.random()*.5,size:.3,grow:.4,additive:true,color:i%2?c:c2,drag:1.1})}
      spawn('dot',pos,{life:.35,size:2.2,grow:1.6,additive:true,color:0xfff2c0,fadeIn:.01});
    },
    trail(pos){spawn('fire',pos,{life:.35,size:.32,grow:.2,additive:true})},
    update(dt){
      for(let i=live.length-1;i>=0;i--){const p=live[i];p.t+=dt;const u=p.t/p.life;
        if(u>=1){scene.remove(p.s);pool.push(p.s);live.splice(i,1);continue}
        p.vel.y+=p.gravity*dt;if(p.drag)p.vel.multiplyScalar(Math.exp(-p.drag*dt));
        p.s.position.addScaledVector(p.vel,dt);if(p.wobble)p.s.position.x+=Math.sin(p.t*5+p.phase)*p.wobble*dt;
        p.s.scale.setScalar(p.size*(1+(p.grow-1)*u));p.s.material.rotation+=p.spin*dt;
        p.s.material.opacity=Math.min(1,p.t/p.fadeIn)*(1-Math.pow(u,2.2));
      }
    }
  };
  return api;
}

// A little bunch of forest berries on a leaf, placed on the ground for the dragon.
export function makeBerries(){
  const g=new T.Group();
  const mat=new T.MeshStandardMaterial({color:0xe0335a,roughness:.32,emissive:0x5a0a1c,emissiveIntensity:.45});
  const shine=new T.MeshBasicMaterial({color:0xffffff});
  for(let i=0;i<7;i++){const b=new T.Mesh(new T.SphereGeometry(.1,14,10),mat);b.position.set(Math.cos(i*2.4)*.15,.08+(i%2)*.09,Math.sin(i*2.4)*.15);b.castShadow=true;
    const s=new T.Mesh(new T.SphereGeometry(.022,6,4),shine);s.position.set(-.04,.05,.05);b.add(s);g.add(b)}
  const leaf=new T.Mesh(new T.SphereGeometry(.2,12,6),new T.MeshStandardMaterial({color:0x5bb049,roughness:.6}));leaf.scale.set(1.5,.12,1);leaf.position.y=.01;g.add(leaf);
  return g;
}
