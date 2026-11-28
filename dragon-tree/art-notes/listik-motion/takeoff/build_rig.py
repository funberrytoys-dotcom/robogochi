"""Build Listik's editable side-view takeoff study in Blender 4.4."""
from pathlib import Path
from math import sin, cos, pi, atan2, acos, radians
import sys
import bpy
import numpy as np
from mathutils import Vector, Matrix

folder = Path(sys.argv[sys.argv.index("--") + 1]).resolve()
glide_pass = '--glide' in sys.argv[sys.argv.index('--') + 2:]
depth = folder.parents[2] / "assets" / "depth"
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.cycles.samples = 5
scene.render.resolution_x, scene.render.resolution_y = 1200, 720
scene.render.resolution_percentage = 100
scene.render.fps = 60
scene.frame_start, scene.frame_end = 1, 420
scene.view_settings.view_transform = 'Standard'
scene.world = bpy.data.worlds.new("Valley sky")
scene.world.color = (.34,.44,.48)
scene.unit_settings.scale_length = .01

def point(x,y,z=0):
    return Vector((x,-y,z))

def move(v):
    return Matrix.Translation(Vector(v))

def spin(angle,axis='Z'):
    return Matrix.Rotation(angle,4,axis)

def around(anchor,rotation):
    return move(anchor) @ rotation @ move(-anchor)

def smooth(a,b,x):
    u=min(1,max(0,(x-a)/(b-a)))
    return u*u*(3-2*u)

def pulse(t,a,b,c,d):
    return smooth(a,b,t)*(1-smooth(c,d,t))

def load_image(file):
    image=bpy.data.images.load(str(file),check_existing=True)
    image.pack()
    return image

atlas=load_image(folder/'animation-skin.png')
aw,ah=atlas.size
pixels=np.empty(aw*ah*4,dtype=np.float32)
atlas.pixels.foreach_get(pixels)
alpha=pixels.reshape(ah,aw,4)[::-1,:,3].copy()
del pixels

def paint(name,image,tint=1):
    mat=bpy.data.materials.new(name)
    mat.use_nodes=True
    tree=mat.node_tree
    tree.nodes.clear()
    tex=tree.nodes.new("ShaderNodeTexImage")
    tex.image=image
    tex.extension='CLIP'
    emit=tree.nodes.new("ShaderNodeEmission")
    emit.inputs['Strength'].default_value=tint
    tree.links.new(tex.outputs['Color'],emit.inputs['Color'])
    clear=tree.nodes.new("ShaderNodeBsdfTransparent")
    mix=tree.nodes.new("ShaderNodeMixShader")
    tree.links.new(tex.outputs['Alpha'],mix.inputs[0])
    tree.links.new(clear.outputs[0],mix.inputs[1])
    tree.links.new(emit.outputs[0],mix.inputs[2])
    output=tree.nodes.new('ShaderNodeOutputMaterial')
    tree.links.new(mix.outputs[0],output.inputs['Surface'])
    return mat

art=paint('Listik • painted scales',atlas)
far_art=paint('Wing • far side',atlas,.73)
arm=bpy.data.armatures.new('Listik skeleton')
rig=bpy.data.objects.new('Listik | pose controls',arm)
scene.collection.objects.link(rig)
bpy.context.view_layer.objects.active=rig
rig.select_set(True)
rig.show_in_front=True
arm.display_type='STICK'
bpy.ops.object.mode_set(mode='EDIT')
anchors={}
def bone(name,a,b,parent=None):
    e=arm.edit_bones.new(name)
    e.head,e.tail=a,b
    if parent:
        e.parent=arm.edit_bones[parent]
    anchors[name]=a.copy()
    return name

root=bone('Torso',point(486,250),point(652,241))
neck=bone('Neck base',point(425,271),point(322,265),root)
throat=bone('Upper neck',point(322,265),point(235,234),neck)
head=bone('Head and crown',point(235,234),point(78,155),throat)
tail_curve=[(685,238),(788,246),(896,267),(1001,286),(1104,282),(1192,254),(1274,221),(1362,216),(1466,198)]
tail=[]
for i,(a,b) in enumerate(zip(tail_curve,tail_curve[1:])):
    tail.append(bone('Tail.%02d'%(i+1) if i<7 else 'Magnolia',point(*a),point(*b),tail[-1] if tail else root))

