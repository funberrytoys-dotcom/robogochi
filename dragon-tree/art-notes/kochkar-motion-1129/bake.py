from projection import *
# Register repaints to the exact camera plates, then visibility-weighted bake.
cv2.setNumThreads(2)
def aligned(name):
 base=np.array(Image.open(D/('before-'+name+'.png')).convert('RGB'));new=np.array(Image.open(D/('paint-'+name+'.png')).convert('RGB'))
 def bounds(im):
  yy,xx=np.where(im.min(2)<192);return xx.min(),yy.min(),xx.max()+1,yy.max()+1
 x,y,X,Y=bounds(base);a,b,A,B=bounds(new);reg=np.full_like(base,247);reg[y:Y,x:X]=cv2.resize(new[b:B,a:A],(X-x,Y-y))
 def lum(im):return cv2.createCLAHE(2.5,(10,10)).apply(cv2.cvtColor(im,cv2.COLOR_RGB2GRAY))
 flow=cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_MEDIUM).calc(lum(base),lum(reg),None)
 yy,xx=np.indices(base.shape[:2],dtype='f');coords=np.dstack((xx,yy))+np.clip(flow,-26,26)
 im=cv2.remap(reg,coords,None,cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE)
 good=cv2.distanceTransform((im.min(2)<221).astype('uint8'),cv2.DIST_L2,3)
 return im,good
def bake():
 S=4096
 result=cv2.resize(tex,(S,S),interpolation=cv2.INTER_CUBIC)
 arr=[]
 for name,direction in views.items():
  axes,scale,off=cam(direction);q=v@axes;q[:,:2]=q[:,:2]*scale+off;z,_,_=raster(q,tri,1254,950)
  im,good=aligned(name);arr.append((axes,scale,off,z,im,good))
 uvp=np.column_stack((uv*(S-1),np.zeros(len(uv))))
 painted=0
 for row in range(0,S,128):
  pos=uvp.copy();pos[:,1]-=row
  _,idx,bary=raster(pos,tri,S,128);mask=idx>=0;ids=idx[mask];barys=bary[mask];world=interp(v,ids,barys);normal=interp(n,ids,barys);weights=np.zeros((len(ids),1),'f');total=np.zeros((len(ids),3),'f')
  # Bilateral projections for the legs, head and paired wings. Retain original on the asymmetric tail underside.
  side=np.where(world[:,0]<0,-1,1);s=world.copy();s[:,0]*=side;nn=normal.copy();nn[:,0]*=side
  for axes,scale,off,z,img,good in arr:
   q=s@axes;xy=np.rint(q[:,:2]*scale+off).astype(int);x=np.clip(xy[:,0],0,1253);y=np.clip(xy[:,1],0,949)
   weight=(np.clip((nn@axes[:,2]-.10)/.80,0,1)**1.5)*np.clip((.010-np.abs(q[:,2]-z[y,x]))/.006,0,1)*np.clip((good[y,x]-1)/5,0,1)
   weight*=np.where((side<0)&(world[:,2]<-.25),np.clip((world[:,2]+.33)/.08,0,1),1)
   total+=weight[:,None]*img[y,x];weights+=weight[:,None]
  base=result[row:row+128][mask].astype('f');blend=np.clip(weights*2.3,0,.95)
  result[row:row+128][mask]=np.clip(base*(1-blend)+total/np.maximum(.00001,weights)*blend,0,255)
  painted+=np.count_nonzero(blend>.3)
 # Extend colors through seams before mipmapping.
 occupied=cv2.resize((np.max(tex,2)>3).astype(np.uint8),(S,S),interpolation=cv2.INTER_NEAREST)
 Image.fromarray(result).save(D/'Kochkar-BaseColor-4K.jpg',quality=96,subsampling=0)
 Image.fromarray(cv2.resize(result,(2048,2048),interpolation=cv2.INTER_AREA)).save(D/'Kochkar-BaseColor-2K.jpg',quality=94,subsampling=0)
 # Dielectric roughness: copper-colored horn is keratin; moss/stone scatter light, horn and eye have a tighter highlight.
 small=cv2.resize(result,(1024,1024),interpolation=cv2.INTER_AREA)
 hsv=cv2.cvtColor(small,cv2.COLOR_RGB2HSV).astype('f');h,sat,bright=cv2.split(hsv)
 warm=np.clip((sat-58)/83,0,1)*np.clip((bright-70)/100,0,1)*np.clip((32-h)/12,0,1)
 rough=np.clip(.87-.34*warm,0,1);packed=np.dstack((np.full_like(rough,255),rough*255,np.zeros_like(rough))).astype('uint8')
 Image.fromarray(packed).save(D/'Kochkar-Roughness.png')
 for name,direction in views.items():draw(direction,result,'after-'+name)
 print('Projected texels above 30 percent blend:',painted)
if __name__=='__main__':bake()

