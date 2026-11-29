import bpy,bmesh,sys,os,math,mathutils
import numpy as np
argv=sys.argv[sys.argv.index('--')+1:];src=argv[0]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
mesh=next(o for o in bpy.context.scene.objects if o.type=='MESH')
me=mesh.data;img=bpy.data.images[0];W,H=img.size
px=np.array(img.pixels[:]).reshape(H,W,4)
uv=me.uv_layers.active.data
# per-vertex colour from the texture (average over the loops of that vertex)
col=np.zeros((len(me.vertices),3));cnt=np.zeros(len(me.vertices))
for l in me.loops:
    u,v=uv[l.index].uv;x=min(W-1,max(0,int(u*W)));y=min(H-1,max(0,int(v*H)))
    col[l.vertex_index]+=px[y,x,:3];cnt[l.vertex_index]+=1
col/=np.maximum(cnt,1)[:,None]
P=np.array([(mesh.matrix_world@v.co)[:] for v in me.vertices])
light=(col.mean(1)>.62)&(col[:,0]>col[:,2]+.08)&(P[:,2]<.09)
print('light low verts',light.sum())
# cluster light verts through mesh edges
adj=[[] for _ in me.vertices]
for e in me.edges:a,b=e.vertices;adj[a].append(b);adj[b].append(a)
seen=np.zeros(len(P),bool);clusters=[]
for i in np.where(light)[0]:
    if seen[i]:continue
    st=[i];m=[]
    while st:
        k=st.pop()
        if seen[k] or not light[k]:continue
        seen[k]=True;m.append(k);st+= [j for j in adj[k] if not seen[j] and light[j]]
    if len(m)>15:clusters.append(m)
for m in sorted(clusters,key=lambda m:(np.sign(P[m][:,1].mean()),np.sign(P[m][:,0].mean()),P[m][:,0].mean())):
    c=P[m].mean(0);mn=P[m].min(0);mx=P[m].max(0)
    print('TOE n=%4d c=(%.3f,%.3f,%.3f) size=(%.3f,%.3f,%.3f) col=%s'%(len(m),*c,*(mx-mn),np.round(col[m].mean(0),2)))
