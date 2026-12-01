import {Vector2,Box3,Vector3} from 'three';
// A height field derived from the final transformed island, eroded for the width
// of the drake. Every path segment and diagonal must pass the same clearance test.
export function islandNavigation(surface,objects){
 const step=.22,half=23,width=2*half+1,minFloor=-.41,body=1.11;
 const blockers=objects.map(({object,radius})=>{
   const box=new Box3().setFromObject(object),center=box.getCenter(new Vector3()),size=box.getSize(new Vector3());
   return {x:radius?object.position.x:center.x,z:radius?object.position.z:center.z,r:radius||.49*Math.max(size.x,size.z),top:box.max.y};
 });
 const cells=new Map(),key=(x,z)=>Math.round(x/step)+half+(Math.round(z/step)+half)*width;
 for(let j=-half;j<=half;j++)for(let i=-half;i<=half;i++){
   const p=new Vector2(i*step,j*step);cells.set(key(p.x,p.y),{p,h:surface(p.x,p.y),id:key(p.x,p.y)});
 }
 // things built later (decor from the island shop) block the way too; set with setDynamic()
 let dynamic=[];
 function valid(x,z){
   if(Math.abs(x)>4.6||Math.abs(z)>4.2)return false;
   for(const b of blockers)if(Math.hypot(x-b.x,z-b.z)<b.r+body)return false;
   for(const b of dynamic)if(Math.hypot(x-b.x,z-b.z)<b.r+body*.6)return false;
   const h=cells.get(key(x,z))?.h??-8;if(h<minFloor)return false;
   for(let i=0;i<12;i++){
     const a=i*Math.PI/6,y=cells.get(key(x+body*Math.cos(a),z+body*Math.sin(a)))?.h??-8;
     if(y<minFloor||Math.abs(y-h)>.27)return false;
   }return true;
 }
 let open=Array.from(cells.values()).filter(c=>valid(c.p.x,c.p.y));
 if(!open.length)throw Error('Нет безопасной площадки для Кочкаря');
 function setDynamic(list){
   dynamic=list.filter(b=>Math.abs(b.x)<6&&Math.abs(b.z)<6);
   const next=Array.from(cells.values()).filter(c=>valid(c.p.x,c.p.y));
   if(next.length>20)open=next;else{dynamic=[];open=Array.from(cells.values()).filter(c=>valid(c.p.x,c.p.y))}
 }
 function clear(a,b){const dist=a.distanceTo(b),n=Math.max(1,Math.ceil(dist/.10));
   for(let i=0;i<=n;i++){const t=i/n;if(!valid(a.x+(b.x-a.x)*t,a.y+(b.y-a.y)*t))return false}return true;
 }
 function nearest(p){let best=open[0],d=Infinity;for(const c of open){const v=c.p.distanceToSquared(p);if(v<d){d=v;best=c}}return best}
 function path(from,to){
   const start=nearest(from),end=nearest(to);
   if(clear(from,end.p))return [from.clone(),end.p.clone()];
   const parent=new Map([[start.id,null]]),queue=[start];
   for(let i=0;i<queue.length&&!parent.has(end.id);i++){const cell=queue[i];
     for(const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1],[1,1],[-1,1],[1,-1],[-1,-1]]){
       const n=cells.get(cell.id+dx+dz*width);if(!n||parent.has(n.id)||!clear(cell.p,n.p))continue;
       parent.set(n.id,cell);queue.push(n);
     }
   }
   if(!parent.has(end.id))return [from.clone(),from.clone()];
   let route=[];for(let c=end;c;c=parent.get(c.id))route.push(c.p);
   route.reverse();route.unshift(from);const simple=[from.clone()];
   for(let i=0;i<route.length-1;){let j=route.length-1;while(j>i+1&&!clear(route[i],route[j]))j--;simple.push(route[j].clone());i=j;}
   return simple;
 }
 function berry(stand,heading,reach=1.24){
   const p=stand.clone(),dir=new Vector2();
   const allObs=blockers.concat(dynamic);
   for(let i=0;i<16;i++){
     const a=heading+(i%2?-1:1)*Math.ceil(i/2)*Math.PI/8;dir.set(Math.sin(a),Math.cos(a));
     p.copy(stand).addScaledVector(dir,reach);
     if(surface(p.x,p.y)>minFloor&&!allObs.some(b=>Math.hypot(p.x-b.x,p.y-b.z)<b.r+.28))return p.clone();
   }return stand.clone();
 }
 function pushOut(p){
   if(valid(p.x,p.y))return p;
   return nearest(p).p.clone();
 }
 function guardCamera(camera,target){
   const {x,z}=camera.position;
   const ground=cells.get(key(x,z))?.h;
   if(ground!==undefined&&ground>minFloor)camera.position.y=Math.max(camera.position.y,ground+.32);
   for(const b of blockers.concat(dynamic)){
     if(camera.position.y>b.top+.16)continue;
     const d=Math.hypot(x-b.x,z-b.z),r=b.r+.24;
     if(d<r&&d>.001){camera.position.x=b.x+(x-b.x)*r/d;camera.position.z=b.z+(z-b.z)*r/d;}
   }
   camera.lookAt(target);
 }
 return {setDynamic,valid,clear,path,pushOut,height:(x,z)=>cells.get(key(x,z))?.h??-8,nearest:p=>nearest(p).p.clone(),berry,guardCamera};
}
