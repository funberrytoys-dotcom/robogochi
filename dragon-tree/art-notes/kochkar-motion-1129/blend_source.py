import bpy
from pathlib import Path
D=Path(__file__).resolve().parent
bpy.ops.wm.read_factory_settings(use_empty=True);bpy.ops.import_scene.gltf(filepath=str(D/'Kochkar.glb'))
arm=next(o for o in bpy.context.scene.objects if o.type=='ARMATURE')
for ob in bpy.context.scene.objects:
 if ob.animation_data:
  for tr in ob.animation_data.nla_tracks:tr.mute=True
  for tr in ob.animation_data.nla_tracks:
   if tr.name=='Idle' and tr.strips:ob.animation_data.action=tr.strips[0].action
arm.show_in_front=False
for im in bpy.data.images:
 if 'Kochkar-BaseColor-2K' in im.name:
  master=bpy.data.images.load(str(D/'Kochkar-BaseColor-4K.jpg'));master.name='Kochkar painted master 4K';master.pack();im.user_remap(master)
bpy.context.scene.frame_set(1)
for ar in bpy.context.screen.areas:
 if ar.type=='VIEW_3D':
  s=ar.spaces.active;s.overlay.show_overlays=False;s.shading.type='MATERIAL';s.region_3d.view_distance=1.8;s.region_3d.view_location=(0,0,.35)
bpy.context.preferences.filepaths.save_version=0;bpy.ops.file.pack_all();bpy.ops.wm.save_as_mainfile(filepath=str(D/'Кочкарь.blend'))
print('SOURCE',len(arm.data.bones),[a.name for a in bpy.data.actions][:25])

