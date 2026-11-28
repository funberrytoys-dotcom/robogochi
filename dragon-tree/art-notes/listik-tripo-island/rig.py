"""Build the island actor from the delivered Tripo FBX, in its original coordinates."""
from pathlib import Path
from math import sin, cos, exp, pi, radians, hypot
from heapq import heappush, heappop
import bpy
import numpy as np
from mathutils import Vector, Quaternion, Matrix
from mathutils.bvhtree import BVHTree

D=Path(__file__).resolve().parent
OUT=D.parents[1]/'island'
V=Vector
TAU=2*pi
def smooth(a,b,x):
    k=min(1,max(0,(x-a)/(b-a)))
    return k*k*(3-2*k)
def blend(a,b,t):return (1-t)*a+t*b
def rgb(h):
    u=np.array([int(h[i:i+2],16)/255 for i in (0,2,4)])
    return np.where(u<=.04045,u/12.92,((u+.055)/1.055)**2.4)
olive,leaf,dark,cream,rose,tip,gold,ink=[rgb(h) for h in ('92B552','759C48','4A733F','F2DEA5','EC9286','F3A499','F2BC55','52341F')]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.fbx(filepath=str(next(D.glob('*.fbx'))))
obj=next(o for o in bpy.context.scene.objects if o.type=='MESH')
mesh=obj.data;mesh.transform(obj.matrix_world);obj.matrix_world=Matrix.Identity(4)
obj.name='Listik · Tripo original topology'
vs=np.array([v.co[:] for v in mesh.vertices]);orig=vs.copy()
adj=[[] for _ in vs]
for edge in mesh.edges:
    a,b=edge.vertices;adj[a].append(b);adj[b].append(a)

# Relax the raised shelf around the rump, leaving the tail bud and dorsal
# scales untouched. Weights go to zero before the legs and wing sockets.
mask=[]
for x,y,z in vs:
    k=smooth(.026,.085,y)*(1-smooth(.205,.29,y))*smooth(.157,.201,z)*(1-smooth(.260,.306,z))
    mask.append(k)
mask=np.array(mask)
for _ in range(24):
    mean=np.array([vs[nb].mean(0) for nb in adj])
    vs+=.43*mask[:,None]*(mean-vs)
vs[:,2]-=.012*mask
for v,co in zip(mesh.vertices,vs):v.co=co
mesh.update()

# Separate distal wing surfaces by mesh connectivity. Geodesic distance
# assigns their fused proximal area without giving a cheek leaf a wing weight.
wing_id=np.full(len(vs),-1)
roots={};tips={}
for side,sg in enumerate((-1,1)):
    x,y,z=vs.T
    mask=(sg*x>.120)&(y>-.151)&(y<.17)&(z>.279)&(z<.495)
    left=set(np.flatnonzero(mask));cs=[]
    while left:
        i=left.pop();group=[i];q=[i]
        while q:
            for j in adj[q.pop()]:
                if j in left:left.remove(j);group.append(j);q.append(j)
        if len(group)>100:cs.append(group)
    assert len(cs)==2,(sg,[len(c) for c in cs])
    allowed=(sg*x>.060)&(y>-.151)&(y<.17)&(z>.279)&(z<.495)
    dist={};heap=[]
    for blade,group in enumerate(sorted(cs,key=lambda c:vs[c,1].mean())):
        wid=side*2+blade
        roots[wid]=V((sg*.075,-.112+.038*blade,.290))
        tips[wid]=V(vs[sorted(group,key=lambda i:sg*vs[i,0]+vs[i,2]*.4)[-1]])
        for i in group:dist[i]=0;heappush(heap,(0,i,wid))
    while heap:
        d,i,wid=heappop(heap)
        if d>dist.get(i,9):continue
        wing_id[i]=wid
        for j in adj[i]:
            if not allowed[j]:continue
            nd=d+np.linalg.norm(vs[i]-vs[j])
            if nd<dist.get(j,9):dist[j]=nd;heappush(heap,(nd,j,wid))

bones={}
def joint(n,a,b,parent=None):
    bones[n]=(V(a),V(b),parent);return n
