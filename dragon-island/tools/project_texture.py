"""Repaints the baby's texture from the four concept views (front/left/back/right).
Each texel's 3D point (baked by bake_maps.py) is projected into every view; views that face
the surface and can actually see it contribute their colour. Where no view sees well, the
original Tripo texture stays. Usage: python project_texture.py <projection dir> <tripo texture> <views dir> <out.png>"""
import sys,json,numpy as np
from PIL import Image,ImageFilter
from scipy.ndimage import maximum_filter,binary_erosion,map_coordinates,gaussian_filter,distance_transform_edt
D,TRIPO,VIEWS,OUT=sys.argv[1:5]
P=np.load(f'{D}/position.npy');Nn=np.load(f'{D}/normal.npy');C=np.load(f'{D}/coverage.npy')[...,0]>.5
V=np.load(f'{D}/verts.npy');TRI=np.load(f'{D}/tris.npy');S=P.shape[0]
def zbuffer(px,py,pd,H,W):
    # px,py,pd per vertex; rasterise every triangle, keep the surface nearest the camera
    buf=np.full((H,W),-9.0)
    for a,b,c in TRI:
        x0,x1=int(max(0,np.floor(min(px[a],px[b],px[c])))),int(min(W-1,np.ceil(max(px[a],px[b],px[c]))))
        y0,y1=int(max(0,np.floor(min(py[a],py[b],py[c])))),int(min(H-1,np.ceil(max(py[a],py[b],py[c]))))
        if x1<x0 or y1<y0:continue
        gx,gy=np.meshgrid(np.arange(x0,x1+1)+.0,np.arange(y0,y1+1)+.0)
        d=(py[b]-py[c])*(px[a]-px[c])+(px[c]-px[b])*(py[a]-py[c])
        if abs(d)<1e-9:continue
        l1=((py[b]-py[c])*(gx-px[c])+(px[c]-px[b])*(gy-py[c]))/d
        l2=((py[c]-py[a])*(gx-px[c])+(px[a]-px[c])*(gy-py[c]))/d
        l3=1-l1-l2
        m=(l1>=-.02)&(l2>=-.02)&(l3>=-.02)
        if not m.any():continue
        z=l1*pd[a]+l2*pd[b]+l3*pd[c]
        sub=buf[y0:y1+1,x0:x1+1];np.maximum(sub,np.where(m,z,-9.0),out=sub)
    return buf
nl=np.linalg.norm(Nn,axis=-1,keepdims=True);Nn=Nn/np.maximum(nl,1e-6)
# Blender space: +X = dragon's left, -Y = front, +Z = up.
# view: (file, screen-right axis, toward-camera axis)
VIEW=[('01-front.png',np.array([1,0,0]),np.array([0,-1,0])),
      ('02-left.png', np.array([0,1,0]),np.array([1,0,0])),
      ('03-back.png', np.array([-1,0,0]),np.array([0,1,0])),
      ('04-right.png',np.array([0,-1,0]),np.array([-1,0,0]))]
up=np.array([0,0,1])
acc=np.zeros((S,S,3));wsum=np.zeros((S,S));report={}
for name,right,toward in VIEW:
    img=np.asarray(Image.open(f'{VIEWS}/{name}').convert('RGB')).astype(np.float32)/255
    H,W,_=img.shape
    obj=(img.min(-1)<.90)                      # not the white background
    obj=binary_erosion(obj,iterations=3)       # keep away from the outline / white edge
    ys,xs=np.where(obj);cb=(xs.min(),xs.max(),ys.min(),ys.max())
    u=V@right;v=V@up;mb=(u.min(),u.max(),v.min(),v.max())
    s=(cb[3]-cb[2])/(mb[3]-mb[2])              # vertical scale from the heights
    sx=(cb[1]-cb[0])/(mb[1]-mb[0])             # horizontal scale from the widths (side views are a bit shorter)
    cx=(cb[0]+cb[1])/2;mx=(mb[0]+mb[1])/2
    widthRatio=sx/s
    pu=P@right;pv=P@up;pd=P@toward
    px=cx+(pu-mx)*sx;py=cb[3]-(pv-mb[2])*s
    # depth buffer from the dense texel point cloud: nearest surface toward the camera
    vx=cx+((V@right)-mx)*sx;vy=cb[3]-((V@up)-mb[2])*s;vd=V@toward
    buf=zbuffer(vx,vy,vd,H,W)
    bufAt=map_coordinates(buf,[py,px],order=0,mode='nearest')
    visible=pd>=bufAt-.008
    facing=np.clip((Nn*toward).sum(-1),0,1)
    # fade near the concept silhouette so edge pixels count less
    edge=np.clip(distance_transform_edt(obj)/10,0,1)
    w=C*visible*facing**8*map_coordinates(edge,[py,px],order=1,mode='constant')
    for ch in range(3):acc[...,ch]+=w*map_coordinates(img[...,ch],[py,px],order=1,mode='nearest')
    wsum+=w;report[name]={'scale':round(float(s),1),'width_ratio':round(float(widthRatio),3),'texels':int((w>.05).sum())}
proj=acc/np.maximum(wsum,1e-6)[...,None]
# where several views disagree the blend is soft anyway; boost the concept's clean colours a touch
blend=np.clip((wsum-.02)/.12,0,1)
tri=Image.open(TRIPO).convert('RGB');TW,TH=tri.size
tri=np.asarray(tri).astype(np.float32)/255
# upscale the 1024 projection to the texture size
assert (TW,TH)==(S,S),'bake at the texture size'
# The head keeps Tripo's clean face (the concept and the mesh differ there by a few pixels,
# which doubles the eyes); the body and horns take the painted detail at half strength.
head=np.exp(-(((P[...,0])/.30)**2+((P[...,1]+.30)/.24)**2+((P[...,2]-.56)/.26)**2)*2.2)
horns=np.clip((np.abs(P[...,0])-.17)/.06,0,1)*np.clip((P[...,2]-.55)/.05,0,1)*np.clip((-.05-P[...,1])/.05,0,1)
keep=np.clip(head*1.6,0,1)*(1-horns)
bU=blend*(1-keep)*.6
projU=proj
outp=tri*(1-bU[...,None])+projU*bU[...,None]
# gentle grade: a little more colour and local contrast, then a light sharpen
g=outp.mean(-1,keepdims=True);outp=g+(outp-g)*1.14
blur=np.stack([gaussian_filter(outp[...,c],8) for c in range(3)],-1);outp=outp+(outp-blur)*.22
blur=np.stack([gaussian_filter(outp[...,c],1.0) for c in range(3)],-1);outp=outp+(outp-blur)*.45
Image.fromarray((np.clip(outp,0,1)*255).astype(np.uint8)).save(OUT)
Image.fromarray((blend*255).astype(np.uint8)).save(OUT.replace('.png','-mask.png'))
print(json.dumps(report,ensure_ascii=False));print('coverage of projection',round(float((blend>.5)[C].mean()),3))
