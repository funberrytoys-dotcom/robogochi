from projection import *
import math,collections
from scipy.spatial.transform import Rotation as R
from scipy.spatial import ConvexHull
buf=bytearray(blob)
def addview(data):
 while len(buf)%4:buf.append(0)
 entry={'buffer':0,'byteOffset':len(buf),'byteLength':len(data)};buf.extend(data);g['bufferViews'].append(entry);return len(g['bufferViews'])-1
def accessor(data,dt,typ):
 a=np.ascontiguousarray(data,dtype=dt);info={'bufferView':addview(a.tobytes()),'componentType':{'<f4':5126,'<u2':5123,'<u4':5125,'u1':5121}[dt],'count':len(a),'type':typ}
 if typ in ['VEC3','SCALAR']:info.update(min=a.reshape(len(a),-1).min(0).tolist(),max=a.reshape(len(a),-1).max(0).tolist())
 g['accessors'].append(info);return len(g['accessors'])-1
def imagefile(f,mime):
 g['images'].append({'bufferView':addview((D/f).read_bytes()),'mimeType':mime,'name':f});g['textures'].append({'source':len(g['images'])-1});return len(g['textures'])-1
g['materials'][0]['pbrMetallicRoughness'].update(baseColorTexture={'index':imagefile('Kochkar-BaseColor-2K.jpg','image/jpeg')},metallicRoughnessTexture={'index':imagefile('Kochkar-Roughness.png','image/png')},roughnessFactor=1)
def mat(name,col,em=None):
 m={'name':name,'doubleSided':True,'pbrMetallicRoughness':{'baseColorFactor':[*col,1],'metallicFactor':0,'roughnessFactor':.75}}
 if em:m['emissiveFactor']=em
 g['materials'].append(m);return len(g['materials'])-1
flesh=mat('Oral cavity',(.095,.013,.024));tongue=mat('Tongue',(.40,.072,.083));ivory=mat('Ivory',(.81,.61,.32))
skin=g['skins'][0];joint=skin['joints'];bind=np.linalg.inv(attr(skin['inverseBindMatrices']).reshape(-1,4,4).transpose(0,2,1)).astype(float)
world={i:m for i,m in zip(joint,bind)}
def newnode(data,parent=None):
 i=len(g['nodes']);g['nodes'].append(data)
 if parent is not None:g['nodes'][parent].setdefault('children',[]).append(i)
 return i
def attach(name,base,parent):
 M=np.eye(4);M[:3,3]=base;local=np.linalg.inv(world[parent])@M;rot=R.from_matrix(local[:3,:3]).as_quat().tolist()
 i=newnode({'name':name,'translation':local[:3,3].tolist(),'rotation':rot},parent);world[i]=M;return i
pivot=np.array([0,.282,.348]);jaw=attach('Jaw_Kochkar',pivot,5);socket=attach('Muzzle_FireSocket',[0,.266,.494],5)
jawJ=len(joint);joint.append(jaw);inv=np.stack([np.linalg.inv(world[i]).T for i in joint]);skin['inverseBindMatrices']=accessor(inv,'<f4','MAT4')
# Split the actual painted lower snout. Duplicate lip edges so a jaw rotation opens a real gap.
data=np.column_stack((v,n,uv,J,W));vert=list(data);outside=[];inside=[];edges=[];dups={};splits={}
cut=np.maximum.reduce([v[:,1]-(.29-.20*(v[:,2]-.35)), .343-v[:,2],abs(v[:,0])-.078,.175-v[:,1]])
def moved(i):
 if i not in dups:
  point=vert[i].copy();point[8:12]=[jawJ,0,0,0];point[12:16]=[1,0,0,0];dups[i]=len(vert);vert.append(point)
 return dups[i]