joint('Root',(0,.035,.14),(0,.035,.20))
joint('Pelvis',(0,.044,.197),(0,-.040,.211),'Root')
joint('Chest',(0,-.040,.211),(0,-.213,.239),'Pelvis')
joint('Neck',(0,-.213,.239),(0,-.251,.374),'Chest')
joint('Head',(0,-.251,.374),(0,-.399,.49),'Neck')
joint('Jaw',(0,-.305,.431),(0,-.482,.397),'Head')
tailpts=[(0,.05,.188),(0,.115,.186),(0,.20,.188),(0,.272,.208),(0,.339,.237),(0,.392,.299),(0,.422,.381),(0,.431,.468),(0,.421,.561)]
for i in range(8):joint('Tail.'+str(i),tailpts[i],tailpts[i+1],('Tail.'+str(i-1)) if i else 'Pelvis')
for wid,root in roots.items():
    name='Wing.'+['L.Fore','L.Hind','R.Fore','R.Hind'][wid]
    middle=root.lerp(tips[wid],.56)
    joint(name,root,middle,'Chest');joint(name+'.Tip',middle,tips[wid],name)
legpaths={}
for sg,side in [(-1,'L'),(1,'R')]:
    for hind in (False,True):
        label=('Hind.' if hind else 'Fore.')+side
        coords=[(sg*.094,.028,.201),(sg*.132,.017,.115),(sg*.146,.091,.051),(sg*.149,.070,.015)] if hind else [(sg*.083,-.204,.236),(sg*.116,-.180,.143),(sg*.112,-.246,.054),(sg*.111,-.274,.016)]
        legpaths[label]=list(map(V,coords))
        for i,n in enumerate(['Upper','Shin','Foot']):
            joint(label+'.'+n,coords[i],coords[i+1],label+'.'+['Upper','Shin'][i-1] if i else ('Pelvis' if hind else 'Chest'))
armdata=bpy.data.armatures.new('Four wing skeleton');rig=bpy.data.objects.new('Listik · rig',armdata);bpy.context.collection.objects.link(rig)
bpy.context.view_layer.objects.active=rig;rig.select_set(True);armdata.display_type='STICK';rig.show_in_front=True
bpy.ops.object.mode_set(mode='EDIT')
for n,(a,b,p) in bones.items():
    e=armdata.edit_bones.new(n);e.head=a;e.tail=b
    if p:e.parent=armdata.edit_bones[p]
bpy.ops.object.mode_set(mode='OBJECT')

def linear_pair(a,b,t):return {a:1-t,b:t}
def paint_material(name):
    m=bpy.data.materials.new(name);m.use_nodes=True
    tree=m.node_tree;bs=tree.nodes.get('Principled BSDF');bs.inputs['Roughness'].default_value=.88
    bs.inputs['Specular IOR Level'].default_value=.16
    c=tree.nodes.new('ShaderNodeVertexColor');c.layer_name='Pigment';tree.links.new(c.outputs[0],bs.inputs['Base Color'])
    return m
paint=paint_material('Leaf pigment');mesh.materials.clear();mesh.materials.append(paint)
groups={n:obj.vertex_groups.new(name=n) for n in bones}
def bind(o):
    o.parent=rig;m=o.modifiers.new('Skin','ARMATURE');m.object=rig
