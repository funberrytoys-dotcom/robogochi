"""Blender 4.4. Author the seated leaf dragon from 01-leaf-adult.jpg."""
import bpy
import math
import sys
from pathlib import Path
from mathutils import Vector, Quaternion
from math import sin,cos,pi,exp

O=Path(__file__).resolve().parent
V=Vector
TAU=2*pi
bpy.ops.wm.read_factory_settings(use_empty=True)
scene=bpy.context.scene
def color(value):
    rgb=[int(value[i:i+2],16)/255 for i in (0,2,4)]
    return tuple(x/12.92 if x<=.04045 else ((x+.055)/1.055)**2.4 for x in rgb)
def lerp(a,b,t): return tuple(x+(y-x)*t for x,y in zip(a,b))
def smooth(a,b,t):
    t=max(0,min(1,(t-a)/(b-a)));return t*t*(3-2*t)
green=color('35884D'); grass=color('529B54'); deep=color('287A46')
lime=color('A9C675'); cream=color('E8DDB6'); coral=color('F08295'); pink=color('EB8297'); rose=color('CB697F')

def material(name,tint,rough=.48,vertex=False):
    m=bpy.data.materials.new(name);m.diffuse_color=(*tint,1);m.use_nodes=True
    nodes=m.node_tree.nodes; shader=nodes.get('Principled BSDF')
    shader.inputs['Base Color'].default_value=(*tint,1)
    shader.inputs['Roughness'].default_value=rough;shader.inputs['Specular IOR Level'].default_value=.35
    if vertex:
        c=nodes.new('ShaderNodeVertexColor');c.layer_name='Pigment'
        m.node_tree.links.new(c.outputs['Color'],shader.inputs['Base Color'])
    return m
skin=material('Hand-painted botanical gradients',green,.49,True)
gloss=material('Glossy iris gradients',color('A46432'),.24,True)
eye_shader=gloss.node_tree.nodes.get('Principled BSDF')
eye_shader.inputs['Roughness'].default_value=.31
eye_shader.inputs['Specular IOR Level'].default_value=.15
ivory=material('Ivory sclera',color('FFEFCE'),.26)
dark=material('Warm eyelid',color('452C23'),.49)
black=material('Pupil',color('291A15'),.19)
shine=material('Eye catchlight',color('FFFCF0'),.15)
smile=material('Smile and nostrils',color('77623E'),.57)
toe=material('Petal claws',color('EA969E'),.48)
objects=[]; bones={}
def bone(n,a,b,parent=None):
    bones[n]=(V(a),V(b),parent);return n
bone('Root',(0,0,.05),(0,0,.40))
bone('Hips',(0,.30,.66),(0,.08,1.10),'Root')
bone('Chest',(0,.08,1.10),(0,-.06,1.78),'Hips')
bone('Neck',(0,-.06,1.78),(0,-.22,2.38),'Chest')
bone('Head',(0,-.22,2.38),(0,-.72,2.84),'Neck')
def mesh(name,vertices,faces,weights,paint=None,mat=skin):
    data=bpy.data.meshes.new(name);data.from_pydata(vertices,[],faces);data.update()
    obj=bpy.data.objects.new(name,data);bpy.context.collection.objects.link(obj)
    data.materials.append(mat)
    if paint:
        cols=data.color_attributes.new(name='Pigment',type='FLOAT_COLOR',domain='POINT')
        cols.data.foreach_set('color',[value for rgb in paint for value in (*rgb,1)])
    for p in data.polygons:p.use_smooth=True
    groups={}
    for i,weights_i in enumerate(weights):
        for n,w in ({weights_i:1} if isinstance(weights_i,str) else weights_i).items():
            if w<=1e-6:continue
            if n not in groups:groups[n]=obj.vertex_groups.new(name=n)
            groups[n].add([i],w,'REPLACE')
    objects.append(obj);return obj

def shell(name,point,joint,paint,mat=skin,rows=30,cols=64):
    verts=[];colors=[];weights=[];faces=[]
    for j in range(rows+1):
        v=j/rows;lat=(v-.5)*(pi-.0005)
        for i in range(cols):
            a=TAU*i/cols;x=cos(lat)*cos(a);y=cos(lat)*sin(a);z=sin(lat)
            verts.append(point(x,y,z))
            colors.append(paint(x,y,z) if callable(paint) else paint)
            weights.append(joint(x,y,z) if callable(joint) else joint)
    for j in range(rows):
        for i in range(cols):
            a=j*cols+i;b=j*cols+(i+1)%cols
            faces.append((a,b,b+cols,a+cols))
    faces.extend([tuple(reversed(range(cols))),tuple(range(rows*cols,(rows+1)*cols))])
    return mesh(name,verts,faces,weights,colors,mat)
