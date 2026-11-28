"""Export Blender's actual skin weights and evaluated bone matrices for the local player."""
import base64
import json
import sys
from pathlib import Path
import bpy
import numpy as np

folder=Path(sys.argv[sys.argv.index('--')+1])
scene=bpy.context.scene
rig=next(o for o in scene.objects if o.type=='ARMATURE')
names=[b.name for b in rig.data.bones]
def encoded(values,kind):
    return base64.b64encode(np.asarray(values,dtype=kind).tobytes()).decode()

parts=[]
for name in ['Wing • Far','Fore.Far • painted limb','Hind.Far • painted limb','Fore.Near • painted limb','Hind.Near • painted limb','Body • head, four limbs and flower','Wing • Near']:
    obj=scene.objects[name]
    mesh=obj.data;mesh.calc_loop_triangles()
    uvs=np.zeros((len(mesh.vertices),2))
    for loop in mesh.loops:uvs[loop.vertex_index]=mesh.uv_layers.active.data[loop.index].uv
    vertices=[];bones=[];weights=[]
    for i,v in enumerate(mesh.vertices):
        vertices.append([*v.co,uvs[i,0],1-uvs[i,1]])
        groups=sorted(v.groups,key=lambda g:g.weight,reverse=True)[:4]
        ws=[g.weight for g in groups];total=sum(ws)
        bones.append(([names.index(obj.vertex_groups[g.group].name) for g in groups]+[0]*4)[:4])
        weights.append(([w/total for w in ws]+[0]*4)[:4])
    parts.append(dict(v=encoded(vertices,'<f4'),b=encoded(bones,'u1'),w=encoded(weights,'<f4'),
                      i=encoded([list(t.vertices) for t in mesh.loop_triangles],'<u2')))

frames=[]
rest=[rig.data.bones[n].matrix_local.inverted() for n in names]
for frame in list(range(1,421,3))+[420]:
    scene.frame_set(frame)
    matrices=[np.array(rig.pose.bones[n].matrix @ inv).T for n,inv in zip(names,rest)]
    frames.append(matrices)
joints=[dict(name=b.name,parent=names.index(b.parent.name) if b.parent else -1,
             anchor=list(b.head_local)) for b in rig.data.bones]
data=dict(bones=len(names),parts=parts,frames=encoded(frames,'<f4'),joints=joints)
(folder/'preview-rig.js').write_text('const rigData='+json.dumps(data,separators=(',',':'))+';',encoding='utf-8')
