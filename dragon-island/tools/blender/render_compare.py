# blender -b --factory-startup --python render_compare.py -- <in.glb> <texture.png|-> <out_prefix>
import bpy,sys,os,math,mathutils
argv=sys.argv[sys.argv.index('--')+1:];src,tex,pre=argv
bpy.ops.wm.read_factory_settings(use_empty=True);bpy.ops.import_scene.gltf(filepath=src)
if tex!='-':
    img=bpy.data.images.load(os.path.abspath(tex))
    for m in bpy.data.materials:
        if m.use_nodes:
            for n in m.node_tree.nodes:
                if n.type=='TEX_IMAGE':n.image=img
sc=bpy.context.scene;sc.render.engine='BLENDER_WORKBENCH';sh=sc.display.shading;sh.light='FLAT';sh.color_type='TEXTURE'
sc.render.resolution_x=sc.render.resolution_y=560
w=bpy.data.worlds.new('w');sc.world=w;w.color=(.93,.93,.93)
cam=bpy.data.objects.new('cam',bpy.data.cameras.new('cam'));sc.collection.objects.link(cam);sc.camera=cam;cam.data.type='ORTHO';cam.data.ortho_scale=1.12
views=[('front',(0,-1,0),.42,1.12),('left',(1,0,0),.42,1.12),('q',(.8,-1,.45),.42,1.12),('face',(0,-1,.1),.58,.42),('faceq',(.7,-1,.2),.58,.42)]
for name,d,tz,osc in views:
    cam.data.ortho_scale=osc;v=mathutils.Vector(d).normalized();t=mathutils.Vector((0,-.2 if 'face' in name else 0,tz));cam.location=t+v*3;cam.rotation_euler=(t-cam.location).to_track_quat('-Z','Y').to_euler()
    sc.render.filepath=f'{pre}-{name}.png';bpy.ops.render.render(write_still=True)
