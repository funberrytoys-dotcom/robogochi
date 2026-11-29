# Rebuilds the baby Kochkar skeleton with the same bone names as the elder Kochkar, so the
# island's procedural motion drives both. Blender coordinates: Z up, the dragon faces -Y, +X is its left.
# blender -b --factory-startup --python rig_baby.py -- <in.glb> <out.glb> <preview_dir>
import bpy,bmesh,sys,os,math,mathutils
import numpy as np
from mathutils import Vector as V
argv=sys.argv[sys.argv.index('--')+1:];src,dst,prev=argv[0],argv[1],argv[2];os.makedirs(prev,exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
mesh=next(o for o in bpy.context.scene.objects if o.type=='MESH')
for o in list(bpy.context.scene.objects):
    if o.type=='ARMATURE':bpy.data.objects.remove(o,do_unlink=True)
for m in list(mesh.modifiers):mesh.modifiers.remove(m)
mesh.vertex_groups.clear();mesh.parent=None
mesh.matrix_world=mesh.matrix_world.copy()
bpy.context.view_layer.objects.active=mesh;mesh.select_set(True)
bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
# Weld the UV-seam splits so weights are continuous across seams.
bm=bmesh.new();bm.from_mesh(mesh.data);bmesh.ops.remove_doubles(bm,verts=bm.verts,dist=1e-5);bm.to_mesh(mesh.data);bm.free()
for p in mesh.data.polygons:p.use_smooth=True
# --- a fourth toe on the inner side of every paw (Tripo made only three) ---
me=mesh.data;img=bpy.data.images[0];IW,IH=img.size;px=np.array(img.pixels[:]).reshape(IH,IW,4)
uvl=me.uv_layers.active.data
def toe_uv():
    # a texel from an existing front toe (light beige), used for the whole new toe
    best=None
    for l in me.loops:
        co=me.vertices[l.vertex_index].co
        if co.z<.05 and co.y<-.36 and .12<abs(co.x)<.15:
            u,v=uvl[l.index].uv;c=px[min(IH-1,int(v*IH)),min(IW-1,int(u*IW)),:3]
            if c.mean()>.6 and (best is None or c.mean()>best[0]):best=(c.mean(),(u,v))
    return best[1]
TOE_UV=toe_uv()
TOES=[('tripo::0_Left_Limb_2',(.106,-.352,.027)),('tripo::0_Right_Limb_2',(-.110,-.352,.027)),
      ('tripo::1_Left_Limb_3',(.188,.040,.028)),('tripo::1_Right_Limb_3',(-.188,.040,.028))]
toe_vertex_bone={}
bm=bmesh.new();bm.from_mesh(me);uvlay=bm.loops.layers.uv.active
for bone_name,(x,y,z) in TOES:
    before=set(v.index for v in bm.verts)
    res=bmesh.ops.create_uvsphere(bm,u_segments=14,v_segments=9,radius=1.0)
    for v in res['verts']:
        v.co.x=v.co.x*.026+x;v.co.y=v.co.y*.022+y;v.co.z=max(v.co.z*.024,-.012)+z
    for f in {f for v in res['verts'] for f in v.link_faces}:
        f.smooth=True
        for l in f.loops:l[uvlay].uv=TOE_UV
    bm.verts.index_update()
    for v in res['verts']:toe_vertex_bone[v.index]=bone_name
bm.to_mesh(me);bm.free()
print('toes added',len(toe_vertex_bone))
P=np.array([v.co[:] for v in mesh.data.vertices])
# Connected parts: the two wing membranes are separate pieces of the mesh.
bm=bmesh.new();bm.from_mesh(mesh.data);bm.verts.ensure_lookup_table()
part=[-1]*len(bm.verts);parts=[]
for v0 in bm.verts:
    if part[v0.index]>=0:continue
    stack=[v0];idx=len(parts);members=[]
    while stack:
        v=stack.pop()
        if part[v.index]>=0:continue
        part[v.index]=idx;members.append(v.index)
        for e in v.link_edges:
            o=e.other_vert(v)
            if part[o.index]<0:stack.append(o)
    parts.append(members)
bm.free()
wingPart=set()
for i,m in enumerate(parts):
    pts=P[m]
    if (len(m)>200 and np.abs(pts[:,0]).min()>.15 and pts[:,2].min()>.36) or (np.abs(pts[:,0]).min()>.28 and pts[:,2].min()>.5):wingPart.add(i)  # membranes + wrist knobs
print('wing parts',[len(parts[i]) for i in wingPart])
BODY_PART=max(range(len(parts)),key=lambda i:len(parts[i]))
PART_TOP=[float(P[m][:,2].max()) for m in parts]

def centroid(mask):return V(P[mask].mean(0).tolist())
# Paw columns: low vertices per quarter.
def paw(sx,front):
    m=(P[:,2]<.10)&(np.sign(P[:,0])==sx)&((P[:,1]<-.02) if front else (P[:,1]>.02))&(np.abs(P[:,0])>.06)
    c=centroid(m);return c
pawLF,pawRF,pawLH,pawRH=paw(1,True),paw(-1,True),paw(1,False),paw(-1,False)
print('paws',[tuple(round(x,3) for x in p) for p in (pawLF,pawRF,pawLH,pawRH)])

B={}  # name -> (head, tail, parent)
def bone(name,head,tail,parent=None):B[name]=(V(head),V(tail),parent)
# Spine: hips -> torso -> chest -> neck -> head
bone('tripo::Root',(0,.02,.30),(0,.02,.36))
bone('tripo::Spine_0',(0,.10,.30),(0,.0,.32),'tripo::Root')
bone('tripo::Spine_1',(0,.0,.32),(0,-.10,.34),'tripo::Spine_0')
bone('bone_8',(0,-.10,.34),(0,-.17,.40),'tripo::Spine_1')
bone('tripo::Head_0',(0,-.17,.40),(0,-.21,.46),'bone_8')
bone('tripo::Head_1',(0,-.21,.46),(0,-.27,.52),'tripo::Head_0')
bone('tripo::Head_2',(0,-.27,.52),(0,-.42,.56),'tripo::Head_1')
bone('Muzzle_FireSocket',(0,-.47,.50),(0,-.52,.50),'tripo::Head_2')
bone('sprout',(0,-.22,.74),(0,-.24,.84),'tripo::Head_2')
# Tail curls up at the tip.
bone('bone_2',(0,.12,.28),(0,.24,.25),'tripo::Spine_0')
bone('tripo::Tail_0',(0,.24,.25),(0,.33,.24),'bone_2')
bone('tripo::Tail_1',(0,.33,.24),(0,.40,.26),'tripo::Tail_0')
bone('tripo::Tail_2',(0,.40,.26),(0,.46,.31),'tripo::Tail_1')
bone('tripo::Tail_3',(0,.46,.31),(.02,.50,.37),'tripo::Tail_2')
# Front legs: shoulder blade on the chest, then upper arm, forearm, paw.
for s,side,scap in [(1,'Left','bone_16'),(-1,'Right','bone_12')]:
    p=pawLF if s>0 else pawRF
    sh=V((s*.13,-.12,.30));el=V((p.x*.95,p.y+.04,.17));wr=V((p.x,p.y-.01,.065))
    bone(scap,(s*.05,-.11,.34),sh,'bone_8')
    bone(f'tripo::0_{side}_Limb_0',sh,el,scap)
    bone(f'tripo::0_{side}_Limb_1',el,wr,f'tripo::0_{side}_Limb_0')
    bone(f'tripo::0_{side}_Limb_2',wr,(p.x,p.y-.09,.03),f'tripo::0_{side}_Limb_1')
# Hind legs: thigh, shin, hock, foot.
for s,side in [(1,'Left'),(-1,'Right')]:
    p=pawLH if s>0 else pawRH
    hip=V((s*.14,.10,.28));kn=V((p.x*.95,p.y-.05,.17));hk=V((p.x,p.y+.0,.09));ft=V((p.x,p.y-.02,.04))
    bone(f'tripo::1_{side}_Limb_0',hip,kn,'tripo::Spine_0')
    bone(f'tripo::1_{side}_Limb_1',kn,hk,f'tripo::1_{side}_Limb_0')
    bone(f'tripo::1_{side}_Limb_2',hk,ft,f'tripo::1_{side}_Limb_1')
    bone(f'tripo::1_{side}_Limb_3',ft,(p.x,p.y-.09,.02),f'tripo::1_{side}_Limb_2')
# Wings (same numbering as the elder: left 29-36, right 20-28): shoulder, elbow, wrist + two fingers.
def wing(s,ids):
    sh,el,wr,f1,f1t,f2,f2t=ids
    root=V((s*.17,-.02,.46));elb=V((s*.27,.03,.56));wri=V((s*.36,.09,.61))
    bone(sh,root,elb,'bone_8');bone(el,elb,wri,sh);bone(wr,wri,(s*.42,.13,.62),el)
    bone(f1,(s*.42,.13,.62),(s*.50,.20,.58),wr);bone(f1t,(s*.50,.20,.58),(s*.52,.23,.50),f1)
    bone(f2,wri,(s*.40,.18,.48),wr);bone(f2t,(s*.40,.18,.48),(s*.38,.22,.42),f2)
wing(1,['bone_29','bone_30','bone_31','bone_32','bone_33','bone_34','bone_35'])
wing(-1,['bone_20','bone_21','bone_22','bone_23','bone_24','bone_25','bone_26'])

arm_data=bpy.data.armatures.new('BabyRig');arm=bpy.data.objects.new('Armature',arm_data);bpy.context.scene.collection.objects.link(arm)
bpy.context.view_layer.objects.active=arm;bpy.ops.object.mode_set(mode='EDIT')
eb=arm_data.edit_bones
for name,(h,t,p) in B.items():
    b=eb.new(name);b.head=h;b.tail=t
for name,(h,t,p) in B.items():
    if p:eb[name].parent=eb[p];eb[name].use_connect=False
for nd in ['Muzzle_FireSocket','tripo::Root']:eb[nd].use_deform=False
bpy.ops.object.mode_set(mode='OBJECT')
# Bind with automatic (heat) weights.
bpy.ops.object.select_all(action='DESELECT');mesh.select_set(True);arm.select_set(True);bpy.context.view_layer.objects.active=arm
bpy.ops.object.parent_set(type='ARMATURE_AUTO')
# --- clean up the automatic weights ---
vg={g.name:g for g in mesh.vertex_groups}
deform=[n for n in B if n not in ('Muzzle_FireSocket','tripo::Root')]
for n in deform:
    if n not in vg:vg[n]=mesh.vertex_groups.new(name=n)
wingBones=[n for n in deform if n.startswith('bone_') and n not in ('bone_8','bone_2','bone_12','bone_16')]
def seg_dist(p,h,t):
    d=t-h;u=max(0,min(1,(p-h).dot(d)/max(1e-9,d.dot(d))));return (h+d*u-p).length
arm_mw=arm.matrix_world
segs={n:(B[n][0],B[n][1]) for n in deform}
PAWZ=[(pawLF,'tripo::0_Left_Limb_2'),(pawRF,'tripo::0_Right_Limb_2'),(pawLH,'tripo::1_Left_Limb_3'),(pawRH,'tripo::1_Right_Limb_3')]
def pawZone(co):
    best=(0,None)
    for c,foot in PAWZ:
        d=math.hypot(co.x-c.x,co.y-c.y)
        m=max(0,min(1,(.175-d)/.045))*max(0,min(1,(.16-co.z)/.05))
        if m>best[0]:best=(m,foot)
    return best
for v in mesh.data.vertices:
    co=v.co
    w={mesh.vertex_groups[g.group].name:g.weight for g in v.groups}
    # The sprout is only the little plant on top of the head.
    if 'sprout' in w and not (co.z>.70 and abs(co.x)<.12 and -.34<co.y<-.10):
        w['tripo::Head_2']=w.get('tripo::Head_2',0)+w.pop('sprout')
    # Wing membranes follow only wing bones; body vertices never follow wing bones.
    # Leg bones only move the stubby leg columns (low and off-centre), not the round belly/chest.
    legMask=max(0,min(1,(.25-co.z)/.09))*max(0,min(1,(abs(co.x)-.05)/.06))
    scapMask=max(0,min(1,(.36-co.z)/.08))*max(0,min(1,(abs(co.x)-.04)/.06))
    lowPart=part[v.index]!=BODY_PART and PART_TOP[part[v.index]]<.2   # claws are separate little pieces
    pm,pawBone=pawZone(co) if (part[v.index]==BODY_PART or lowPart) else (0,None)
    if lowPart and pawBone:pm=1.0
    legMask=max(legMask,pm)
    if part[v.index]!=BODY_PART and not lowPart:legMask=scapMask=0   # flowers, leaves, moss: rigid with the body
    if part[v.index]!=BODY_PART and part[v.index] not in wingPart and not lowPart and PART_TOP[part[v.index]]<.56:
        w={'bone_8':.75,'tripo::Spine_1':.25} if co.y>-.12 else {'bone_8':1.0}   # shoulder moss rides on the chest
    for k in list(w):
        if 'Limb' in k:w[k]*=legMask
        elif k in ('bone_12','bone_16'):w[k]*=scapMask
    if pm>0:   # paw soles follow their leg completely, never the body
        legSum=sum(x for k,x in w.items() if 'Limb' in k)
        if legSum<pm:w[pawBone]=w.get(pawBone,0)+(pm-legSum)
        for k in list(w):
            if 'Limb' not in k:w[k]*=(1-pm)
    # Torso: hand the belly back to the spine by position along the body.
    lost=1-sum(w.values())
    if lost>.05 and not inWing and abs(co.x)<.36 and co.z>=.40 and -.25<co.y<.25:
        w['bone_8']=w.get('bone_8',0)+lost;lost=0
    if lost>.05 and abs(co.x)<.30 and co.z<.55 and -.22<co.y<.22:
        sp='tripo::Spine_0' if co.y>.05 else ('tripo::Spine_1' if co.y>-.08 else 'bone_8')
        w[sp]=w.get(sp,0)+lost
    inWing=part[v.index] in wingPart
    if inWing:w={k:x for k,x in w.items() if k in wingBones}
    else:w={k:x for k,x in w.items() if k not in wingBones}
    if sum(w.values())<1e-3:
        cands=wingBones if inWing else [n for n in deform if n not in wingBones and n!='sprout']
        best=min(cands,key=lambda n:seg_dist(co,*segs[n]));w={best:1.0}
    # The head is a round ball with almost no neck: it moves as one rigid piece on Head_2
    # (horns, eyes and teeth included). Only a thin band blends it into the chest.
    if not inWing:
        hz=max(0,min(1,(co.z-.34)/.08))*max(0,min(1,(-.06-co.y)/.08))
        if part[v.index]!=BODY_PART and PART_TOP[part[v.index]]>=.56 and co.y<-.12:hz=1.0   # eyes, horn pieces
        if hz>0:
            body={k:x for k,x in w.items() if k not in ('tripo::Head_0','tripo::Head_1','tripo::Head_2','sprout')}
            tot=sum(body.values()) or 1
            w={k:x/tot*(1-hz) for k,x in body.items()} if body else ({'bone_8':1-hz} if hz<1 else {})
            if 'sprout' in {mesh.vertex_groups[g.group].name for g in v.groups} and co.z>.70 and abs(co.x)<.12:
                w['sprout']=hz
            else:w['tripo::Head_2']=w.get('tripo::Head_2',0)+hz
        else:
            for k in ('tripo::Head_0','tripo::Head_1','tripo::Head_2'):w.pop(k,None)   # no neck weights on the chest plate
            if not w:w={'bone_8':1.0}
    if v.index in toe_vertex_bone:continue   # toes copy the paw's weights below
    top=sorted(w.items(),key=lambda kv:-kv[1])[:4];tot=sum(x for _,x in top)
    for g in list(v.groups):mesh.vertex_groups[g.group].remove([v.index])
    for k,x in top:vg[k].add([v.index],x/tot,'REPLACE')
# New toes copy the weights of the nearest paw vertex, so they bend exactly with the paw.
from mathutils.kdtree import KDTree
kd=KDTree(len(mesh.data.vertices))
for v in mesh.data.vertices:
    if v.index not in toe_vertex_bone and v.co.z<.12:kd.insert(v.co,v.index)
kd.balance()
for vi in toe_vertex_bone:
    v=mesh.data.vertices[vi]
    _,src_i,_=kd.find(v.co)
    src=mesh.data.vertices[src_i]
    for g in list(v.groups):mesh.vertex_groups[g.group].remove([vi])
    for g in src.groups:
        if g.weight>1e-4:mesh.vertex_groups[g.group].add([vi],g.weight,'REPLACE')
empty=[vg.name for vg in mesh.vertex_groups if not any(vg.index in [g.group for g in v.groups] for v in mesh.data.vertices[:1])]
counts={vg.name:0 for vg in mesh.vertex_groups}
for v in mesh.data.vertices:
    for g in v.groups:
        if g.weight>.05:counts[mesh.vertex_groups[g.group].name]+=1
print('WEIGHTS',sorted(counts.items(),key=lambda x:x[0]))
unweighted=sum(1 for v in mesh.data.vertices if not any(g.weight>1e-3 for g in v.groups))
print('UNWEIGHTED',unweighted)
bpy.ops.export_scene.gltf(filepath=dst,export_format='GLB',use_selection=False,export_animations=False,export_skins=True,export_yup=True,export_apply=False,export_morph=False)
print('EXPORTED',dst,os.path.getsize(dst))
# --- quick pose test renders ---
sc=bpy.context.scene;sc.render.engine='BLENDER_WORKBENCH';sh=sc.display.shading;sh.light='STUDIO';sh.color_type='TEXTURE'
sc.render.resolution_x=sc.render.resolution_y=480
cam=bpy.data.objects.new('cam',bpy.data.cameras.new('cam'));sc.collection.objects.link(cam);sc.camera=cam;cam.data.type='ORTHO';cam.data.ortho_scale=1.25
def shot(name,d,up='Y'):
    v=V(d).normalized();cam.location=V((0,0,.4))+v*3;cam.rotation_euler=(V((0,0,.4))-cam.location).to_track_quat('-Z',up).to_euler()
    sc.render.filepath=os.path.join(prev,name+'.png');bpy.ops.render.render(write_still=True)
pb=arm.pose.bones
def rot(n,x=0,y=0,z=0):
    # rotate about the bone head, in the armature's (= dragon's) axes
    b=pb[n];h=b.head.copy();R=(mathutils.Matrix.Rotation(math.radians(z),4,'Z')@mathutils.Matrix.Rotation(math.radians(y),4,'Y')@mathutils.Matrix.Rotation(math.radians(x),4,'X'))
    b.matrix=mathutils.Matrix.Translation(h)@R@mathutils.Matrix.Translation(-h)@b.matrix;bpy.context.view_layer.update()
shot('rest_side',(1,0,.2));shot('rest_front',(0,-1,.2))
cam.data.ortho_scale=.5
def shotAt(name,target,d):
    v=V(d).normalized();cam.location=V(target)+v*3;cam.rotation_euler=(V(target)-cam.location).to_track_quat('-Z','Y').to_euler()
    sc.render.filepath=os.path.join(prev,name+'.png');bpy.ops.render.render(write_still=True)
shotAt('toes_front',(0,-.25,.08),(0,-1,.35));shotAt('toes_hind',(.2,.1,.06),(1,-.6,.5));shotAt('toes_low',(0,-.05,.05),(.6,-1,.15))
cam.data.ortho_scale=1.25
# walk-ish: legs swing, head turns, tail sways, wings flap up
rot('tripo::0_Left_Limb_0',30);rot('tripo::0_Right_Limb_0',-30);rot('tripo::1_Left_Limb_0',-30);rot('tripo::1_Right_Limb_0',30)
rot('tripo::0_Left_Limb_1',-25);rot('tripo::1_Right_Limb_1',35)
rot('tripo::Head_1',0,0,25);rot('tripo::Head_2',-15);rot('tripo::Tail_0',0,0,20);rot('tripo::Tail_1',0,0,20);rot('tripo::Tail_2',0,0,20)
rot('bone_29',0,-35,0);rot('bone_20',0,35,0);rot('bone_30',0,-20,0);rot('bone_21',0,20,0);rot('sprout',25)
bpy.context.view_layer.update()
shot('pose_side',(1,0,.2));shot('pose_front',(0,-1,.2));shot('pose_q',(1,-1,.6))
rot('tripo::0_Right_Limb_0',-45);rot('tripo::0_Right_Limb_1',40);rot('tripo::1_Left_Limb_0',45);rot('tripo::1_Left_Limb_1',-40)
shot('lift_side',(-1,0,.1));shot('lift_low',(-.6,-1,-.25))
for n in pb:n.matrix_basis.identity()
bpy.context.view_layer.update()
rot('tripo::Head_0',-12);rot('tripo::Head_1',-12);rot('tripo::Head_2',-15)
shot('roar_front',(0,-1,.15));shot('roar_side',(1,0,.1))
