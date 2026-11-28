from pathlib import Path
import bpy
from mathutils import Vector
from mathutils.noise import noise_vector
folder=Path(__file__).resolve().parent
source=Path.home()/'Documents/Playground/Biplanes/.3dwork/bases/big_green.blend'
for key,name in [('ridge','ISL_green_big_01_greben'),('fork','ISL_green_big_05_trilistnik')]:
    bpy.ops.wm.open_mainfile(filepath=str(source))
    root=bpy.data.objects[name]
    bpy.ops.object.select_all(action='DESELECT')
    obs=[o for o in root.children_recursive if o.type=='MESH' and o.name.split('.')[0] in ('CAP','ROCK','SKIRT','CORE')]
    for o in obs:
        m=bpy.data.materials.new('Distant '+o.name)
        m.diffuse_color=(.23,.34,.22,1) if o.name.startswith('CAP') else (.15,.17,.21,1)
        o.data.materials.clear();o.data.materials.append(m);o.select_set(True)
    bpy.context.view_layer.objects.active=obs[0]
    bpy.ops.object.join();o=bpy.context.object
    matrix=o.matrix_world.copy();o.parent=None;o.matrix_world=matrix
    bpy.ops.export_scene.gltf(filepath=str(folder/(key+'.glb')),use_selection=True,export_animations=False,export_vertex_color='NONE')

