from pathlib import Path
import json,struct,io,sys
import numpy as np,cv2
from PIL import Image
from numba import njit
from scipy.spatial.transform import Rotation
D=Path(__file__).resolve().parent
F=Path.home()/'Downloads/tripo_convert_bddad6ed-a1a1-4eef-b8d3-8203fc59ee92.glb'
b=F.read_bytes(); k=struct.unpack_from('<I',b,12)[0]; g=json.loads(b[20:20+k]); blob=b[k+28:]
def attr(i):
 a=g['accessors'][i];v=g['bufferViews'][a['bufferView']]; dim={'VEC2':2,'VEC3':3,'VEC4':4,'SCALAR':1,'MAT4':16}[a['type']]; dt={5126:'<f4',5123:'<u2',5125:'<u4',5121:'u1'}[a['componentType']]
 return np.frombuffer(blob,dt,a['count']*dim,v.get('byteOffset',0)+a.get('byteOffset',0)).reshape(-1,dim)
v,n,uv,J,W=[attr(i) for i in range(5)];tri=attr(5).reshape(-1,3)
buf=g['bufferViews'][g['images'][0]['bufferView']];tex=np.array(Image.open(io.BytesIO(blob[buf['byteOffset']:buf['byteOffset']+buf['byteLength']])).convert('RGB'))
def unit(x):return np.asarray(x)/np.linalg.norm(x)
@njit(cache=True)
def raster(screen,tri,w,h):
 z=np.full((h,w),-1e6,np.float32);ids=np.full((h,w),-1,np.int32);bc=np.zeros((h,w,2),np.float32)
 for i in range(len(tri)):
  a,b,c=screen[tri[i][0]],screen[tri[i][1]],screen[tri[i][2]]
  ux,uy=b[0]-a[0],b[1]-a[1];vx,vy=c[0]-a[0],c[1]-a[1];det=ux*vy-uy*vx
  if abs(det)<1e-10:continue
  for y in range(max(0,int(np.floor(min(a[1],b[1],c[1])))),min(h,int(np.ceil(max(a[1],b[1],c[1])))+1)):
   for x in range(max(0,int(np.floor(min(a[0],b[0],c[0])))),min(w,int(np.ceil(max(a[0],b[0],c[0])))+1)):
    t=((x-a[0])*vy-(y-a[1])*vx)/det;s=(ux*(y-a[1])-uy*(x-a[0]))/det
    if t<-.00001 or s<-.00001 or t+s>1.00001:continue
    zz=a[2]+t*(b[2]-a[2])+s*(c[2]-a[2])
    if zz>z[y,x]:z[y,x]=zz;ids[y,x]=i;bc[y,x,0]=t;bc[y,x,1]=s
 return z,ids,bc
def interp(data,ids,bc):
 t=tri[ids];return data[t[:,0]]+(data[t[:,1]]-data[t[:,0]])*bc[:,0:1]+(data[t[:,2]]-data[t[:,0]])*bc[:,1:2]
def cam(direction,w=1254,h=950):
 f=unit(direction);right=unit(np.cross([0,1,0],f));up=np.cross(f,right);axes=np.array([right,-up,f]).T; q=v@axes;scale=min(w*.9/np.ptp(q[:,0]),h*.9/np.ptp(q[:,1]));center=(q[:,:2].min(0)+q[:,:2].max(0))/2;off=np.array([w/2,h/2])-center*scale
 return axes,scale,off
def draw(direction,texture,name,w=1254,h=950):
 axes,scale,off=cam(direction,w,h);q=v@axes;q[:,:2]=q[:,:2]*scale+off
 z,ids,bc=raster(q,tri,w,h);mask=ids>=0;u=interp(uv,ids[mask],bc[mask])*[texture.shape[1]-1,texture.shape[0]-1];normal=interp(n,ids[mask],bc[mask]);light=unit(axes[:,2]*.5-axes[:,1]*.65-axes[:,0]*.35)
 out=np.full((h,w,3),247,np.uint8);out[mask]=np.clip(texture[np.rint(u[:,1]).astype(int),np.rint(u[:,0]).astype(int)].astype(float)*(.89+.17*np.maximum(0,normal@light)[:,None]),0,255).astype('uint8')
 Image.fromarray(out).save(D/(name+'.png'));return z
views={'profile':[1,.025,.005],'portrait':[.73,.24,.77]}
if __name__=='__main__':
 ib=np.linalg.inv(attr(g['skins'][0]['inverseBindMatrices']).reshape(-1,4,4).transpose(0,2,1))
 for i,m in zip(g['skins'][0]['joints'],ib):print(i,g['nodes'][i]['name'],m[:3,3].round(3))
 for name,d in views.items():draw(d,tex,'before-'+name)

