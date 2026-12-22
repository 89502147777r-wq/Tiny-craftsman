# The helmet as a thing of its own: cut from the first Tiny (t.glb, helmet and head are one skin), given an inside, the logo, and
# set to the office Tiny's head (his rest pose). Run in the rig's folder: python3 helmet.py <t.glb of the first Tiny>
# -> helmet_raw.glb and helmet.npz (inner radii by direction, for the hair's shape key 'cap' in rig.py)
import bpy,sys,math,numpy as np
from mathutils import Vector,Matrix
from mathutils.bvhtree import BVHTree
bpy.ops.wm.read_factory_settings(use_empty=True);bpy.ops.import_scene.gltf(filepath=sys.argv[-1]);sc=bpy.context.scene
m=[o for o in bpy.data.objects if o.type=='MESH'][0];w=m.matrix_world.copy();m.parent=None;m.matrix_world=w;bpy.context.view_layer.objects.active=m
for o in list(bpy.data.objects):
  o.select_set(o==m)
bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
me=m.data;im=[n.image for n in me.materials[0].node_tree.nodes if n.type=='TEX_IMAGE' and any(l.to_socket.name=='Base Color' for o in n.outputs for l in o.links)][0]
W,H=im.size;px=np.array(im.pixels[:]).reshape(H,W,4);uv=me.uv_layers[0].data
import bmesh
bm=bmesh.new();bm.from_mesh(me)
# the brim's lower edge: in each direction the lowest vertex among the outermost; a plane through them, and a clean cut 10 mm above it
P=np.array([v.co for v in bm.verts]);P=P[(P[:,2]>.77)&(P[:,2]<.90)];an=np.arctan2(P[:,1]-.025,P[:,0]);rr=np.hypot(P[:,0],P[:,1]-.025);E=[]
for k in range(60):
  q=P[np.floor((an+math.pi)/(2*math.pi)*60).astype(int)%60==k];r=rr[np.floor((an+math.pi)/(2*math.pi)*60).astype(int)%60==k]
  if len(q): e=q[r>r.max()-.006];E.append(e[e[:,2].argmin()])
E=np.array(E);keep=np.ones(len(E),bool)
for _ in range(6):
  X=np.c_[np.ones(len(E)),E[:,:2]];f=np.linalg.lstsq(X[keep],E[keep,2],rcond=None)[0];d=E[:,2]-X@f;keep=abs(d)<.012
print('RIM plane',f.round(3),'points',keep.sum(),'off by',abs(d[keep]).max().round(4))
n=Vector((-f[1],-f[2],1)).normalized();bmesh.ops.bisect_plane(bm,geom=bm.verts[:]+bm.edges[:]+bm.faces[:],plane_co=Vector((0,0,f[0]+.010)),plane_no=n,clear_inner=True)
bmesh.ops.remove_doubles(bm,verts=bm.verts,dist=1e-5)
# a stub of the pencil is grown into the left side: take the clean right half and mirror it
bmesh.ops.bisect_plane(bm,geom=bm.verts[:]+bm.edges[:]+bm.faces[:],plane_co=Vector((-.002,0,0)),plane_no=Vector((1,0,0)),clear_outer=True)
half=bmesh.ops.duplicate(bm,geom=bm.verts[:]+bm.edges[:]+bm.faces[:])['geom']
for v in half:
  if isinstance(v,bmesh.types.BMVert): v.co.x=-.004-v.co.x
bmesh.ops.reverse_faces(bm,faces=[f for f in half if isinstance(f,bmesh.types.BMFace)])
bmesh.ops.remove_doubles(bm,verts=[v for v in bm.verts if abs(v.co.x+.002)<.0005],dist=.0005)
bmesh.ops.recalc_face_normals(bm,faces=bm.faces)
# keep the largest piece
seen=set();best=[]
for f in bm.faces:
  if f in seen: continue
  st=[f];seen.add(f);comp=[]
  while st:
    g=st.pop();comp.append(g)
    for v in g.verts:
      for h in v.link_faces:
        if h not in seen: seen.add(h);st.append(h)
  if len(comp)>len(best): best=comp