bind(obj)
def color_weights(i):
    x,y,z=vs[i];ax=abs(x);sg=1 if x>0 else -1
    base=linear_pair('Pelvis','Chest',1-smooth(-.14,.065,y))
    tone=blend(olive,leaf,.18+.27*smooth(.18,.40,z))
    def colored_belly(u,h):
        # Soft transverse ventral plates on the cream part only.
        band=(.5+.5*cos(u*TAU))**11
        return blend(cream,rgb('D6BB80'),band*.46*h)
    if wing_id[i]>=0:
        idx=wing_id[i];start=roots[idx];vec=tips[idx]-start
        t=max(0,min(1,(V(vs[i])-start).dot(vec)/vec.length_squared))
        n='Wing.'+['L.Fore','L.Hind','R.Fore','R.Hind'][idx]
        start_w=smooth(.068,.122,ax)*smooth(.278,.310,z)
        flex=smooth(.35,.77,t)
        base={'Chest':1-start_w,n:start_w*(1-flex),n+'.Tip':start_w*flex}
        wing=blend(leaf,olive,.35+.5*t)
        underside=1-smooth(-.38,.18,mesh.vertices[i].normal.z)
        rose_edge=smooth(.31,.83,t)*(.20+.80*underside)*(1 if idx%2 else .64)
        return blend(wing,rose,rose_edge),base
    if y>.07 and z>.101:
        pt=V(vs[i]);best=(9,0,0)
        for j in range(8):
            a=V(tailpts[j]);v=V(tailpts[j+1])-a;t=max(0,min(1,(pt-a).dot(v)/v.length_squared))
            err=(pt-a-t*v).length
            if err<best[0]:best=(err,j,t)
        _,j,t=best;k=smooth(.066,.153,y)*(1-smooth(.066,.122,ax)*(1-smooth(.10,.20,z)))
        if k>.001:
            first='Tail.'+str(j);second='Tail.'+str(min(7,j+1))
            base={'Pelvis':1-k,first:k*(1-t)}
            base[second]=base.get(second,0)+k*t
        center=blend(tailpts[j][2],tailpts[j+1][2],t)
        tone=blend(leaf,cream,(1-smooth(-.065,-.037,z-center))*.96)
        tone=blend(tone,dark,smooth(.014,.044,z-center)*.85)
        if y>.337 and z>.414:
            tone=blend(leaf,rose,smooth(.423,.536,z))
        else:
            for cy,cz,wy in [(.162,.267,.042),(.346,.325,.033)]:
                if abs(y-cy)<wy:tone=blend(tone,rose,smooth(cz-.008,cz+.016,z)*smooth(wy,0,abs(y-cy)))
    if y<-.118 and z>.225:
        neck=smooth(.218,.30,z);hd=smooth(.33,.40,z)
        base={'Chest':1-neck,'Neck':neck*(1-hd),'Head':neck*hd}
        throat=1-smooth(.052,.095,ax)
        if z<.385:tone=blend(leaf,colored_belly((z-.16)*24,.8),throat*(1-smooth(-.324,-.225,y)))
        else:
            tone=blend(olive,cream,(1-smooth(.403,.431,z))*(1-smooth(-.330,-.268,y)))
            # Streamlined dark-green cheek foliage.
            mane=smooth(-.367,-.285,y)*smooth(.073,.139,ax)
            tone=blend(tone,blend(rgb('385D39'),leaf,.52*smooth(.435,.642,z)),mane)
            horn=(1-smooth(-.312,-.275,y))*smooth(.618,.653,z)
            tone=blend(tone,rose,horn)
            jaw=(1-smooth(-.409,-.303,y))*(1-smooth(.397,.428,z))*hd
            if jaw>0:base['Head']*=1-jaw;base['Jaw']=jaw
    if y<=.10 and z<.32:
        # Cream extends along the chest and belly, with broad soft bands.
        cream_amount=(1-smooth(.049,.088,ax))*(1-smooth(.16,.23,z))
        front=(1-smooth(-.329,-.245,y))*(1-smooth(.054,.104,ax))*smooth(.13,.22,z)
        tone=blend(tone,colored_belly(z*25-y*3,1),max(cream_amount,front))
        if z>.235 and y>-.187:tone=blend(tone,dark,smooth(.24,.277,z)*.85)
        if -.214<y<-.079:tone=blend(tone,rose,smooth(.312,.341,z)*(1-smooth(.048,.078,ax)))
    # Four independent limb chains; an inward falloff leaves the belly on the spine.
    if z<.237 and -.349<y<.159:
        hind=y>-.084;n=('Hind.' if hind else 'Fore.')+('R' if sg==1 else 'L')
        leg=(1-smooth(.107,.231 if not hind else .211,z))*(.12+.88*smooth(.050,.100,ax))
        if z<.105:leg=1
        if y>.09:leg*=1-smooth(.097,.149,z)
        if leg:
            base={k:v*(1-leg) for k,v in base.items()};foot=1-smooth(.028,.072,z);upper=smooth(.092,.166,z)
            base.update({n+'.Upper':leg*upper,n+'.Shin':leg*(1-foot)*(1-upper),n+'.Foot':leg*foot})
            tone=blend(tone,leaf,leg*.98)
            frontedge=(.048 if hind else -.282)
            toe=(1-smooth(.030,.044,z))*(1-smooth(frontedge,frontedge+.039,y))
            tone=blend(tone,rose,toe)
    return tone,base