def oval(name,center,size,joint,paint,mat=skin,axes=None):
    c=V(center)
    if axes is None:axes=(V((1,0,0)),V((0,1,0)),V((0,0,1)))
    return shell(name,lambda x,y,z:c+axes[0]*(x*size[0])+axes[1]*(y*size[1])+axes[2]*(z*size[2]),joint,paint,mat,20,40)
def sample(values,t):
    f=t*(len(values)-1);j=min(int(f),len(values)-2);u=f-j
    a,b=values[j:j+2];l=values[max(0,j-1)];r=values[min(len(values)-1,j+2)]
    return .5*((2*a)+(-l+b)*u+(2*l-5*a+4*b-r)*u*u+(-l+3*a-3*b+r)*u*u*u)
def tube(name,points,radii,joint,paint,aspect=1,flute=None,mat=skin,detail=9):
    points=list(map(V,points));verts=[];colors=[];weights=[];faces=[]
    along=(len(points)-1)*detail;count=32
    ref=V((1,0,0));last=None
    for j in range(along+1):
        t=j/along;center=sample(points,t)
        tangent=(sample(points,min(1,t+.002))-sample(points,max(0,t-.002))).normalized()
        if last is not None:ref=last
        if abs(ref.dot(tangent))>.94:ref=V((0,1,0))
        side=(ref-ref.dot(tangent)*tangent).normalized();last=side
        up=tangent.cross(side);r=max(.002,sample(radii,t))*(flute(t) if flute else 1)
        for i in range(count):
            a=TAU*i/count;d=side*cos(a)+up*sin(a)*aspect
            verts.append(center+r*d)
            weights.append(joint(t) if callable(joint) else joint)
            colors.append(paint(t,d) if callable(paint) else paint)
    for j in range(along):
        for i in range(count):
            a=j*count+i;b=j*count+(i+1)%count;faces.append((a,b,b+count,a+count))
    faces.extend([tuple(reversed(range(count))),tuple(range(along*count,(along+1)*count))])
    return mesh(name,verts,faces,weights,colors,mat)
def between(a,b,t):return {a:1-t,b:t}

def leaf(name,a,b,width,thick,side,joint,base=grass,tip=coral,bend=(0,-.10,.02),gradient=.40):
    a,b=V(a),V(b);long=(b-a).normalized();u=V(side)
    u=(u-u.dot(long)*long).normalized();n=long.cross(u).normalized()
    if n.y>0:n=-n;u=-u
    rows,cols=24,24;verts=[];weights=[];colors=[];faces=[]
    for j in range(rows+1):
        t=j/rows
        center=a.lerp(b,t)+V(bend)*sin(pi*t)
        profile=(sin(pi*(.032+.966*t))**.76)*(1.14-.39*t)
        if j in (0,rows):profile=.023
        for i in range(cols):
            ang=TAU*i/cols;across=cos(ang);front=sin(ang)
            # Convex petal, depressed fold beside a raised central vein.
            vein=exp(-(across/.135)**2)*.16 if front>0 else 0
            curl=.18*across*across*sin(pi*t)
            verts.append(center+u*(width*profile*across)+n*thick*profile*(front+vein+curl))
            dye=lerp(base,tip,smooth(gradient,1,t+.043*abs(across)))
            dye=lerp(dye,deep,.10*exp(-(across/.10)**2)*sin(pi*t)*max(0,front))
            colors.append(dye);weights.append(joint(t) if callable(joint) else joint)
    for j in range(rows):
        for i in range(cols):
            a0=j*cols+i;b0=j*cols+(i+1)%cols
            faces.append((a0,b0,b0+cols,a0+cols))
    faces.extend([tuple(reversed(range(cols))),tuple(range(rows*cols,(rows+1)*cols))])
    # The frame (u,n,long) is right handed.
    return mesh(name,verts,faces,weights,colors)

# Rounded haunches and pale ventral shield, both sculpted into the torso.
def body(x,y,z):
    fullness=1.06-.15*z
    return V((x*.61*fullness,.11+y*.61*fullness-.12*z,1.07+z*.96))
