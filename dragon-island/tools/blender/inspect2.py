import bpy,sys,os,math,mathutils,bmesh
import numpy as np
argv=sys.argv[sys.argv.index('--')+1:];src,out=argv[0],argv[1];os.makedirs(out,exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
mesh=next(o for o in bpy.context.scene.objects if o.type=='MESH')
for o in list(bpy.context.scene.objects):
  if o.type=='ARMATURE':bpy.data.objects.remove(o)
me=mesh.data
V=np.array([mesh.matrix_world@v.co for v in me.vertices])
print('verts',len(V))
bm=bmesh.new();bm.from_mesh(me);bmesh.ops.remove_doubles(bm,verts=bm.verts,dist=1e-5)
print('after merge',len(bm.verts),'islands?')
bm.verts.ensure_lookup_table()
# islands
seen=set();islands=[]
for v in bm.verts:
  if v.index in seen:continue
  stack=[v];comp=[]
  while stack:
    x=stack.pop()
    if x.index in seen:continue
    seen.add(x.index);comp.append(x.index)
    for e in x.link_edges:
      o=e.other_vert(x)
      if o.index not in seen:stack.append(o)
  islands.append(comp)
P=np.array([v.co[:] for v in bm.verts])
print('islands',len(islands),[ (len(c),np.round(P[c].min(0),2).tolist(),np.round(P[c].max(0),2).tolist()) for c in sorted(islands,key=len,reverse=True)[:8]])
# wing region
w=P[np.abs(P[:,0])>.33];print('wing |x|>.33 n',len(w),'min',np.round(w.min(0),3),'max',np.round(w.max(0),3))
for xs in [.2,.25,.3,.35,.4,.45]:
  s=P[(np.abs(P[:,0]-xs)<.02)&(P[:,2]>.35)];
  if len(s):print(' wing slice x=%.2f'%xs,'y',np.round([s[:,1].min(),s[:,1].max()],3),'z',np.round([s[:,2].min(),s[:,2].max()],3))
# tail centreline
for ys in np.arange(.1,.52,.05):
  s=P[(np.abs(P[:,1]-ys)<.02)&(np.abs(P[:,0])<.12)]
  if len(s):print(' tail y=%.2f'%ys,'z',np.round([s[:,2].min(),s[:,2].max()],3),'x',np.round([s[:,0].min(),s[:,0].max()],3))
# head/face profile along y (front)
for ys in np.arange(-.5,-.05,.05):
  s=P[(np.abs(P[:,1]-ys)<.02)&(np.abs(P[:,0])<.05)]
  if len(s):print(' face y=%.2f'%ys,'z',np.round([s[:,2].min(),s[:,2].max()],3))
# paws: low verts
low=P[P[:,2]<.06]
for qx in [-1,1]:
  for qy,name in [(-1,'front'),(1,'hind')]:
    s=low[(np.sign(low[:,0])==qx)&(np.sign(low[:,1])==qy)]
    print(' paw',name,qx,'n',len(s),'min',np.round(s.min(0),3),'max',np.round(s.max(0),3))
# bright textured renders (workbench)
sc=bpy.context.scene;sc.render.engine='BLENDER_WORKBENCH';sh=sc.display.shading;sh.light='FLAT';sh.color_type='TEXTURE'
sc.render.resolution_x=sc.render.resolution_y=720;sc.render.film_transparent=False
w=bpy.data.worlds.new('w');sc.world=w;w.color=(.35,.35,.38)
cam=bpy.data.objects.new('cam',bpy.data.cameras.new('cam'));sc.collection.objects.link(cam);sc.camera=cam;cam.data.type='ORTHO'
def shot(name,target,dirv,scale,up='Y'):
  cam.data.ortho_scale=scale;v=mathutils.Vector(dirv).normalized();cam.location=mathutils.Vector(target)+v*3
  cam.rotation_euler=(mathutils.Vector(target)-cam.location).to_track_quat('-Z',up).to_euler()
  sc.render.filepath=os.path.join(out,name+'.png');bpy.ops.render.render(write_still=True)
shot('pawsF',(0,-.2,.06),(0,-1,.25),.55,'Z');shot('pawsH',(0,.15,.06),(0,1,.3),.55,'Z');shot('pawsBottom',(0,0,0),(0,0,-1),1.0,'Y')
shot('pawLF',(.19,-.2,.05),(.3,-1,.3),.22,'Z');shot('pawLH',(.21,.17,.05),(.6,.8,.3),.22,'Z')
shot('front',(0,0,.42),(0,-1,0),1.1,'Z');shot('side',(0,0,.42),(1,0,0),1.1,'Z');shot('top',(0,0,.4),(0,0,1),1.1,'Y')
print('DONE')
