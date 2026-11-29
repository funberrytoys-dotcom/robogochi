import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

function gliderShape(){
 const parts=[];
 function limb(a,b,ra,rb){
   const A=new T.Vector3(...a),B=new T.Vector3(...b),axis=B.clone().sub(A);
   const geo=new T.CylinderGeometry(rb,ra,axis.length(),6).toNonIndexed();geo.rotateX(0);
   geo.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),axis.normalize()));
   geo.translate(...A.add(B).multiplyScalar(.5).toArray());parts.push(geo);
 }
 limb([0,.05,-.34],[0,.13,.22],.09,.13);limb([0,.13,.22],[0,.21,.39],.12,.066);
 limb([0,.21,.39],[0,.24,.55],.072,.035);
 limb([0,.05,-.34],[.045,.045,-.68],.085,.044);limb([.045,.045,-.68],[.12,.12,-1.03],.046,.007);
 for(const s of [-1,1]){
   limb([s*.045,.24,.38],[s*.072,.32,.30],.03,.002);
   limb([s*.075,.05,-.20],[s*.11,-.06,-.30],.038,.025);limb([s*.11,-.06,-.30],[s*.12,-.03,-.44],.028,.004);
   const root=[s*.065,.14,.11],elbow=[s*.38,.29,.22],wrist=[s*.66,.39,.37],
     tip=[s*1.10,.19,.06],notch=[s*.74,.20,-.07],spur=[s*.70,.15,-.23],inner=[s*.42,.15,-.16],rear=[s*.30,.07,-.36],rib=[s*.16,.11,-.18];
   const triangles=[root,elbow,rib,elbow,wrist,rib,wrist,tip,notch,wrist,notch,spur,wrist,spur,rib,spur,inner,rib,inner,rear,rib,root,rib,[0,.07,-.30]];
   const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(triangles.flat(),3));g.computeVertexNormals();
   g.setAttribute('uv',new T.Float32BufferAttribute(new Array(triangles.length*2).fill(0),2));parts.push(g);
 }
 return mergeGeometries(parts);
}
function residents(scene){
 const t={value:0},geometry=gliderShape(),count=9;
 geometry.setAttribute('phaseOffset',new T.InstancedBufferAttribute(Float32Array.from({length:count},(_,i)=>i*2.63),1));
 const mat=new T.MeshStandardMaterial({color:0x4f5168,emissive:0x252133,emissiveIntensity:.4,roughness:1,side:T.DoubleSide});
 mat.onBeforeCompile=s=>{s.uniforms.airTime=t;s.vertexShader='attribute float phaseOffset;uniform float airTime;\n'+s.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
   float span=abs(position.x),time=airTime+phaseOffset;
   float strokes=smoothstep(-.3,.6,sin(time*.74));
   float angle=.12+strokes*(.32+.54*sin(time*4.8-span*1.25));
   float reach=max(0.,span-.105);
   transformed.y+=reach*sin(angle);transformed.x-=sign(position.x)*reach*(1.-cos(angle));
   transformed.x+=smoothstep(.36,.98,-position.z)*.11*sin(time*2.+position.z*4.);
 `);};
 const flock=new T.InstancedMesh(geometry,mat,count);flock.frustumCulled=false;scene.add(flock);
 const dummy=new T.Object3D(),point=new T.Vector3(),ahead=new T.Vector3(),delta=new T.Vector3();
 function track(i,time,out){
   const a=time*(.075+i%3*.021)+i*2.399,base=i<5?9+i%3*2:20,size=3+i%4;
   const lateral=Math.sin(a)*size+(i%3-1)*4.3,depth=base+1.7*Math.cos(a);
   out.set(.77*lateral-.63*depth,2.1+i%4*.69+.77*Math.sin(a*1.35+i)+.17*Math.sin(time*.81+i),-.63*lateral-.77*depth);
   if(i>=6)out.applyAxisAngle(new T.Vector3(0,1,0),i*1.8);
 }
 return time=>{t.value=time;
  for(let i=0;i<count;i++){track(i,time,point);track(i,time+.16,ahead);delta.copy(ahead).sub(point);
    dummy.position.copy(point);dummy.rotation.order='YXZ';dummy.rotation.set(-Math.atan2(delta.y,Math.hypot(delta.x,delta.z)),Math.atan2(delta.x,delta.z),.24*Math.sin(time*.32+i),'YXZ');
    dummy.scale.setScalar(i===0?.88:.42+(i%3)*.14);dummy.updateMatrix();flock.setMatrixAt(i,dummy.matrix);
  }flock.instanceMatrix.needsUpdate=true;
 };
}
export function skyLife(scene,islets){
 const birds=residents(scene),time={value:0},ray=new T.Raycaster(),down=new T.Vector3(0,-1,0);
 const waterMat=new T.ShaderMaterial({uniforms:{waterTime:time},transparent:true,side:T.DoubleSide,depthWrite:false,
 vertexShader:'uniform float waterTime;varying vec2 st;void main(){st=uv;vec3 p=position;p.x+=.08*(1.-uv.y)*sin(waterTime*1.8+uv.y*8.);gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}',
 fragmentShader:`varying vec2 st;uniform float waterTime;void main(){
 float u=st.x,v=st.y;float ripple=.32*sin(u*38.+v*6.+waterTime*1.8)+.18*sin(u*71.-v*8.);
 float strand=pow(.5+.5*sin(u*49.+ripple*3.),2.);
 float rush=.5+.5*sin(v*51.+waterTime*6.4+ripple*5.);
 float edge=smoothstep(0.,.17,u)*smoothstep(0.,.19,1.-u);
 float alpha=edge*(.39+.43*strand+.18*rush)*smoothstep(.00,.29,v);
 vec3 water=mix(vec3(.17,.48,.60),vec3(.87,.95,1.),.20+.54*strand+.24*rush);
 gl_FragColor=vec4(water,alpha);
 #include <colorspace_fragment>
 }`});
 const conifers=[],mistCoords=[];
 for(const [i,island] of islets.entries()){
  island.updateMatrixWorld(true);const {x,y,z}=island.position;
  const top=(px,pz)=>{ray.set(new T.Vector3(px,y+4,pz),down);return ray.intersectObject(island,true)[0]?.point.y??y-14};
  const forestSize=.25+i%3*.11;
  for(let j=0;j<13;j++){const a=j*2.4+i,rad=.19+.105*j,px=x+Math.cos(a)*rad,pz=z+Math.sin(a)*rad,h=top(px,pz);
    if(h>y-.65)conifers.push([px,h,pz,forestSize*(.63+.42*Math.sin(j*1.6)**2)]);
  }
  if(i%3===2||i>8)continue;
  const dir=new T.Vector2(.36+.54*Math.sin(i*1.8),.78).normalize(),across=new T.Vector2(dir.y,-dir.x);
  let lip=null;
  for(let v=.05;v<4.9;v+=.045){const px=x+dir.x*v,pz=z+dir.y*v,h=top(px,pz);
    if(h>y-.45)lip={x:px,z:pz,y:h};
  }
  if(!lip)continue;
  const fall=2.8+(i%4)*1.05,width=.15+(i%3)*.055,rows=24,pts=[],uv=[],indices=[];
  for(let j=0;j<=rows;j++){
    const u=j/rows,advance=.08+.37*(1-Math.exp(-u*9))+.34*u*u;
    const py=lip.y+.035-fall*u*u;
    for(let k=0;k<2;k++){const spread=(k-.5)*width*(.80+.60*u);
      pts.push(lip.x+dir.x*advance+across.x*spread,py,lip.z+dir.y*advance+across.y*spread);uv.push(k,1-u);
    }if(j<rows){const a=j*2;indices.push(a,a+2,a+1,a+1,a+2,a+3);}
  }
  const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(pts,3));geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));geo.setIndex(indices);
  scene.add(new T.Mesh(geo,waterMat));
  for(let k=0;k<13;k++)mistCoords.push(lip.x+dir.x*.72+(Math.sin(k*6+i))*.18,lip.y-fall*(.65+.34*(k/13)),lip.z+dir.y*.72+Math.cos(k*3)*.17);
 }
 const pine=new T.InstancedMesh(new T.ConeGeometry(.29,1,6),new T.MeshStandardMaterial({color:0x486256,roughness:1}),conifers.length*2),dummy=new T.Object3D();
 conifers.forEach(([x,y,z,h],i)=>{for(let j=0;j<2;j++){dummy.position.set(x,y+(j?.68:.41)*h,z);dummy.scale.set((j?.64:.94)*h,(j?.68:.80)*h,(j?.64:.94)*h);dummy.rotation.y=i;dummy.updateMatrix();pine.setMatrixAt(i*2+j,dummy.matrix)}});
 scene.add(pine);
 const specks=new T.BufferGeometry();specks.setAttribute('position',new T.Float32BufferAttribute(mistCoords,3));const spray=new T.Points(specks,new T.PointsMaterial({color:0xaccdd8,size:.065,transparent:true,opacity:.5,depthWrite:false}));scene.add(spray);
 return t=>{time.value=t;birds(t);spray.position.y=.09*Math.sin(t*1.45);};
}