bk=set(best);bmesh.ops.delete(bm,geom=[f for f in bm.faces if f not in bk],context='FACES')
bm.to_mesh(me);bm.free();m.name='helmet';me.name='helmet';print('HELMET faces',len(me.polygons),[tuple(round(x,3) for x in c) for c in (np.array([v.co for v in me.vertices]).min(0),np.array([v.co for v in me.vertices]).max(0))])
# logo, as in rig.py
LW=.30;LH=LW*213/560
bpy.ops.mesh.primitive_grid_add(x_subdivisions=90,y_subdivisions=36,size=1);lg=bpy.context.object;lg.name='logo';lg.scale=(LW,LH,1);lg.rotation_euler=(math.pi/2,0,0);lg.location=(0,-.5,.945)
bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
sw=lg.modifiers.new('sw','SHRINKWRAP');sw.target=m;sw.wrap_method='PROJECT';sw.use_project_y=True;sw.use_negative_direction=True;sw.use_positive_direction=True;sw.offset=.0012;bpy.ops.object.modifier_apply(modifier='sw')
img=bpy.data.images.load('/home/user/Tiny-craftsman/assets/brand/logo-stack-dark.png');mt=bpy.data.materials.new('logo');mt.use_nodes=True;nt=mt.node_tree;bs=nt.nodes['Principled BSDF'];tx=nt.nodes.new('ShaderNodeTexImage');tx.image=img
nt.links.new(tx.outputs['Color'],bs.inputs['Base Color']);nt.links.new(tx.outputs['Alpha'],bs.inputs['Alpha']);bs.inputs['Roughness'].default_value=.45;mt.surface_render_method='BLENDED';lg.data.materials.append(mt)
# inside: the skin again 5 mm in; the wall between them closes the rim
im2=bpy.data.materials.new('inside');im2.use_nodes=True;b=im2.node_tree.nodes['Principled BSDF'];b.inputs['Base Color'].default_value=(.42,.43,.45,1);b.inputs['Roughness'].default_value=.7
ins=m.copy();ins.data=me.copy();sc.collection.objects.link(ins);ins.name='inside'
N=[v.normal.copy() for v in ins.data.vertices]
for v,q in zip(ins.data.vertices,N): v.co-=q*.005
me.materials.append(im2);sd=m.modifiers.new('s','SOLIDIFY');sd.thickness=.005;sd.offset=-1;sd.material_offset=1;sd.use_rim=True;bpy.context.view_layer.objects.active=m;bpy.ops.object.modifier_apply(modifier='s')
# onto the new head: his face is 4 % bigger and 41 mm higher
T=Matrix.Translation((0,0,.856))@Matrix.Scale(1.045,4)@Matrix.Translation((0,0,-.815))
for o in (m,lg,ins): o.data.transform(T)
# inner radii by direction from the skull's centre
c=Vector((0,.03,.86));t=BVHTree.FromObject(ins,bpy.context.evaluated_depsgraph_get());na,ne=144,73;R=np.zeros((na,ne))
for i in range(na):
  for j in range(ne):
    a=2*math.pi*i/na;e=math.pi*(j/(ne-1)-.5);h=t.ray_cast(c,Vector((math.cos(e)*math.cos(a),math.cos(e)*math.sin(a),math.sin(e))));R[i,j]=h[3] or 0
print('INNER hit share',(R>0).mean().round(2),'radius',R[R>0].min().round(3),R.max().round(3));np.savez('helmet.npz',c=np.array(c),R=R)
for o in bpy.data.objects: o.select_set(o in (m,lg))
bpy.ops.export_scene.gltf(filepath='helmet_raw.glb',use_selection=True,export_format='GLB',export_image_format='WEBP')
