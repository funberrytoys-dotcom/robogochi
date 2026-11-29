import * as T from 'three';

// Baby Kochkar's egg in a little twig nest next to the Heart Tree.
// Painted in code (plum shell, peach spots, mossy band with tiny flowers, a sprout on top).
// Each tap wobbles it and grows glowing cracks; on the last tap the top of the shell
// breaks off along a zigzag line and the baby hatches.
const H=.62,R=.235;
const smooth=x=>{x=Math.max(0,Math.min(1,x));return x*x*(3-2*x)};

function shellTexture(){
  const c=document.createElement('canvas');c.width=512;c.height=256;const x=c.getContext('2d');
  const g=x.createLinearGradient(0,256,0,0);   // v=0 is the bottom of the egg
  g.addColorStop(0,'#b86a52');g.addColorStop(.45,'#a35a5c');g.addColorStop(1,'#7f4458');
  x.fillStyle=g;x.fillRect(0,0,512,256);
  let seed=7;const rnd=()=>((seed=(seed*16807)%2147483647)/2147483647);
  const blob=(cx,cy,r,col)=>{for(const dx of [-512,0,512]){x.fillStyle=col;x.beginPath();x.ellipse(cx+dx,cy,r*1.25,r,rnd()*3,0,7);x.fill()}};
  for(let i=0;i<26;i++)blob(rnd()*512,rnd()*200,7+rnd()*16,'rgba(242,176,137,.75)');       // peach spots
  for(let i=0;i<22;i++)blob(rnd()*512,rnd()*230,5+rnd()*12,'rgba(96,44,64,.45)');          // plum freckles
  for(let i=0;i<70;i++)blob(rnd()*512,190+rnd()*36,6+rnd()*10,rnd()<.5?'#7d9a3c':'#9bb04a');   // moss band
  for(let i=0;i<14;i++){const fx=rnd()*512,fy=196+rnd()*24;for(let p=0;p<5;p++){const a=p*1.257;blob(fx+Math.cos(a)*4,fy+Math.sin(a)*4,3,'#fff6e6')}blob(fx,fy,2.4,'#f2c14e')}
  const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;t.wrapS=T.RepeatWrapping;return t;
}

// Cracks: branching lines drawn into an emissive map, a few more with every tap.
function crackCanvas(){const c=document.createElement('canvas');c.width=512;c.height=256;return c}
function drawCracks(c,level){
  const x=c.getContext('2d');x.clearRect(0,0,512,256);
  let seed=31;const rnd=()=>((seed=(seed*16807)%2147483647)/2147483647);
  const starts=[[90,120],[300,140],[420,100],[200,90],[30,150],[360,60]];
  x.strokeStyle='#fff';x.lineCap='round';x.lineJoin='round';
  for(let s=0;s<Math.min(starts.length,level*2);s++){
    let [px,py]=starts[s];x.lineWidth=3.2;x.beginPath();x.moveTo(px,py);
    for(let k=0;k<9;k++){px+=(rnd()-.5)*46;py+=(rnd()-.35)*-26;x.lineTo(px,py);
      if(rnd()<.35){x.stroke();x.lineWidth=1.8;x.beginPath();x.moveTo(px,py);x.lineTo(px+(rnd()-.5)*40,py-rnd()*24);x.stroke();x.lineWidth=3.2;x.beginPath();x.moveTo(px,py)}}
    x.stroke();
  }
}