# For each limb the first three landmarks mark shoulder, elbow/knee and ankle.
# The fourth marks the tips of the visible claws.
limbs=[
    ('Fore.Far',[(386,302),(373,360),(306,400),(282,420)],(304,420),1),
    ('Fore.Near',[(459,269),(491,336),(440,405),(414,432)],(443,433),1),
    ('Hind.Far',[(626,258),(654,313),(722,358),(753,382)],(712,402),-1),
    ('Hind.Near',[(682,232),(749,298),(824,324),(869,359)],(808,412),-1),
]
for name,pts,_,_ in limbs:
    for j in range(3):
        bone(name+'.'+str(j),point(*pts[j]),point(*pts[j+1]),root if j==0 else name+'.'+str(j-1))

def wing_vertex(x,y,side):
    # A cambered membrane stretches out of the drawing plane along the Z axis.
    u,v=x-295,921-y
    radius=.87*v+.23*u
    camber=25*sin(pi*max(0,min(1,v/445)))*smooth(0,180,radius)
    if side>0:
        return point(452+.53*u-.24*v,253+.29*radius-camber,53+radius)
    return point(475+.475*u-.24*v,222-.31*radius-camber,-61-.90*radius)

wing_sites=[(295,921),(332,756),(458,638),(870,590),(1384,620)]
for side,name in [(-1,'Far'),(1,'Near')]:
    prev=root
    for i in range(4):
        prev=bone('Wing.'+name+'.'+str(i),wing_vertex(*wing_sites[i],side),wing_vertex(*wing_sites[i+1],side),prev)
bpy.ops.object.mode_set(mode='OBJECT')

def between(names,stops,value):
    if value<=stops[0]:return {names[0]:1}
    for j in range(1,len(stops)):
        if value<stops[j]:
            t=smooth(stops[j-1],stops[j],value)
            return {names[j-1]:1-t,names[j]:t}
    return {names[-1]:1}

def body_skin(x,y):
    if x<420:
        base=between([head,throat,neck,root],[220,281,353,420],x)
        if y<188 and x<395:base={head:1}
    else:
        base=between([root]+tail,[662,728,835,948,1057,1145,1234,1315,1373],x)
    return base

def limb_skin(which,x,y):
    name,pts,_,_=limbs[which]
    p=np.array((x,y)); positions=np.array(pts)
    lengths=np.linalg.norm(np.diff(positions,axis=0),axis=1)
    accum=np.r_[0,np.cumsum(lengths)]
    best,total=1e20,0
    for j in range(3):
        v=positions[j+1]-positions[j]
        u=np.clip(np.dot(p-positions[j],v)/np.dot(v,v),0,1)
        dist=np.linalg.norm(p-positions[j]-u*v)
        if dist<best:best,total=dist,accum[j]+u*lengths[j]
    local=between([name+'.'+str(i) for i in range(3)],[(accum[j]+accum[j+1])/2 for j in range(3)],total)
    joint=smooth(pts[0][1]-6,pts[0][1]+40,y)
    return {root:1-joint,**{n:w*joint for n,w in local.items()}}