def split(i,j):
 key=tuple(sorted((int(i),int(j))))
 if key not in splits:
  t=cut[i]/(cut[i]-cut[j]);a=data[i]*(1-t)+data[j]*t;a[3:6]=unit(a[3:6]);w=collections.defaultdict(float)
  for k,ww in zip(J[i],W[i]*(1-t)):w[k]+=ww
  for k,ww in zip(J[j],W[j]*t):w[k]+=ww
  items=sorted(w.items(),key=lambda it:-it[1])[:4];a[8:12]=0;a[12:16]=0
  for q,(idx,ww) in enumerate(items):a[8+q]=idx;a[12+q]=ww/max(.000001,sum(x[1] for x in items))
  splits[key]=len(vert);vert.append(a)
 return splits[key]
for tt in tri:
 if np.all(cut[tt]>=0):outside.append(tt);continue
 if np.all(cut[tt]<0):inside.append([moved(i) for i in tt]);continue
 up=[];down=[];hits=[]
 for j,i in enumerate(tt):
  k=tt[(j+1)%3];(down if cut[i]<0 else up).append(i)
  if (cut[i]<0)!=(cut[k]<0):
   e=split(i,k);up.append(e);down.append(e);hits.append(e)
 for target,poly,lower in [(outside,up,False),(inside,down,True)]:
  if lower:poly=[moved(ii) for ii in poly]
  for a in range(1,len(poly)-1):target.append([poly[0],poly[a],poly[a+1]])
 if len(hits)==2:edges.append(hits)
# The incision caps travel on their respective sides. Weld cut positions for identifying separate boundary loops.
adj=collections.defaultdict(set);represent={}
for a,b in edges:
 ka=tuple(np.round(vert[a][:3],5));kb=tuple(np.round(vert[b][:3],5));adj[ka].add(kb);adj[kb].add(ka);represent[ka]=a;represent[kb]=b
caps=[];remaining=set(adj)
while remaining:
 start=remaining.pop();seen={start};queue=[start]
 while queue:
  for B in adj[queue.pop()]:
   if B not in seen:seen.add(B);remaining.discard(B);queue.append(B)
 if len(seen)<3:continue
 center=np.mean([vert[represent[a]] for a in seen],axis=0);center[8:12]=[joint.index(5),0,0,0];center[12:16]=[1,0,0,0];center[3:6]=[0,-1,0];ci=len(vert);vert.append(center)
 for A in seen:
  for B in adj[A]:
   if A>=B:continue
   a,b=represent[A],represent[B];caps.extend([[ci,a,b],[moved(ci),moved(b),moved(a)]])
rows=np.asarray(vert);attrs={key:accessor(rows[:,sl],dt,ty) for key,sl,dt,ty in [('POSITION',slice(0,3),'<f4','VEC3'),('NORMAL',slice(3,6),'<f4','VEC3'),('TEXCOORD_0',slice(6,8),'<f4','VEC2'),('JOINTS_0',slice(8,12),'u1','VEC4'),('WEIGHTS_0',slice(12,16),'<f4','VEC4')]}
def faces(tr):return accessor(np.asarray(tr).ravel(),'<u4','SCALAR')
g['meshes'][0]['primitives']=[{'attributes':attrs,'indices':faces(outside+inside),'material':0},{'attributes':attrs,'indices':faces(caps),'material':flesh}]
def solid(name,pts,mi,parent,origin):
 points=np.array(pts,dtype=float);h=ConvexHull(points);pp=[];norm=[]
 for face,plane in zip(h.simplices,h.equations):
  pts=points[face]
  if np.dot(np.cross(pts[1]-pts[0],pts[2]-pts[0]),plane[:3])<0:pts=pts[::-1]
  pp.extend(pts);norm.extend([plane[:3]]*3)
 g['meshes'].append({'name':name,'primitives':[{'attributes':{'POSITION':accessor(pp,'<f4','VEC3'),'NORMAL':accessor(norm,'<f4','VEC3')},'material':mi}]})
 return newnode({'name':name,'mesh':len(g['meshes'])-1,'translation':list(origin)},parent)
def ell(dx,dy,dz):
 return [[dx*np.cos(a)*np.sin(b),dy*np.cos(b),dz*np.sin(a)*np.sin(b)] for a in np.arange(12)*np.pi/6 for b in np.arange(7)*np.pi/6]
