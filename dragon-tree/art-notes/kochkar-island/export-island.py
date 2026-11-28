"""Run with Blender 4.4 --factory-startup --background --python this_file."""
from pathlib import Path
import bpy
from mathutils import Vector

out = Path(__file__).resolve().parent
src = Path.home() / 'Documents/Playground/Biplanes/.3dwork/bases/big_green.blend'
bpy.ops.wm.open_mainfile(filepath=str(src))
root = bpy.data.objects['ISL_green_big_02_plato']
terrain = [o for o in root.children_recursive if o.name in ('CAP.001','CORE.001','ROCK.001','SKIRT.001')]
props = [o for o in root.children_recursive if o.name in ('CommonTree_3.001','Rock_Medium_2.006')]
# Preserve the procedural surface color by baking it to the actual 3D island.
bpy.ops.object.select_all(action='DESELECT')
for o in terrain:
    o.select_set(True)
bpy.context.view_layer.objects.active = terrain[0]
bpy.ops.object.join()
land = bpy.context.object
land.name = 'Plateau'
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.smart_project(island_margin=.008)
bpy.ops.object.mode_set(mode='OBJECT')
atlas = bpy.data.images.new('Plateau color', 2048, 2048)
for mat in set(land.data.materials):
    nt = mat.node_tree
    base = next(n for n in nt.nodes if n.type=='BSDF_PRINCIPLED').inputs['Base Color']
    emission = nt.nodes.new('ShaderNodeEmission')
    if base.is_linked:
        nt.links.new(base.links[0].from_socket, emission.inputs[0])
    else:
        emission.inputs[0].default_value = base.default_value
    nt.links.new(emission.outputs[0],next(n for n in nt.nodes if n.type=='OUTPUT_MATERIAL').inputs[0])
    target = nt.nodes.new('ShaderNodeTexImage')
    target.image = atlas
    nt.nodes.active = target
scene = bpy.context.scene
scene.render.engine='CYCLES'
scene.cycles.samples=1
bpy.ops.object.bake(type='EMIT',margin=12)
material=bpy.data.materials.new('Weathered moss and shale')
material.use_nodes=True
tex=material.node_tree.nodes.new('ShaderNodeTexImage')
tex.image=atlas
atlas.filepath_raw=str(out/'plateau-bake.jpg')
atlas.file_format='JPEG'
atlas.save()
tex.image=bpy.data.images.load(atlas.filepath_raw)
material.node_tree.links.new(tex.outputs['Color'],material.node_tree.nodes.get('Principled BSDF').inputs['Base Color'])
land.data.materials.clear()
land.data.materials.append(material)
for o,name in [(land,'plateau'),(props[0],props[0].name),(props[1],props[1].name)]:
    bpy.ops.object.select_all(action='DESELECT')
    matrix=o.matrix_world.copy()
    o.parent=None
    o.matrix_world=matrix
    o.select_set(True)
    bpy.context.view_layer.objects.active=o
    # Island kit source trees use packed albedo/alpha. Export the painted channels directly.
    if o!=land:
        for mat in o.data.materials:
            nt=mat.node_tree
            diffuse=next((n for n in nt.nodes if n.type=='TEX_IMAGE' and n.image and 'normal' not in n.image.name.lower().split('_')[-1]),None)
            if diffuse:
                img=diffuse.image
                if max(img.size)>1024:img.scale(1024,1024)
                bs=next(n for n in nt.nodes if n.type=='BSDF_PRINCIPLED')
                nt.links.new(diffuse.outputs['Color'],bs.inputs['Base Color'])
                if 'Leaves' in mat.name:
                    nt.links.new(diffuse.outputs['Alpha'],bs.inputs['Alpha'])
                if bs.inputs['Normal'].is_linked:nt.links.remove(bs.inputs['Normal'].links[0])
    file='tree' if 'Tree' in name else 'rock' if 'Rock' in name else name
    bpy.ops.export_scene.gltf(filepath=str(out/(file+'.glb')),use_selection=True,export_animations=False,export_vertex_color='NONE')