def bodypaint(x,y,z):
    edge=1-(abs(x)/.63)**2-((z+.05)/.96)**2
    return lerp(green,cream,smooth(-.035,.055,edge)*smooth(.06,.38,-y))
shell('01 · Torso and cream breast',body,lambda x,y,z:between('Hips','Chest',smooth(-.28,.49,z)),bodypaint)
oval('02 · Neck',(0,-.07,1.91),(.44,.43,.48),'Neck',green)

# One continuous face surface from forehead through bill, cheeks and chin.
origin=V((0,-.20,2.61))
def face(x,y,z):
    front=max(0,-y)
    muzzle=.43*exp(-((z+.28)/.31)**2)*exp(-(x/.67)**4)*front**1.65
    cheek=.07*exp(-((abs(x)-.68)/.24)**2-((z+.36)/.30)**2)*front
    brow=.085*exp(-((abs(x)-.51)/.35)**2-((z-.39)/.135)**2)*front
    orbit=((abs(x)-.53)/.29)**2+((z-.115)/.36)**2
    socket=.085*exp(-orbit*orbit)*front
    return origin+V((.82*x*(1.02-.105*z),.70*y-muzzle-cheek-brow+socket,z*.69-.02*front))
def facepaint(x,y,z):
    lower=1-smooth(-.47,-.21,z+.16*(1-max(0,-y)))
    tint=lerp(green,lime,smooth(-.2,.90,-y)*exp(-((z+.20)/.37)**2)*.92)
    return lerp(tint,cream,lower*.91)
shell('03 · Face, muzzle and cheeks',face,'Head',facepaint,rows=88,cols=144)
def front_at(x,z):
    y=-math.sqrt(max(.001,1-x*x-z*z));return face(x,y,z)
mouth=[]
for i in range(15):
    u=(i-7)/7;mouth.append(front_at(u*.67,-.48+.125*abs(u)**3+.025*cos(u*pi*2))+V((0,-.009,0)))
tube('04 · Smile crease',mouth,[.003+.010*sin(pi*i/14)**.55 for i in range(15)],'Head',color('806545'),mat=smile,detail=3)
for sid,tag in [(-1,'L'),(1,'R')]:
    nose=front_at(sid*.235,-.182)+V((0,-.010,.002))
    normal=V((sid*.25,-.89,.36)).normalized();right=V((1,sid*.28,0)).normalized()
    up=normal.cross(right).normalized()
    oval('Nostril '+tag,nose,(.037,.019,.023),'Head',color('69613F'),smile,(right,-normal,up))
    # The lens and lid meet along one almond-shaped curve on the sculpt. This
    # keeps the muzzle from slicing the iris and makes the outer lid flush.
    normal=V((sid*.39,-.915,.085)).normalized()
    gaze=bone('Eye.'+tag,front_at(sid*.53,.115),front_at(sid*.53,.115)+normal*.16,'Head')
    def orbit_uv(u,v):
        return sid*.53+.255*u,.109+.302*v*(1-.17*u*u)-.018*sid*u
    def eye_surface(u,v,r):
        xx,zz=orbit_uv(u,v)
        p=front_at(xx,zz)
        if r<=1:
            lift=.005+.164*(max(0,1-r*r)**1.03)
        else:
            k=min(1,(r-1)/.22)
            lift=.005*(1-k)+sin(pi*k)*(.002+.020*max(0,v))-.003*k
        return p+normal*lift
    def eye_tint(u,v):
        ix=(u+sid*.15+.015)/.775;iz=(v+.005)/.97
        radius=math.hypot(ix,iz)
        base=lerp(color('BE8945'),color('452B1C'),smooth(-.83,.55,iz))
        rays=.045*(.5+.5*sin(math.atan2(iz,ix)*45+radius*4))*smooth(.60,.85,radius)
        base=lerp(base,color('DDA859'),rays)
        base=lerp(base,color('674124'),smooth(.87,1,radius))
        sclera=lerp(color('EBE4CF'),color('CCC5B3'),smooth(.35,1,v)*.65)
        base=lerp(base,sclera,smooth(.972,1.024,radius))
        base=lerp(color('291B14'),base,smooth(.702,.73,math.hypot(ix,(iz-.065)*.96)))
        # The reflections sit on the cornea rather than protruding from it.
        for hx,hz,rx,rz in [(-.20,.39,.156,.155),(.28,-.48,.041,.047)]:
            dist=math.hypot((u-hx)/rx,(v-hz)/rz)
            base=lerp(color('FFF9ED'),base,smooth(.86,1.04,dist))
        return base
    for lid in (False,True):
        vs=[];cs=[];fs=[];rings=64 if not lid else 12;steps=144
        for j in range(rings+1):
            r=(1+.22*j/rings) if lid else max(.0001,j/rings)
            for i in range(steps):
                a=TAU*i/steps;u=r*cos(a);v=r*sin(a)
                vs.append(eye_surface(u,v,r))
                if lid:
                    xx,zz=orbit_uv(u,v);yy=-math.sqrt(max(.0001,1-xx*xx-zz*zz))
                    skin_tint=facepaint(xx,yy,zz)
                    dark_edge=lerp(skin_tint,color('483126'),smooth(-.06,.48,sin(a)))
                    width=.065+.47*max(0,sin(a))
                    cs.append(lerp(dark_edge,skin_tint,smooth(width*.40,width+.22,j/rings)))
                else:cs.append(eye_tint(u,v))
        for j in range(rings):
            for i in range(steps):
                a=j*steps+i;b=j*steps+(i+1)%steps
                fs.append((a,a+steps,b+steps,b))
        mesh(('Sculpted lid ' if lid else 'Amber cornea ')+tag,vs,fs,['Head' if lid else gaze]*len(vs),cs,skin if lid else gloss)
    # Crown horns extend behind the wreath. The smaller buds sit on the forehead.
    points=[(sid*.53,.0,2.98),(sid*.70,.035,3.12),(sid*.84,.08,3.35),(sid*.86,.08,3.57),(sid*.81,.06,3.74)]
    tube('Horn '+tag,points,[.139,.155,.126,.081,.006],'Head',lambda t,d:lerp(rose,pink,t),flute=lambda t:1-.05*max(0,cos(t*TAU*3))**10)
    base=front_at(sid*.35,.62);leaf('Forehead bud '+tag,base,base+V((sid*.065,-.046,.19)),.078,.068,(1,0,0),'Head',rose,pink,gradient=.05)