def mesh(name,xs,ys,position,material,skin=None,include=lambda *args:True):
    verts=[];uvs=[];faces=[];dictionary={};weights=[]
    def index(x,y):
        key=(x,y)
        if key not in dictionary:
            dictionary[key]=len(verts)
            verts.append(position(x,y))
            uvs.append((x/aw,1-y/ah))
            if skin:weights.append(skin(x,y))
        return dictionary[key]
    for y0,y1 in zip(ys,ys[1:]):
        for x0,x1 in zip(xs,xs[1:]):
            if include(x0,x1,y0,y1):faces.append(tuple(index(x,y) for x,y in [(x0,y0),(x0,y1),(x1,y1),(x1,y0)]))
    data=bpy.data.meshes.new(name);data.from_pydata(verts,[],faces);data.update()
    uv=data.uv_layers.new()
    for loop in data.loops:uv.data[loop.index].uv=uvs[loop.vertex_index]
    obj=bpy.data.objects.new(name,data);scene.collection.objects.link(obj)
    obj.data.materials.append(material)
    if skin:
        groups={n:obj.vertex_groups.new(name=n) for n in anchors}
        for i,w in enumerate(weights):
            for n,v in w.items():
                if v>0:groups[n].add([i],v,'REPLACE')
        mod=obj.modifiers.new('Weighted skeleton','ARMATURE')
        mod.object=rig
        obj.parent=rig
    return obj

def occupied(x0,x1,y0,y1):
    return alpha[y0:min(ah,y1+1),x0:min(aw,x1+1)].max()>.015

def body_vertex(x,y):
    # On a compressed knee several projected triangles can cross. Give upper
    # scales a shallow depth profile so the shin passes behind the thigh.
    return point(x,y,4+.15*(275-y))
mesh('Body • head, four limbs and flower',range(0,1537,8),range(0,481,8),body_vertex,art,body_skin,occupied)
for k,(name,pts,_,_) in enumerate(limbs):
    offset=1024+k*480
    mesh(name+' • painted limb',range(216,945,8),range(offset+200,offset+473,8),
         lambda x,y:point(x,y-offset,(-36 if k%2==0 else -12)-.05*(y-offset-276)),
         art,lambda x,y:limb_skin(k,x,y-offset),occupied)
for side,name in [(-1,'Far'),(1,'Near')]:
    groups=['Wing.'+name+'.'+str(i) for i in range(4)]
    def wing_skin(x,y):
        return between(groups,[41,208,352,488],.87*(921-y)+.23*(x-295))
    mesh('Wing • '+name,range(0,1537,12),list(range(480,1024,12))+[1024],lambda x,y:wing_vertex(x,y,side),far_art if side<0 else art,wing_skin,occupied)

# Pose matrices below are skinning transforms in the rest coordinate system.
# Convert to parent-local pose channels when inserting editable Blender keys.
rest={b.name:b.matrix_local.copy() for b in arm.bones}
inv={n:m.inverted() for n,m in rest.items()}
parents={b.name:b.parent.name if b.parent else None for b in arm.bones}
order=sorted(rest,key=lambda n:len(arm.bones[n].parent_recursive))

def solve_leg(a,b,c,target,bend):
    u,v=(b-a).length,(c-b).length
    delta=target-a
    d=max(abs(u-v)+.01,min(u+v-.01,delta.length))
    angle=atan2(delta.y,delta.x)+bend*acos(max(-1,min(1,(d*d+u*u-v*v)/(2*d*u))))
    joint=a+Vector((u*cos(angle),u*sin(angle),0))
    return joint,a+delta.normalized()*d

def segment(a,b,new_a,new_b):
    d=b-a;e=new_b-new_a
    return move(new_a) @ spin(atan2(e.y,e.x)-atan2(d.y,d.x)) @ move(-a)

def flight(t):
    crouch=pulse(t,1.12,1.68,1.69,2.01)
    jump=smooth(1.70,2.47,t)
    travel=smooth(1.78,6.80,t)
    powered=pulse(t,2.12,2.81,3.13,4.20) if glide_pass else pulse(t,1.81,2.06,3.84,4.70)
    beat=2*pi*(t-2.07)*.55 if glide_pass else 2*pi*(t-1.9)*1.14
    return crouch,jump,travel,powered,beat

def torso_pose(t):
    crouch,jump,travel,powered,beat=flight(t)
    breath=sin(t*2.5)*3.0*(1-jump)
    dx=-1280*travel-45*jump
    up=170*jump+36*travel-27*crouch+breath+powered*13*sin(beat-.75)
    pitch=-.067*jump+.048*travel+.061*crouch-.032*powered*cos(beat)
    return move((dx,up,0)) @ around(point(539,246),spin(pitch))

