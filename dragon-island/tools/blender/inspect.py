# blender -b --factory-startup --python inspect.py -- <in.glb> <outdir>
import bpy,sys,os,math,mathutils
argv=sys.argv[sys.argv.index('--')+1:];src,out=argv[0],argv[1];os.makedirs(out,exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
arm=next((o for o in bpy.context.scene.objects if o.type=='ARMATURE'),None)
mesh=next(o for o in bpy.context.scene.objects if o.type=='MESH')
print('MESH',mesh.name,len(mesh.data.vertices),'verts',len(mesh.data.polygons),'faces','dims',tuple(round(x,3) for x in mesh.dimensions))
print('IMG',[(i.name,i.size[:]) for i in bpy.data.images])
if arm:
  for b in arm.data.bones:
    h=arm.matrix_world@b.head_local;t=arm.matrix_world@b.tail_local
    print('BONE %-22s parent=%-20s head=(%.3f,%.3f,%.3f) tail=(%.3f,%.3f,%.3f)'%(b.name,b.parent.name if b.parent else '-',*h,*t))
# renders
sc=bpy.context.scene;sc.render.engine='BLENDER_EEVEE_NEXT' if 'BLENDER_EEVEE_NEXT' in [e.identifier for e in bpy.types.RenderSettings.bl_rna.properties['engine'].enum_items] else 'BLENDER_EEVEE'
sc.render.resolution_x=sc.render.resolution_y=640;sc.render.film_transparent=True
w=bpy.data.worlds.new('w');sc.world=w;w.use_nodes=True;w.node_tree.nodes['Background'].inputs[1].default_value=1.0
bb=[mesh.matrix_world@mathutils.Vector(c) for c in mesh.bound_box];ctr=sum(bb,mathutils.Vector())/8;size=max(mesh.dimensions)
cam=bpy.data.objects.new('cam',bpy.data.cameras.new('cam'));sc.collection.objects.link(cam);sc.camera=cam;cam.data.type='ORTHO';cam.data.ortho_scale=size*1.15
for name,d in {'front':(0,-1,0),'side':(1,0,0),'back':(0,1,0),'top':(0,0,1),'q':(1,-1,.6)}.items():
  v=mathutils.Vector(d).normalized();cam.location=ctr+v*size*3
  cam.rotation_euler=(ctr-cam.location).to_track_quat('-Z','Y' if name!='top' else 'Y').to_euler()
  sc.render.filepath=os.path.join(out,name+'.png');bpy.ops.render.render(write_still=True)
print('DONE')