solid('Tongue',ell(.026,.006,.043),tongue,jaw,[0,-.006,.077])
palate=attach('Palate',[0,.278,.414],5)
solid('Palate lining',ell(.031,.006,.058),flesh,palate,[0,0,0])
for sg in [-1,1]:
 for j in range(3):
  rr=.0045-j*.0006;pts=[[rr*np.cos(t),0,rr*np.sin(t)] for t in np.arange(7)*2*np.pi/7]+[[0,-.016+j*.002,.002]]
  solid('Fang',pts,ivory,palate,[sg*(.037-.005*j),.001-j*.002,j*.014-.004])
parent=64
flare=mat('Fire amber',(1,.24,.012),[1,.26,.012]);hot=mat('Fire core',(1,.78,.12),[1,.85,.18]);ember=mat('Fire sparks',(1,.36,.015),[1,.42,.018])
fire=newnode({'name':'Fireball_FX','scale':[0,0,0]},parent)
def flame(radius,length,phase):
 return [[0,0,-length*.80],[0,0,length*.28]]+[[radius*np.cos(t),radius*.85*np.sin(t),length*(.08+.035*np.cos(t*3+phase))] for t in np.arange(11)*2*np.pi/11]
solid('Flame envelope',flame(.039,.24,0),flare,fire,[0,0,0]);solid('Flame core',flame(.034,.29,1),hot,fire,[.013,.011,0])
for i in range(7):
 t=i*2.4;solid('Spark',ell(.003+i*.0008,.004,.014+i*.003),ember,fire,[.048*np.cos(t),.042*np.sin(t),-.055-.022*i])