# Upper leg, shin and paw angles in the tucked flight pose. Feet curl in
# toward the body at the end of the transition, with the far pair offset.
tucked_angles=[(-38,-165,-144),(-46,-161,-128),(-66,11,-157),(-71,5,-143)]

def draw_pose(t):
    crouch,jump,travel,powered,beat=flight(t)
    main=torso_pose(t)
    matrices={root:main}
    reach=smooth(1.57,2.48,t)
    matrices[neck]=main @ around(anchors[neck],spin(-.135+.18*reach+.10*crouch+.024*powered*sin(beat-.4)))
    matrices[throat]=matrices[neck] @ move((-21*reach,0,0)) @ around(anchors[throat],spin(.19*reach))
    matrices[head]=matrices[throat] @ move((-18*reach,-7*reach,0)) @ around(anchors[head],spin(.059-.084*reach-.022*sin(t*2.05)))
    parent=main
    for j,n in enumerate(tail):
        delay=j*.105
        s=t-delay
        c,h,_,p,b=flight(s)
        angle=.19*sin(t*1.9-j*.58)+(.19+.020*j)*p*sin(b-j*.24)-.32*c+.23*pulse(s,1.82,2.35,2.45,3.22)+.085*sin(t*2.2-j*.78)*h
        prev_angle=tail_angle if j else 0
        transform=parent @ around(anchors[n],spin(angle-prev_angle))
        matrices[n]=parent=transform
        tail_angle=angle
    for i,(name,pts,planted,bend) in enumerate(limbs):
        a,b,c,claw=[point(*v) for v in pts]
        release=[1.70,1.74,1.91,1.94][i]
        claw_vec=claw-c
        foot_dir=Vector(((-1 if i<2 else 1)*claw_vec.length*.66,-claw_vec.length*.75,0))
        # Freeze the departure pose in body space at the last moment of
        # contact, then fold the three joints without changing limb lengths.
        ground=torso_pose(min(t,release)).inverted() @ point(*planted)
        knee,ankle=solve_leg(a,b,c,ground-foot_dir,bend)
        ground_segments=[knee-a,ankle-knee,foot_dir]
        attachment=a
        for j,(source,target) in enumerate(zip([a,b,c],[b,c,claw])):
            base=atan2(ground_segments[j].y,ground_segments[j].x)
            air=radians(tucked_angles[i][j])+powered*.045*sin(beat-.45*i-.36*j)
            turn=(air-base+pi)%(2*pi)-pi
            fold=smooth(release+.040*j,release+.48+.068*j,t)
            angle=base+turn*fold
            end=attachment+Vector((cos(angle),sin(angle),0))*(target-source).length
            matrices[name+'.'+str(j)]=main @ segment(source,target,attachment,end)
            attachment=end
    for side,name in [(-1,'Far'),(1,'Near')]:
        p=main
        prev=Matrix.Identity(4)
        for j in range(4):
            n='Wing.'+name+'.'+str(j)
            lag=j*.080+(.035 if side<0 else 0)
            s=t-lag
            spread=smooth(1.36,1.91,s)
            drive=pulse(s,1.78,1.96,3.89,4.77)
            phase=(s-1.90)*2*pi*1.14
            rest_height=[.88,.78,.53,.36][j]+(.28 if side>0 else -.15)
            glide=smooth(3.98,4.80,s)
            # A slight bank in the glide opens the view of the tucked paws.
            glide_height=(.45-.047*j) if side>0 else -.07
            height=rest_height*(1-spread)+(.05+.015*j+glide*glide_height)*spread
            height+=.37*pulse(s,1.45,1.84,1.90,2.21)+drive*(.91+.026*j)*cos(phase)
            height+=.05*sin(2.1*t-.55*j)
            sweep=(1.04+.09*j)*(1-spread)+.08+.20*drive*(.5+.5*sin(phase-.8))
            if glide_pass:
                # Lift, sweep a full stroke, and load the wings into a steady glide.
                lift=.66*pulse(s,2.08,2.62,2.68,3.41)
                stroke=.58*pulse(s,2.72,3.35,3.46,4.20)
                dihedral=(.76 if side>0 else .47)-.048*j
                height=rest_height*(1-spread)+(dihedral+lift-stroke)*spread
                height+=.046*sin(2.05*t-.58*j+side*.21)
                sweep=(1.04+.09*j)*(1-spread)+.075+.15*stroke+.04*j*lift
            rotation=spin(side*sweep,'Y') @ spin(-side*height,'X')
            p=p @ around(anchors[n],prev.inverted() @ rotation)
            matrices[n]=p
            prev=rotation
    return matrices

