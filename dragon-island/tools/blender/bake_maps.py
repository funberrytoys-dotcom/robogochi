# Bakes, for every texel of the model's UV layout, the 3D position, normal and coverage,
# and saves them as .npy (rows in PNG order: row 0 = top of the texture).
# blender -b --factory-startup --python bake_maps.py -- <in.glb> <outdir> [size]
import bpy,sys,os,numpy as np
argv=sys.argv[sys.argv.index('--')+1:];src,out=argv[0],argv[1];N=int(argv[2]) if len(argv)>2 else 1024
os.makedirs(out,exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
mesh=next(o for o in bpy.context.scene.objects if o.type=='MESH')
for o in list(bpy.context.scene.objects):
    if o.type=='ARMATURE':bpy.data.objects.remove(o,do_unlink=True)
for m in list(mesh.modifiers):mesh.modifiers.remove(m)
mesh.parent=None;bpy.context.view_layer.objects.active=mesh;mesh.select_set(True)
bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
V=np.array([v.co[:] for v in mesh.data.vertices]);np.save(os.path.join(out,'verts.npy'),V)
mesh.data.calc_loop_triangles()
np.save(os.path.join(out,'tris.npy'),np.array([t.vertices[:] for t in mesh.data.loop_triangles],dtype=np.int32))
sc=bpy.context.scene;sc.render.engine='CYCLES';sc.cycles.samples=1;sc.cycles.device='CPU'
sc.render.bake.margin=6;sc.render.bake.use_clear=True
mat=bpy.data.materials.new('bakemat');mat.use_nodes=True;nt=mat.node_tree;nt.nodes.clear()
outn=nt.nodes.new('ShaderNodeOutputMaterial');emi=nt.nodes.new('ShaderNodeEmission');geo=nt.nodes.new('ShaderNodeNewGeometry')
img_node=nt.nodes.new('ShaderNodeTexImage');nt.links.new(emi.outputs[0],outn.inputs[0])
mesh.data.materials.clear();mesh.data.materials.append(mat)
for p in mesh.data.polygons:p.material_index=0
def bake(name,socket=None,const=None):
    img=bpy.data.images.new(name,N,N,float_buffer=True,alpha=True);img.colorspace_settings.name='Non-Color'
    img_node.image=img;nt.nodes.active=img_node
    for l in list(emi.inputs[0].links):nt.links.remove(l)
    if socket is not None:nt.links.new(socket,emi.inputs[0])
    else:emi.inputs[0].default_value=(*const,1)
    bpy.ops.object.bake(type='EMIT',margin=6)
    a=np.array(img.pixels[:],dtype=np.float32).reshape(N,N,4)[::-1]   # PNG row order
    np.save(os.path.join(out,name+'.npy'),a[...,:3])
    print('baked',name,a[...,:3].min((0,1)),a[...,:3].max((0,1)))
bake('position',geo.outputs['Position'])
bake('normal',geo.outputs['Normal'])
bake('coverage',const=(1,1,1))
print('DONE')