g['animations']=[]
def sat(x):return np.clip(x,0,1)
def ease(x):x=sat(x);return x*x*(3-2*x)
def window(t,a,b,c,d):return ease((t-a)/(b-a))*(1-ease((t-c)/(d-c)))
def animate(clip,duration):
 times=np.linspace(0,duration,round(duration*30)+1);K=len(times);tracks=collections.defaultdict(list);anim={'name':clip,'samplers':[],'channels':[]}
 for t in times:
  u=t/duration;theta=2*np.pi*u
  fly=float(clip=='Flight');steps=float(clip=='Walk');rise=drop=jawOpen=recoil=0.;body=0.;head=0.;flapPhase=theta
  if clip=='Idle':body=.004*np.sin(theta);head=2*np.sin(theta)
  if clip=='Walk':body=.009*(1-np.cos(2*theta));head=2*np.sin(theta)
  if clip=='Takeoff':
   lift=ease((u-.25)/.75);fly=ease(u/.72);flapPhase=2*np.pi*(u-.35);body=.27*lift-.036*window(u,0,.21,.25,.42);head=-10*np.sin(np.pi*u)
  if clip=='Flight':body=.27+.022*np.sin(theta);head=-4*np.sin(theta)
  if clip=='Land':fly=1-ease(u/.85);flapPhase=theta;body=.27*(1-ease(u/.76))-.023*window(u,.63,.78,.8,1);head=7*np.sin(np.pi*u)
  if clip in ('Roar','Fire'):
   env=window(u,.06,.32,.67,.94);jawOpen=env*(31+4*np.sin(3*theta) if clip=='Roar' else 39);head=-13*env;recoil=window(u,.36,.43,.44,.64) if clip=='Fire' else 0;head-=9*recoil;body=.012*env
  angles={}
  def turn(i,x=0,y=0,z=0):angles[i]=(x,y,z)
  turn(51,head*.12,0,1.1*steps*np.sin(theta));turn(15,head*.38,1.8*np.sin(theta)*(1-fly));turn(14,head*.35);turn(5,head*.23)
  turn(jaw,jawOpen)
  for i,delay in zip((4,3,2,1,0),np.arange(5)*.38):
   turn(i,-(2+2*fly)*np.sin(theta-delay),(.8+2.8*steps+3*fly)*np.sin(theta-delay))
  for sg,i,j,k in [(1,32,31,28),(-1,24,23,20)]:
   base=fly*(34+29*np.sin(flapPhase));show=3*np.sin(theta)*float(clip=='Idle')+7*(jawOpen/35)
   turn(i,fly*-5,sg*fly*-7,-sg*(base+show));turn(j,fly*2,sg*fly*9,-sg*fly*(5+13*np.sin(flapPhase-.65)));turn(k,0,sg*fly*6,sg*fly*(4+17*np.sin(flapPhase-1.1)))
  for sg,upper,mid,foot in [(1,12,11,10),(-1,8,7,6)]:
   cyc=sg*np.sin(theta);turn(upper,steps*21*cyc+fly*32);turn(mid,steps*(-19*max(0,cyc))+fly*-58);turn(foot,steps*-9*cyc+fly*25)
  for sg,upper,mid,extra,lower in [(1,60,59,50,49),(-1,56,55,45,44)]:
   cyc=-sg*np.sin(theta);ang=steps*21*cyc+fly*39;turn(upper,ang);turn(mid,steps*(-23*max(0,cyc))+fly*-40);turn(extra,ang*.55);turn(lower,ang*.45)
  for i,xyz in angles.items():
   q0=R.from_quat(g['nodes'][i].get('rotation',[0,0,0,1]));basis=R.from_matrix(world[i][:3,:3])
   val=(q0*basis.inv()*R.from_euler('xyz',xyz,degrees=True)*basis).as_quat()
   key=(i,'rotation');past=tracks[key]
   if past and val@past[-1]<0:val=-val
   past.append(val)
  tracks[62,'translation'].append(np.asarray(g['nodes'][62]['translation'])+[0,body,-.02*recoil])
  # Projectile released at mouth, travels along forward axis. Independent of animated skeleton after release.
  firetime=(u-.38)/.43
  sc=(ease(firetime/.11)*(1-ease((firetime-.77)/.23))) if clip=='Fire' else 0
  travel=float(sat(firetime));tracks[fire,'scale'].append([sc]*3)
  # Get exact animated socket for the release pose.
  if clip=='Fire' and (t==0 or u<=.39):
   chain=[62,61,51,39,15,14,5,socket];M=np.eye(4)
   for bone in chain:
    nd=g['nodes'][bone];mm=np.eye(4);k=(bone,'rotation');rot=tracks[k][-1] if k in tracks else nd.get('rotation',[0,0,0,1])
    mm[:3,:3]=R.from_quat(rot).as_matrix();mm[:3,3]=tracks[62,'translation'][-1] if bone==62 else nd.get('translation',[0,0,0]);M=M@mm
   release=M[:3,3];aim=M[:3,2].copy();spin=R.from_matrix(M[:3,:3]).as_quat()
  tracks[fire,'translation'].append(release+aim*travel*.84 if clip=='Fire' else [0,0,0]);tracks[fire,'rotation'].append(spin if clip=='Fire' else [0,0,0,1])
 tid=accessor(times,'<f4','SCALAR')
 for (i,prop),values in tracks.items():
  arr=np.array(values);oid=accessor(arr,'<f4','VEC4' if prop=='rotation' else 'VEC3');si=len(anim['samplers']);anim['samplers'].append({'input':tid,'output':oid,'interpolation':'LINEAR'});anim['channels'].append({'sampler':si,'target':{'node':i,'path':prop}})
 g['animations'].append(anim)
for clip,duration in [('Idle',3.6),('Walk',1.25),('Takeoff',1.15),('Flight',1.3),('Land',1.15),('Roar',2.1),('Fire',1.65)]:animate(clip,duration)
while len(buf)%4:buf.append(0)
g['buffers']=[{'byteLength':len(buf)}];j=json.dumps(g,separators=(',',':')).encode();j+=b' '*(-len(j)%4)
out=D/'Kochkar.glb';out.write_bytes(struct.pack('<III',0x46546c67,2,28+len(j)+len(buf))+struct.pack('<II',len(j),0x4e4f534a)+j+struct.pack('<II',len(buf),0x004e4942)+buf)
print('Jaw triangles',len(inside),'lip cap faces',len(caps),'animations',len(g['animations']),'size',out.stat().st_size)