col=mesh.color_attributes.new(name='Pigment',type='FLOAT_COLOR',domain='POINT')
colors=[]
for i in range(len(vs)):
    c,w=color_weights(i);colors.extend((*c,1))
    w=sorted(((k,v) for k,v in w.items() if v>.00001),key=lambda p:-p[1])[:4];total=sum(v for _,v in w)
    for n,a in w:groups[n].add([i],a/total,'REPLACE')
mesh.color_attributes['Pigment'].data.foreach_set('color',colors)
for p in mesh.polygons:p.use_smooth=True;p.material_index=0

# Painted surface details use the actual FBX surface as the projection target.
bvh=BVHTree.FromPolygons(vs,[p.vertices[:] for p in mesh.polygons])
def front(x,z):
    hit=bvh.ray_cast(V((x,-.65,z)),V((0,1,0)))[0]
    if hit is None:return V((x,-.30,z))
    return hit
def detail(name,verts,faces,cols,weights):
    m=bpy.data.meshes.new(name);m.from_pydata(verts,[],faces);m.update()
    o=bpy.data.objects.new(name,m);bpy.context.collection.objects.link(o);m.materials.append(paint)
    for p in m.polygons:p.use_smooth=True
    collect={}
    for i,w in enumerate(weights):
        for n,a in w.items():
            if n not in collect:collect[n]=o.vertex_groups.new(name=n)
            if a>0:collect[n].add([i],a,'REPLACE')
    attr=m.color_attributes.new(name='Pigment',type='FLOAT_COLOR',domain='POINT')
    attr.data.foreach_set('color',[v for c in cols for v in (*c,1)])
    bind(o);return o
for sg in (-1,1):
    verts=[];cols=[];faces=[];closed=[]
    normal=V((sg*.83,-.55,.04)).normalized()
    tangent=V((sg*.55,.83,0)).normalized()
    center=front(sg*.087,.498)
    def orbit(u,v):
        target=center+tangent*(.067*u)+V((0,0,.040*v*(1-.13*u*u)+.010*u))
        point=bvh.ray_cast(target+normal*.16,-normal)[0]
        return (point if point is not None else target)+normal*.0021
    for j in range(30):
        r=max(.0001,j/29)
        for k in range(80):
            angle=k*TAU/80;u=r*cos(angle);v=r*sin(angle)
            verts.append(orbit(u,v))
            ix=(u+.18)/.77;iy=(v-.01)/.92
            rc=hypot(ix,iy);c=blend(gold,rgb('CE913D'),smooth(-.69,.72,iy)*.46)
            c=blend(c,ink,1-smooth(.67,.74,hypot(ix,iy-.06)))
            c=blend(c,rgb('FFE7A9'),smooth(.96,1.05,rc))
            c=blend(c,ink,smooth(.86,1,r)*(.42+.55*max(0,sin(angle))))
            c=blend(c,rgb('FFF7DB'),1-smooth(.12,.175,hypot(u+.27,v-.31)))
            cols.append(c)
            closed.append(orbit(u,v*.045))
    for j in range(29):
        for k in range(80):
            a=j*80+k;b=j*80+(k+1)%80;faces.append((a,a+80,b+80,b) if sg==1 else (a,b,b+80,a+80))
    eye=detail('Amber eye '+str(sg),verts,faces,cols,[{'Head':1}]*len(verts))
    eye.shape_key_add(name='Basis');blink=eye.shape_key_add(name='Blink')
    for v,p in zip(blink.data,closed):v.co=p
verts=[];cols=[];faces=[];weights=[]
for k in range(57):
    u=(k-28)/28;x=u*.071;edge=max(0,1-u*u)**.73
    z=.407+.007*u*u+.002*cos(pi*u*2)
    for j in range(7):
        t=j/6;p=front(x,z+.0013*(1-2*t)*edge)+V((0,-.0022,0))
        verts.append(p);cols.append(blend(rgb('744136'),rgb('C57776'),smooth(.65,1,t)*edge))
        weights.append(linear_pair('Head','Jaw',t*edge))
    if k:
        for j in range(6):
            a=(k-1)*7+j;faces.append((a,a+1,a+8,a+7))
detail('Smile and inner mouth',verts,faces,cols,weights)