export function createEgg({scene,surface,at}){
  const group=new T.Group();scene.add(group);
  // egg profile: wider below, narrower on top
  const pts=[];for(let i=0;i<=40;i++){const th=Math.PI*i/40;pts.push(new T.Vector2(Math.max(.001,R*Math.sin(th)*(1+.12*Math.cos(th))),H*(1-Math.cos(th))/2))}
  const geo=new T.LatheGeometry(pts,48);
  const crack=crackCanvas(),crackTex=new T.CanvasTexture(crack);crackTex.wrapS=T.RepeatWrapping;
  const glow={value:0},cut={value:H*.62};
  function shellMaterial(part){ // part 0 = whole egg, 1 = bottom cup, 2 = flying top
    const m=new T.MeshStandardMaterial({map:shellTexture(),roughness:.62,metalness:0,emissive:0xffb347,emissiveMap:crackTex,emissiveIntensity:0,side:T.DoubleSide});
    m.onBeforeCompile=s=>{
      s.uniforms.cutY=cut;s.uniforms.partMode={value:part};s.uniforms.glow=glow;
      m.userData.shader=s;
      s.vertexShader='varying vec3 vEgg;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvEgg=position;');
      s.fragmentShader='uniform float cutY;uniform float partMode;uniform float glow;varying vec3 vEgg;\n'+s.fragmentShader
        .replace('#include <clipping_planes_fragment>',`#include <clipping_planes_fragment>
          float ang=atan(vEgg.z,vEgg.x)/6.2831853;
          float zig=.035*(abs(fract(ang*9.)-.5)*4.-1.);
          float line=cutY+zig;
          if(partMode>.5&&partMode<1.5&&vEgg.y>line)discard;
          if(partMode>1.5&&vEgg.y<line)discard;`)
        .replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
          if(!gl_FrontFacing){diffuseColor.rgb=vec3(.98,.91,.80);totalEmissiveRadiance*=0.;}`)
        .replace('#include <opaque_fragment>',`#include <opaque_fragment>
          gl_FragColor.rgb+=vec3(1.,.72,.35)*glow*.25*(.6+.4*sin(vEgg.y*30.));`);
    };
    return m;
  }
  const egg=new T.Mesh(geo,shellMaterial(0));egg.castShadow=egg.receiveShadow=true;
  // the flying cap spins around its own middle, not around the bottom of the egg
  const topMesh=new T.Mesh(geo,shellMaterial(2));topMesh.castShadow=true;topMesh.position.y=-H*.8;
  const top=new T.Group();top.add(topMesh);top.visible=false;
  const shell=new T.Group();shell.add(egg);group.add(shell);group.add(top);

  // a sprout on top, like the one the baby has on his head
  const sprout=new T.Group();sprout.position.y=H-.01;shell.add(sprout);
  const leafMat=new T.MeshStandardMaterial({color:0x8fae3c,roughness:.7,side:T.DoubleSide});
  const stem=new T.Mesh(new T.CylinderGeometry(.006,.009,.07,6),leafMat);stem.position.y=.035;sprout.add(stem);
  for(const s of [-1,1]){const leaf=new T.Mesh(new T.SphereGeometry(.03,10,6),leafMat);leaf.scale.set(1.25,.25,.7);leaf.position.set(s*.028,.07,0);leaf.rotation.z=s*.45;sprout.add(leaf)}

  // twig nest with a moss lining
  const nest=new T.Group();group.add(nest);
  const twig=new T.MeshStandardMaterial({color:0x7a5638,roughness:1});
  const ringGeo=new T.TorusGeometry(.27,.07,8,28);const p=ringGeo.attributes.position;
  for(let i=0;i<p.count;i++){const v=new T.Vector3().fromBufferAttribute(p,i);v.multiplyScalar(1+.12*Math.sin(i*1.7)*Math.cos(i*.9));p.setXYZ(i,v.x,v.y,v.z)}
  ringGeo.computeVertexNormals();
  const ring=new T.Mesh(ringGeo,twig);ring.rotation.x=Math.PI/2;ring.position.y=.04;ring.scale.set(1,1,.6);ring.castShadow=ring.receiveShadow=true;nest.add(ring);
  const stickGeo=new T.CylinderGeometry(.008,.01,.28,5);
  for(let i=0;i<16;i++){const st=new T.Mesh(stickGeo,twig);const a=i/16*Math.PI*2;st.position.set(Math.cos(a)*.27,.06,Math.sin(a)*.27);st.rotation.set(Math.PI/2+(Math.random()-.5)*.5,0,a+(Math.random()-.5)*.6);nest.add(st)}
  const moss=new T.Mesh(new T.CircleGeometry(.24,20),new T.MeshStandardMaterial({color:0x6f8f3a,roughness:1}));moss.rotation.x=-Math.PI/2;moss.position.y=.03;nest.add(moss);

  let taps=0,wobble=0,hatchT=-1,clock=0,aura=0;   // aura: a soft heartbeat glow from inside (trailer intro)
  const topVel=new T.Vector3(),topSpin=new T.Vector3();
  function place(){group.position.set(at.x,surface(at.x,at.y)-.01,at.y)}
  place();

  return {
    group,
    get taps(){return taps},
    get hatched(){return hatchT>=0},
    aura(v){aura=v},
    top(out=new T.Vector3()){return out.set(group.position.x,group.position.y+H*.9,group.position.z)},
    hit(ray){return !this.hatched&&group.visible&&ray.intersectObject(egg,false).length>0},
    tap(){
      taps++;wobble=1;drawCracks(crack,taps);crackTex.needsUpdate=true;
      for(const m of [egg.material,topMesh.material])m.emissiveIntensity=.8+taps*.7;
      return taps;
    },
    hatch(){
      hatchT=0;top.visible=true;egg.material.userData.shader&&(egg.material.userData.shader.uniforms.partMode.value=1);
      sprout.parent.remove(sprout);topMesh.add(sprout);top.position.set(0,H*.8,0);
      topVel.set((Math.random()-.5)*.6,2.4,(Math.random()-.5)*.6);topSpin.set(2.2,(Math.random()-.5)*3,1.4);
    },
    reset(){
      taps=0;wobble=0;hatchT=-1;drawCracks(crack,0);crackTex.needsUpdate=true;glow.value=0;
      for(const m of [egg.material,topMesh.material])m.emissiveIntensity=0;
      if(egg.material.userData.shader)egg.material.userData.shader.uniforms.partMode.value=0;
      top.visible=false;top.position.set(0,H*.8,0);top.rotation.set(0,0,0);
      if(sprout.parent!==shell){sprout.parent.remove(sprout);shell.add(sprout)}
      shell.visible=true;shell.scale.setScalar(1);group.visible=true;place();
    },
    update(dt){
      clock+=dt;
      // idle: a sleepy rock and a warm inner glow that grows with every crack
      glow.value=(hatchT<0?taps*.4+.25*Math.max(0,Math.sin(clock*2.2))*taps:Math.max(0,1-hatchT*2))+aura*(.55+.45*Math.sin(clock*2.4));
      wobble*=Math.exp(-dt*3.2);
      const idle=hatchT<0?.04*Math.sin(clock*1.3)*Math.max(.3,taps*.5):0;
      shell.rotation.z=idle+.32*wobble*Math.sin(clock*22);shell.rotation.x=.18*wobble*Math.sin(clock*17+1);
      sprout.rotation.z=.25*Math.sin(clock*1.9)+.6*wobble*Math.sin(clock*14);
      if(hatchT>=0){
        hatchT+=dt;
        if(hatchT<2.2){topVel.y-=5.5*dt;top.position.addScaledVector(topVel,dt);top.rotation.x+=topSpin.x*dt;top.rotation.y+=topSpin.y*dt;top.rotation.z+=topSpin.z*dt;
          if(top.position.y<-.2){top.visible=false}}
        else top.visible=false;
        // the bottom cup stays a moment in the nest, then sinks into the moss
        if(hatchT>4)shell.scale.setScalar(Math.max(.001,1-smooth((hatchT-4)/1.2)));
        if(hatchT>5.3)shell.visible=false;
      }
    }
  };
}