last_q={}
def key_pose(t,frame):
    pose=draw_pose(t)
    for n in order:
        p=parents[n]
        delta=(pose[p].inverted() @ pose[n]) if p else pose[n]
        pb=rig.pose.bones[n]
        pb.matrix_basis=inv[n] @ delta @ rest[n]
        q=pb.rotation_quaternion.copy()
        if n in last_q:q.make_compatible(last_q[n])
        pb.rotation_quaternion=q;last_q[n]=q
        pb.keyframe_insert(data_path='location',frame=frame,group=n)
        pb.keyframe_insert(data_path='rotation_quaternion',frame=frame,group=n)

for frame in list(range(1,421,3))+[420]:key_pose((frame-1)/60,frame)
rig.animation_data.action.name='Perch • crouch • leap • power strokes • glide'
for frame,name in [(1,'Idle'),(69,'Gather weight'),(103,'Push'),(118,'Last toes release'),(143,'Power stroke'),(283,'Glide')]:
    scene.timeline_markers.new(name,frame=frame)

def card(name,file,left,top,w,h,z,uvcoords=None,tint=1):
    im=load_image(file)
    obj=mesh(name,[0,aw],[0,ah],lambda x,y:point(left+w*x/aw,top+h*y/ah,z),paint(name,im,tint))
    if uvcoords:
        for uv in obj.data.uv_layers.active.data:
            x,y=uv.uv
            uv.uv=uvcoords(x,y)
    return obj

# The left tip is entirely in frame. The trunk continues offscreen on the right.
perch_file=folder/'perch.png'
perch=card('Launch bough',perch_file,-35,186,2190,548,-165)
sky=card('Distant valley',depth/'valley.webp',-1490,-918,3450,2560,-750,
         lambda u,v:(u, .15+.69*v),.87)
camdata=bpy.data.cameras.new('Side view')
cam=bpy.data.objects.new('Camera • tracks flight',camdata)
scene.collection.objects.link(cam)
camdata.type='ORTHO';camdata.ortho_scale=1850;camdata.clip_end=12000
cam.rotation_euler=(0,0,0);scene.camera=cam
for f in list(range(1,421,6))+[420]:
    t=(f-1)/60
    cam.location=(746-1215*smooth(1.88,6.78,t),-140+122*smooth(1.94,4.83,t),4000)
    cam.keyframe_insert(data_path="location",frame=f)
    # The distant treeline drifts more slowly than the perch.
    sky.location.x=-820*smooth(2.07,6.7,t)
    sky.keyframe_insert(data_path="location",frame=f)
scene.frame_set(1)
for obj in bpy.context.selected_objects:obj.select_set(False)
rig.select_set(True);bpy.context.view_layer.objects.active=rig
for area in bpy.context.screen.areas:
    if area.type=='VIEW_3D':
        area.spaces.active.region_3d.view_perspective='CAMERA'
        area.spaces.active.clip_end=16000
        area.spaces.active.overlay.show_overlays=False
        area.spaces.active.shading.color_type='TEXTURE'
scene.render.film_transparent=False
scene.render.image_settings.file_format='PNG'
bpy.context.preferences.filepaths.save_version=0
filename = 'Listik-High-Glide.blend' if glide_pass else 'Listik-Takeoff-v3.blend'
bpy.ops.wm.save_as_mainfile(filepath=str(folder/filename),compress=True)