scene=bpy.context.scene;scene.render.fps=60
clips={'Idle':150,'Walk':48,'Yawn':114,'Takeoff':42,'Flight':60,'Land':42,'Held':84,'Growl':62,'Bite':33,'Pet':82}
rig.animation_data_create()
for clip,length in clips.items():
    action=bpy.data.actions.new(clip);rig.animation_data.action=action
    for frame in sorted({1,length+1,*range(1,length+2,1 if clip in ('Flight','Land','Takeoff') else 3)}):
        t=(frame-1)/length;w=sin(TAU*t);lift=sin(pi*t)**2
        f=smooth(.20,.82,t) if clip=='Takeoff' else 1-smooth(.14,.78,t) if clip=='Land' else float(clip=='Flight')
        held=clip=='Held';walk=clip=='Walk'
        for p in rig.pose.bones:
            n=p.name;rx=ry=rz=0
            if n=='Root':
                z=(-.027*sin(pi*t*2) if clip=='Takeoff' else -.017*lift if clip=='Land' else .006*cos(TAU*t*2) if walk else 0)
                p.location=p.bone.matrix_local.to_quaternion().inverted()@V((0,0,z));p.keyframe_insert('location',frame=frame)
                rx=-6*f-12*held
            if n=='Chest':rx=1.2*w+2*f
            if n=='Neck':rx=-2*w-15*lift*(clip=='Yawn')+7*lift*(clip=='Bite');rz=5*w*(clip=='Pet')
            if n=='Head':rx=-1.5*w-8*lift*(clip=='Yawn')+13*lift*(clip=='Bite');rz=2*w+9*w*(clip=='Pet')+3*sin(6*pi*t)*lift*(clip=='Growl')
            if n=='Jaw':rx=3.5*(1+sin(TAU*t*2))*lift*(clip=='Growl')+32*lift*(clip=='Yawn')+26*sin(pi*t)**5*(clip=='Bite')
            if n.startswith('Tail.'):
                i=int(n[-1]);rz=(3.7+2*(walk or held))*sin(TAU*t-i*.45);rx=(2.5+f)*cos(TAU*t-i*.5)-6*held
            if n.startswith('Wing.'):
                side=-1 if '.L.' in n else 1
                phase=(0 if '.Fore' in n else 1.77)+(.62 if n.endswith('Tip') else 0)
                beats=10 if clip=='Flight' else 7
                ry=side*((1.8+.8*held)*sin(TAU*t-phase)+f*(12+ (11 if n.endswith('Tip') else 34)*sin(TAU*beats*t-phase)))
                rz=side*f*8*cos(TAU*beats*t-phase)
            if n.startswith(('Fore.','Hind.')):
                hind=n.startswith('Hind.');left='.L.' in n
                phase=TAU*t+(pi if left^hind else 0);swing=sin(phase)*walk
                if n.endswith('Upper'):rx=22*swing+(21 if hind else -24)*f+(16 if hind else -9)*held
                if n.endswith('Shin'):rx=-16*max(0,swing)+(39 if hind else 44)*f+24*held
                if n.endswith('Foot'):rx=12*max(0,swing)-24*f-18*held
            orient=p.bone.matrix_local.to_quaternion()
            rot=Quaternion((0,0,1),radians(rz))@Quaternion((0,1,0),radians(ry))@Quaternion((1,0,0),radians(rx))
            p.rotation_mode='QUATERNION';p.rotation_quaternion=orient.inverted()@rot@orient
            p.keyframe_insert('rotation_quaternion',frame=frame)
    track=rig.animation_data.nla_tracks.new();track.name=clip;track.strips.new(clip,1,action);track.mute=True
rig.animation_data.action=bpy.data.actions['Idle'];scene.frame_set(1);scene.frame_end=151
bpy.context.preferences.filepaths.save_version=0
for a in bpy.context.screen.areas:
    if a.type=='VIEW_3D':
        a.spaces.active.shading.color_type='VERTEX';a.spaces.active.region_3d.view_distance=1.8;a.spaces.active.region_3d.view_location=(0,0,.31)
bpy.ops.wm.save_as_mainfile(filepath=str(D/'Листик — четыре крыла.blend'),compress=True)
rig.animation_data.action=None
for track in rig.animation_data.nla_tracks:track.mute=False
bpy.ops.export_scene.gltf(filepath=str(OUT/'listik.glb'),export_format='GLB',export_animation_mode='NLA_TRACKS',export_force_sampling=True,export_skins=True,export_morph=True)