# Radial wreath layered from the large back petals to small leaves along the face.
for ring in range(2):
    count=13 if ring==0 else 12
    for i in range(count):
        a=math.radians(-120+240*i/(count-1)+(3 if ring else 0))
        dx,dz=sin(a),cos(a)
        inner=ring==1
        base=V((dx*(.53 if inner else .50),-.27 if inner else .01,2.67+dz*.47))
        reach=(.38 if inner else .63)*(.91+.10*cos(a))
        tip=base+V((dx*reach,.10 if inner else .22,dz*reach+.045))
        side=V((cos(a),0,-sin(a)))
        leaf('Face wreath %d.%02d'%(ring,i),base,tip,.139 if inner else .212,.067 if inner else .099,
             side,'Head',deep if inner else grass,grass if inner else coral,
             bend=(0,-.083,.012),gradient=.55 if inner else .30)
# Petals below the head form a separate collar.
for i in range(14):
    a=TAU*i/14
    radius=V((cos(a),sin(a),0))
    a0=V((0,-.04,2.16))+radius*.33
    tip=V((0,-.045,1.74))+radius*(.60+.06*cos(3*a));tip.z-=.09*(i%2)
    leaf('Neck ruff %02d'%i,a0,tip,.149,.063,(-sin(a),cos(a),0),'Neck',deep,coral if i%3 else lime,
         bend=tuple(radius*.07),gradient=.51)

