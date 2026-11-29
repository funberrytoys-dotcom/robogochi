import * as T from 'three';

const D=Math.PI/180;
const sanitize=n=>n.replace(/\s/g,'_').replace(/[\[\]\.:\/]/g,'');

// Bone access in *model space*: every rotation is given in degrees about the dragon's own axes
// (+X = dragon's left, +Y = up, +Z = forward) relative to the rest pose, whatever local axes
// the auto-rigger gave each bone. Rotations accumulate per frame and are applied once.
//   +X: limb swings back, head/jaw tips down, tail tips up
//   +Y: head turns to the dragon's left
//   +Z: rolls the left side up
export class Rig{
  constructor(root,profile){
    this.root=root;
    const find=name=>name&&(root.getObjectByName(name)||root.getObjectByName(sanitize(name)));
    this.find=find;
    root.updateMatrixWorld(true);
    // Auto-riggers sometimes hang the shoulders on the neck: move them to the chest, keeping world pose.
    for(const [child,parent] of profile.reparent||[]){const c=find(child),p=find(parent);if(c&&p&&c.parent!==p)p.attach(c)}
    root.updateMatrixWorld(true);
    this.inv=root.matrixWorld.clone().invert();
    this.recs=new Map();
    this.euler=new T.Euler(0,0,0,'YXZ');this.q=new T.Quaternion();this.m=new T.Matrix4();
    this.tmpP=new T.Vector3();this.tmpS=new T.Vector3();
  }
  rec(name){
    if(!name)return null;
    if(this.recs.has(name))return this.recs.get(name);
    const node=this.find(name);
    if(!node){this.recs.set(name,null);return null}
    const pq=new T.Quaternion();
    if(node.parent){this.m.multiplyMatrices(this.inv,node.parent.matrixWorld);this.m.decompose(this.tmpP,pq,this.tmpS)}
    const r={node,restQ:node.quaternion.clone(),restP:node.position.clone(),pq,pqi:pq.clone().invert(),x:0,y:0,z:0,used:false};
    this.recs.set(name,r);return r;
  }
  add(name,x=0,y=0,z=0){
    const r=typeof name==='string'?this.rec(name):name;if(!r)return;
    r.x+=x;r.y+=y;r.z+=z;r.used=true;
  }
  clear(){for(const r of this.recs.values())if(r){r.x=r.y=r.z=0}}
  apply(){
    for(const r of this.recs.values()){
      if(!r||!r.used)continue;
      this.euler.set(r.x*D,r.y*D,r.z*D);this.q.setFromEuler(this.euler);
      r.node.quaternion.copy(r.pqi).multiply(this.q).multiply(r.pq).multiply(r.restQ);
    }
  }
  // World position of a named node (e.g. the mouth socket) for effects.
  worldPos(name,out=new T.Vector3()){const n=this.find(name);return n?n.getWorldPosition(out):out.set(0,0,0)}
}