def finish_paw(pieces,prefix,height,front):
    """Fuse the ankle, pad and toes, then restore smoothly blended joint weights."""
    bpy.ops.object.select_all(action='DESELECT')
    for o in pieces:
        o.select_set(True);objects.remove(o)
    leg=pieces[0];bpy.context.view_layer.objects.active=leg
    bpy.ops.object.join()
    leg.data.remesh_voxel_size=.010;leg.data.remesh_voxel_adaptivity=0
    bpy.ops.object.voxel_remesh()
    modifier=leg.modifiers.new('Soften webbing', 'SMOOTH')
    modifier.factor=.67;modifier.iterations=5
    bpy.ops.object.modifier_apply(modifier=modifier.name)
    sub=leg.modifiers.new('Even silhouette','DECIMATE');sub.ratio=.45
    bpy.ops.object.modifier_apply(modifier=sub.name)
    leg.data.materials.clear();leg.data.materials.append(skin)
    for poly in leg.data.polygons:
        poly.use_smooth=True;poly.material_index=0
    leg.vertex_groups.clear()
    groups=[leg.vertex_groups.new(name=prefix+'.'+n) for n in ('upper','lower','paw')]
    for attr in list(leg.data.color_attributes):leg.data.color_attributes.remove(attr)
    rgba=[]
    for v in leg.data.vertices:
        x,y,z=v.co
        wrist=smooth(.16,.33,z);upper=smooth(height*.49,height*.82,z)
        for g,w in zip(groups,[upper,(1-upper)*wrist,(1-upper)*(1-wrist)]):
            if w>0:g.add([v.index],w,'REPLACE')
        shade=lerp(green,grass,(1-smooth(.10,.35,z))*.26)
        rgba.extend((*shade,1))
    col=leg.data.color_attributes.new(name='Pigment',type='FLOAT_COLOR',domain='POINT')
    col.data.foreach_set('color',rgba)
    assert max(col.data[0].color[:3])<.85, 'Paw pigment missing'
    leg.name=('Forepaw' if front else 'Hindpaw')+' · '+prefix
    objects.append(leg)

for sid,tag in [(-1,'L'),(1,'R')]:
    # The paw pad and toes are continuous with the carpus and share its rig.
    for hind in (False,True):
        pfx=('Hind.' if hind else 'Fore.')+tag
        if hind:
            p0=(sid*.43,.29,.79);p1=(sid*.58,.22,.51);p2=(sid*.55,.13,.19);p3=(sid*.55,-.01,.125)
            oval('Haunch '+tag,p1,(.313,.37,.407),bone(pfx+'.upper',p0,p1,'Hips'),grass)
        else:
            p0=(sid*.39,-.19,1.31);p1=(sid*.435,-.265,.79);p2=(sid*.44,-.46,.265);p3=(sid*.452,-.57,.145)
            bone(pfx+'.upper',p0,p1,'Chest')
        bone(pfx+'.lower',p1,p2,pfx+'.upper');bone(pfx+'.paw',p2,p3,pfx+'.lower')
        def legweights(t,pfx=pfx):
            if t<.53:return between(pfx+'.upper',pfx+'.lower',smooth(.22,.53,t))
            return between(pfx+'.lower',pfx+'.paw',smooth(.69,.99,t))
        upper=V(p0)
        apex=upper+V((-sid*.095,.052,.11))
        pieces=[tube('Leg '+pfx,[apex,upper,upper.lerp(V(p1),.46),p1,p2,p3],
             [.026,.153 if hind else .156,.183 if hind else .205,.171 if hind else .198,.153,.103],legweights,green)]
        cx,cy,cz=p3
        width=.202 if hind else .238
        pieces.append(oval('Pad '+pfx,(cx,cy-.014,cz-.006),(width,.202,.131),pfx+'.paw',green))
        toes=[]
        for j in range(3):
            spread=j-1
            x=cx+spread*width*.614
            y=cy-.145-.038*(j==1)+.008*sid*spread
            fingerbreadth=(.112 if not hind else .098)*(1-.1*abs(spread))
            pieces.append(oval('Toe '+pfx,(x,y,.120),(fingerbreadth,.142,.111),pfx+'.paw',green))
            toes.append((x,y,spread,fingerbreadth))
        finish_paw(pieces,pfx,p0[2],not hind)
        for x,y,spread,breadth in toes:
            # A curved keratin cap follows the toe and tapers at its free edge.
            vs=[];cs=[];fs=[];rows=18;cols=20
            for j in range(rows+1):
                t=j/rows
                z=.142-.105*t
                span=(.032 if hind else .038)*max(.035,sin(pi*(.015+.97*t))**.59)*(1.10-.35*t)
                for k in range(cols+1):
                    u=k/cols*2-1;dx=.010*spread+span*u
                    front=math.sqrt(max(.026,1-(dx/breadth)**2-((z-.120)/.111)**2))
                    yy=y-.142*front-.004-.009*(1-u*u)*sin(pi*t)-.011*t*t
                    vs.append((x+dx,yy,z))
                    cs.append(lerp(rose,coral,.46+.50*(1-u*u)))
            for j in range(rows):
                for k in range(cols):
                    a=j*(cols+1)+k;fs.append((a,a+cols+1,a+cols+2,a+1))
            mesh('Claw cap '+pfx,vs,fs,[pfx+'.paw']*len(vs),cs)
    root=V((sid*.40,.18,1.31));elbow=V((sid*.82,.21,1.51));wrist=V((sid*1.15,.18,1.94))
    w0=bone('Wing.'+tag+'.upper',root,elbow,'Chest')
    w1=bone('Wing.'+tag+'.wrist',elbow,wrist,w0)
    tube('Wing leading arm '+tag,[root,elbow,wrist,(sid*1.44,.18,2.12)],
         [.118,.096,.07,.012],lambda t:between(w0,w1,smooth(.27,.72,t)),deep)
    for j in range(5):
        base=root.lerp(wrist,.50+.09*j)
        tip=V((sid*[1.12,1.43,1.73,1.97,2.08][j],.22+j*.027,[1.18,1.29,1.48,1.76,2.08][j]))
        ray=bone('Wing.'+tag+'.petal'+str(j),base,tip,w1)
        leaf('Wing primary '+tag+str(j),base,tip,.16+.020*(j>1),.074,(0,0,1),lambda t,b=ray:between(w1,b,smooth(.14,.63,t)),grass,coral,gradient=.35,bend=(0,-.13,-.025))
    for j in range(4):
        base=elbow.lerp(wrist,.27+.15*j)+V((0,-.055,0))
        tip=V((sid*(1.26+.155*j),-.050,1.39+.205*j))
        leaf('Wing cover '+tag+str(j),base,tip,.096,.046,(0,0,1),w1,deep,lime if j==3 else grass,bend=(0,-.075,0),gradient=.40)

tailpath=[(0,.38,.67),(.39,.71,.53),(.86,.90,.40),(1.30,.94,.35),(1.73,.90,.45),(2.02,.82,.63),(2.20,.73,.91),(2.27,.69,1.17)]
tailbones=[bone('Tail.%02d'%i,tailpath[i],tailpath[i+1],'Hips' if i==0 else 'Tail.%02d'%(i-1)) for i in range(7)]
def tailw(t):
    u=t*7;j=min(6,int(u))
    return between(tailbones[max(0,j-1)],tailbones[j],smooth(0,.70,u-j)) if j else tailbones[0]
tube('Tail · seven visible segments',tailpath,[.36,.32,.265,.225,.194,.15,.108,.069],tailw,
     lambda t,d:lerp(green,cream,1-smooth(-.63,-.43,d.z)),flute=lambda t:1-.065*(max(0,cos(TAU*7*t))**16))
for j in range(5):
    p=V(tailpath[j+1]);p.z+=[.25,.20,.164,.115,.081][j]
    leaf('Tail dorsal scale '+str(j),p,p+V((.13,.012,.092)),.059,.045,(0,1,0),tailbones[j],rose,pink)
bud=V(tailpath[-1])
for j in range(5):
    a=TAU*j/5;s=V((cos(a),sin(a),0))
    leaf('Tail flower outer '+str(j),bud,bud+V((0,0,.39))+s*.28,.134,.077,(-sin(a),cos(a),0),tailbones[-1],grass,coral,bend=tuple(s*.05),gradient=.30)
leaf('Tail flower central',bud,bud+V((.068,.018,.53)),.144,.112,(1,0,0),tailbones[-1],grass,pink,gradient=.25)

# Shared armature; all color and geometry stay in the editable scene.
armdata=bpy.data.armatures.new('Leaf dragon skeleton');arm=bpy.data.objects.new('Leaf dragon · pose rig',armdata)
bpy.context.collection.objects.link(arm);bpy.context.view_layer.objects.active=arm;arm.select_set(True)
armdata.display_type='STICK';arm.show_in_front=True
bpy.ops.object.mode_set(mode='EDIT')
for n,(a,b,parent) in bones.items():
    e=armdata.edit_bones.new(n);e.head=a;e.tail=b
    if parent:e.parent=armdata.edit_bones[parent]
bpy.ops.object.mode_set(mode='OBJECT')
for obj in objects:
    obj.parent=arm;m=obj.modifiers.new('Leaf skeleton','ARMATURE');m.object=arm
scene.render.fps=30;scene.frame_end=91
def rotation(pb,axis,angle,frame):
    orient=pb.bone.matrix_local.to_quaternion()
    pb.rotation_mode='QUATERNION';pb.rotation_quaternion=orient.inverted()@Quaternion(axis,angle)@orient
    pb.keyframe_insert('rotation_quaternion',frame=frame)
for f in range(1,92,3):
    t=(f-1)/90*TAU
    for n,p in arm.pose.bones.items():
        axis=(1,0,0);a=0
        if n=='Chest':a=.013*sin(t)
        elif n=='Head':axis=(0,0,1);a=.045*sin(t)
        elif n=='Neck':a=.022*sin(t)
        elif n.startswith('Wing.'):
            axis=(0,1,0);side=1 if '.L.' in n else -1
            a=side*.055*sin(t-.25*('petal' in n))
        elif n.startswith('Tail.'):
            axis=(0,0,1);i=int(n[-2:]);a=.038*(sin(t-i*.35)-sin(-i*.35))
        else:continue
        rotation(p,axis,a,f)
arm.animation_data.action.name='Idle · seated';scene.frame_set(1)

def aim(o,p):o.rotation_euler=(V(p)-o.location).to_track_quat('-Z','Y').to_euler()
bpy.ops.object.camera_add();cam=bpy.context.object;cam.name='Portrait · reference angle'
cam.data.type='ORTHO';cam.data.ortho_scale=4.88;scene.camera=cam
target=V((.26,.015,1.87))
def camera(d):cam.location=target+V(d);aim(cam,target)
camera((3,-10.6,1.20))
def area(name,pos,power,size,tint):
    bpy.ops.object.light_add(type='AREA',location=pos);o=bpy.context.object;o.name=name
    o.data.energy=power;o.data.shape='DISK';o.data.size=size;o.data.color=tint;aim(o,(0,0,1.9))
area('Softbox · left',(-3.8,-4.7,7.4),480,5.5,(1,.95,.89))
area('Softbox · fill',(4.1,-3,5),240,4,(.89,.94,1))
area('Softbox · edge',(1.6,3.2,6),410,4,(1,.94,.90))
world=bpy.data.worlds.new('Soft studio');scene.world=world;world.use_nodes=True
world.node_tree.nodes['Background'].inputs[0].default_value=(.77,.81,.89,1)
world.node_tree.nodes['Background'].inputs[1].default_value=.62
bpy.ops.mesh.primitive_plane_add(size=200,location=(0,0,.009));floor=bpy.context.object;floor.name='Studio ground'
backdrop=material('Backdrop',color('D8DBE1'),.8)
tree=backdrop.node_tree;diffuse=tree.nodes.get('Principled BSDF')
emit=tree.nodes.new('ShaderNodeEmission');emit.inputs[0].default_value=(*color('D8DBE1'),1)
blend=tree.nodes.new('ShaderNodeMixShader');blend.inputs[0].default_value=.66
tree.links.new(diffuse.outputs[0],blend.inputs[1]);tree.links.new(emit.outputs[0],blend.inputs[2])
tree.links.new(blend.outputs[0],tree.nodes.get('Material Output').inputs[0]);floor.data.materials.append(backdrop)
scene.render.engine='CYCLES';scene.cycles.samples=20;scene.cycles.use_denoising=True
scene.view_settings.view_transform='Standard'
scene.render.resolution_x=800;scene.render.resolution_y=800;scene.render.resolution_percentage=100
bpy.context.preferences.filepaths.save_version=0
bpy.ops.object.select_all(action='DESELECT');arm.select_set(True);bpy.context.view_layer.objects.active=arm
for area_ in bpy.context.screen.areas:
    if area_.type=='VIEW_3D':
        sp=area_.spaces.active;sp.region_3d.view_perspective='CAMERA';sp.shading.color_type='VERTEX';sp.overlay.show_overlays=False
scene.render.filepath=str(O/'portrait-v2.png')
bpy.ops.wm.save_as_mainfile(filepath=str(O/'Листик — цветущий v2.blend'),compress=True)
if '--test' in sys.argv:
    scene.render.resolution_percentage=65;scene.cycles.samples=6
for name,d in [('portrait-v2',(3,-10.6,1.20)),('back-v2',(5,8,3))]:
    camera(d);scene.render.filepath=str(O/(name+'.png'));bpy.ops.render.render(write_still=True)
for name,focus,scale in [('eyes-v2',(0,-.37,2.65),2.15),('paws-v2',(.03,-.26,.38),1.79)]:
    target=V(focus);camera((3,-10.6,1.20));cam.data.ortho_scale=scale
    scene.render.resolution_y=480
    scene.render.filepath=str(O/(name+'.png'));bpy.ops.render.render(write_still=True)
