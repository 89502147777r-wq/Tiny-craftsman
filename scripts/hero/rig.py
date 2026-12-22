# Tiny's rig: run with Blender's Python module (pip install bpy) from a folder that holds
#   t.glb  - the generated model reduced (gltf-transform weld; simplify --ratio 0.1; resize 2048; webp)
#   ual/a/ - git clone https://github.com/J-Ponzo/gltf-universal-animation-library (Quaternius UAL, CC0)
# python3 -c "import sys,runpy;sys.argv=['rig.py','--','Idle_Loop,Walk_Loop,...,gestures'];runpy.run_path('rig.py')"
# then: gltf-transform meshopt tiny_anim.glb assets/models/hero/tiny.glb
# Joints, eyes and brows are measured on each model: HERO=work (helmet, the default) or HERO=office (no helmet, hoodie; its
# hair has the shape key 'cap' = pressed down under the helmet, assets/models/hero/helmet.glb from helmet.py).
import bpy, sys, os
HERO=os.environ.get('HERO','work');OFF=HERO=='office'
from mathutils import Vector, Matrix, Quaternion
bpy.ops.wm.read_factory_settings(use_empty=True)
sc=bpy.context.scene
bpy.ops.import_scene.gltf(filepath='ual/a/glTF/AnimationLibrary_Godot_Standard.gltf')
src=bpy.data.objects['Rig']
for n in ('Mannequin','Icosphere'): bpy.data.objects.remove(bpy.data.objects[n])
ACTS=[a for a in bpy.data.actions]
before=set(bpy.data.objects)
bpy.ops.import_scene.gltf(filepath='t.glb')
mesh=[o for o in bpy.data.objects if o not in before and o.type=='MESH'][0]
mw=mesh.matrix_world.copy(); mesh.parent=None; mesh.matrix_world=mw
bpy.context.view_layer.objects.active=mesh;
for o in bpy.data.objects: o.select_set(o==mesh)
bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
mesh.name='TinyBody'
if OFF:   # reducing left long slivers along the fingers: nothing to bend, and the axes measured on them came out crooked
  import bmesh
  bm=bmesh.new();bm.from_mesh(mesh.data);n0=len(bm.faces);bmesh.ops.remove_doubles(bm,verts=bm.verts,dist=1e-6)   # seams closed: smooth light
  for _ in range(6):
    long=[e for e in bm.edges if min(abs(v.co.x) for v in e.verts)>.262 and e.calc_length()>.0055]
    if not long: break
    bmesh.ops.subdivide_edges(bm,edges=long,cuts=1,use_grid_fill=False);bmesh.ops.triangulate(bm,faces=[f for f in bm.faces if len(f.verts)>3])
  for f in bm.faces: f.smooth=True
  bm.to_mesh(mesh.data);bm.free()
  if 'custom_normal' in mesh.data.attributes: mesh.data.attributes.remove(mesh.data.attributes['custom_normal'])
  for e in mesh.data.edges: e.use_edge_sharp=False
  print('HANDS denser: faces',n0,'->',len(mesh.data.polygons))
# ---- target skeleton (Blender coords: +x his left, -y forward, z up)
J={'root':((0,0,0),(0,0.2,0),None),
 'DEF-hips':((0,0.01,0.235),(0,0.01,0.31),'root'),
 'DEF-spine.001':((0,0.01,0.31),(0,0.01,0.39),'DEF-hips'),
 'DEF-spine.002':((0,0.01,0.39),(0,0.01,0.47),'DEF-spine.001'),
 'DEF-spine.003':((0,0.01,0.47),(0,0.01,0.56),'DEF-spine.002'),
 'DEF-neck':((0,0.0,0.56),(0,0.0,0.605),'DEF-spine.003'),
 'DEF-head':((0,0.0,0.605),(0,0.0,1.05),'DEF-neck')}
for s,k in (('L',1),('R',-1)):
  P=lambda x,y,z:(x*k,y,z)
  J.update({f'DEF-shoulder.{s}':(P(0.03,0.0,0.52),P(0.165,0.01,0.495),'DEF-spine.003'),
   f'DEF-upper_arm.{s}':(P(0.165,0.01,0.495),P(0.222,0.005,0.425),f'DEF-shoulder.{s}'),
   f'DEF-forearm.{s}':(P(0.222,0.005,0.425),P(0.276,-0.03,0.385),f'DEF-upper_arm.{s}'),
   f'DEF-hand.{s}':(P(0.276,-0.03,0.385),P(0.37,-0.07,0.295),f'DEF-forearm.{s}'),
   f'DEF-thigh.{s}':(P(0.085,0.01,0.235),P(0.09,0.0,0.15),'DEF-hips'),
   f'DEF-shin.{s}':(P(0.09,0.0,0.15),P(0.10,0.005,0.075),f'DEF-thigh.{s}'),
   f'DEF-foot.{s}':(P(0.10,0.005,0.075),P(0.10,-0.10,0.03),f'DEF-shin.{s}'),
   f'DEF-toe.{s}':(P(0.10,-0.10,0.03),P(0.10,-0.155,0.03),f'DEF-foot.{s}')})
if OFF:
  for n,h,t in (('DEF-hips',(0,.01,.25),(0,.01,.325)),('DEF-spine.001',(0,.01,.325),(0,.01,.41)),('DEF-spine.002',(0,.01,.41),(0,.01,.495)),
    ('DEF-spine.003',(0,.01,.495),(0,.01,.59)),('DEF-neck',(0,0,.59),(0,0,.635)),('DEF-head',(0,0,.635),(0,0,1.08))): J[n]=(h,t,J[n][2])
  for s,k in (('L',1),('R',-1)):
    for n,h,t in (('shoulder',(.03,.01,.545),(.162,.018,.515)),('upper_arm',(.162,.018,.515),(.222,.0,.46)),('forearm',(.222,.0,.46),(.278,-.019,.408)),
      ('hand',(.278,-.019,.408),(.37,-.08,.33)),('thigh',(.085,.01,.25),(.088,.012,.16)),('shin',(.088,.012,.16),(.095,.02,.08)),
      ('foot',(.095,.02,.08),(.12,-.105,.03)),('toe',(.12,-.105,.03),(.13,-.165,.03))):
      n=f'DEF-{n}.{s}';J[n]=((h[0]*k,)+h[1:],(t[0]*k,)+t[1:],J[n][2])
# ---- fingers. Tips are measured on the model (arms down-out, palm forward, thumb up-forward) and snapped to the mesh; then
# everything goes by the distance along the skin from each tip, so fingers that touch are not taken for one.
import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import dijkstra
PV=np.array([tuple(v.co) for v in mesh.data.vertices])
_U,_inv=np.unique(np.round(PV,5),axis=0,return_inverse=True);_inv=_inv.ravel()
_e=np.sort(_inv[np.array([tuple(e.vertices) for e in mesh.data.edges])],1);_e=np.unique(_e[_e[:,0]!=_e[:,1]],axis=0)
_l=np.linalg.norm(_U[_e[:,0]]-_U[_e[:,1]],axis=1)
SKING=coo_matrix((np.r_[_l,_l],(np.r_[_e[:,0],_e[:,1]],np.r_[_e[:,1],_e[:,0]])),shape=(len(_U),)*2).tocsr()
DIGS=['thumb','f_index','f_middle','f_ring','f_pinky']
TIPS={'thumb':(.360,-.09,.425),'f_index':(.390,-.072,.330),'f_middle':(.373,-.077,.294),'f_ring':(.348,-.071,.277),'f_pinky':(.305,-.058,.264)}
if OFF: TIPS={'thumb':(.380,-.094,.450),'f_index':(.406,-.087,.346),'f_middle':(.386,-.094,.310),'f_ring':(.356,-.093,.290),'f_pinky':(.320,-.092,.286)}
FLEN={'thumb':.052,'f_index':.058,'f_middle':.058,'f_ring':.055,'f_pinky':.048}   # tip to knuckle
HANDF={};TIPD={}
for s,k in (('L',1),('R',-1)):
  w=np.array(J[f'DEF-hand.{s}'][0]);C={};ti=[]
  for f in DIGS:
    g=np.array(TIPS[f])*(k,1,1);d=(g-w)/np.linalg.norm(g-w);n=np.where(np.linalg.norm(_U-g,axis=1)<.012)[0];ti.append(n[np.argmax((_U[n]-w)@d)])
  D=dijkstra(SKING,indices=ti);TIPD[s]=D[:,_inv];own=D<=D.min(0)+1e-9
  for i,f in enumerate(DIGS):
    t=_U[ti[i]];b=(D[i]>.026)&(D[i]<.042)&own[i];c=_U[b].mean(0);d=(c-t)/np.linalg.norm(c-t);C[f]=(t+d*.004,t+d*FLEN[f])
  mid=(C['f_middle'][1]+C['f_ring'][1])/2;J[f'DEF-hand.{s}']=(tuple(w),tuple(mid),J[f'DEF-hand.{s}'][2])
  a=(mid-w)/np.linalg.norm(mid-w);n=np.cross(a,C['f_index'][1]-C['f_pinky'][1])*k;n/=np.linalg.norm(n);HANDF[s]={'':(a,n)}
  for f in DIGS:
    t,m=C[f]
    if f=='thumb': cm=w+(m-w)*.45;pts=[cm,m,m+(t-m)*.52,t];z=C['f_ring'][1]-m   # the thumb closes across the palm
    else: pts=[m,m+(t-m)*.45,m+(t-m)*.75,t];z=n
    HANDF[s][f]=z
    for i in range(3): J[f'DEF-{f}.0{i+1}.{s}']=(tuple(pts[i]),tuple(pts[i+1]),f'DEF-{f}.0{i}.{s}' if i else f'DEF-hand.{s}')
  print('FINGERS',s,'palm',n.round(2),{f:C[f][1].round(3).tolist() for f in DIGS})
FING=[n for n in J if '-f_' in n or '-thumb' in n]
ORDER=list(J)
ad=bpy.data.armatures.new('TinyRig');tgt=bpy.data.objects.new('Tiny',ad);sc.collection.objects.link(tgt)
bpy.context.view_layer.objects.active=tgt;bpy.ops.object.mode_set(mode='EDIT')
for n in ORDER:
  h,t,p=J[n];b=ad.edit_bones.new(n);b.head=h;b.tail=t
  if p: b.parent=ad.edit_bones[p]
  sb=src.data.bones.get(n)
  if n in FING: b.align_roll(Vector(HANDF[n[-1]][n[4:-5]]))   # z = palm normal: + turn about x curls the finger
  elif sb: b.align_roll((src.matrix_world.to_3x3()@sb.matrix_local.to_3x3()).col[2])
bpy.ops.object.mode_set(mode='OBJECT')
for n in FING: ad.bones[n].use_deform=False   # fingers touch each other: their weights are cut from the hand's below
# ---- bind with automatic weights
# proxy: watertight voxel copy gets the automatic weights, then they are copied to the real mesh
px=mesh.copy();px.data=mesh.data.copy();sc.collection.objects.link(px);px.name='proxy'
for o in bpy.data.objects: o.select_set(o==px)
bpy.context.view_layer.objects.active=px
r=px.modifiers.new('r','REMESH');r.mode='VOXEL';r.voxel_size=0.005;bpy.ops.object.modifier_apply(modifier='r')
# only the main piece: a stray bubble (8 vertices) makes bone heat fail for the whole body
import bmesh
from scipy.sparse.csgraph import connected_components
_E=np.array([tuple(e.vertices) for e in px.data.edges]);_nc,_lb=connected_components(coo_matrix((np.ones(len(_E)),(_E[:,0],_E[:,1])),shape=(len(px.data.vertices),)*2))
if _nc>1:
  bm=bmesh.new();bm.from_mesh(px.data);bm.verts.ensure_lookup_table();big=np.bincount(_lb).argmax()
  bmesh.ops.delete(bm,geom=[bm.verts[i] for i in np.where(_lb!=big)[0]],context='VERTS');bm.to_mesh(px.data);bm.free()
print('PROXY verts',len(px.data.vertices),'pieces',_nc)
for o in bpy.data.objects: o.select_set(o in (px,tgt))
bpy.context.view_layer.objects.active=tgt
bpy.ops.object.parent_set(type='ARMATURE_AUTO')
pz=sum(1 for v in px.data.vertices if sum(g.weight for g in v.groups)<1e-4);print('PROXY unweighted',pz);assert pz<100
for g in px.vertex_groups: mesh.vertex_groups.new(name=g.name)
dt=mesh.modifiers.new('dt','DATA_TRANSFER');dt.object=px;dt.use_vert_data=True;dt.data_types_verts={'VGROUP_WEIGHTS'};dt.vert_mapping='POLYINTERP_NEAREST'
dt.layers_vgroup_select_src='ALL';dt.layers_vgroup_select_dst='NAME'
for o in bpy.data.objects: o.select_set(o==mesh)
bpy.context.view_layer.objects.active=mesh;bpy.ops.object.modifier_apply(modifier='dt')
bpy.data.objects.remove(px)
mesh.parent=tgt;am=mesh.modifiers.new('arm','ARMATURE');am.object=tgt
for n in FING: ad.bones[n].use_deform=True
# finger weights: the hand's weight goes to the finger whose tip is nearest along the skin, from the knuckle on
def ss(a,b,x):
  t=np.clip((x-a)/(b-a),0,1);return t*t*(3-2*t)
# the hand belongs to the arm only: bone heat gave a few palm vertices to the hips (the palm hangs by the belt) - past the
# wrist every weight goes to the hand; at the wrist only arm bones stay
for s in 'LR':
  w0=np.array(J[f'DEF-hand.{s}'][0]);w1=np.array(J[f'DEF-hand.{s}'][1]);ax=(w1-w0)/np.linalg.norm(w1-w0)
  keep={mesh.vertex_groups[f'DEF-{b}.{s}'].index for b in ('forearm','hand')};hg=mesh.vertex_groups[f'DEF-hand.{s}'];nfix=0
  for v in mesh.data.vertices:
    d=np.array(v.co)-w0;t=d@ax
    if t<-0.012 or np.linalg.norm(d-ax*t)>0.11 or abs(v.co.x)<0.255: continue
    gs=[(g.group,g.weight) for g in v.groups if g.weight>0]
    if t>0.008: new={hg.index:1.0}
    else:
      new={g:w for g,w in gs if g in keep};tot=sum(new.values())
      new={g:w/tot for g,w in new.items()} if tot>1e-6 else {hg.index:1.0}
    if any(g not in new for g,_ in gs): nfix+=1
    for g,_ in gs:
      if g not in new: mesh.vertex_groups[g].remove([v.index])
    for g,w in new.items(): mesh.vertex_groups[g].add([v.index],w,'REPLACE')
  print('HAND only arm',s,nfix)
for s in 'LR':
  hg=mesh.vertex_groups[f'DEF-hand.{s}'];idx=[];wh=[]
  for v in mesh.data.vertices:
    for g in v.groups:
      if g.group==hg.index and g.weight>1e-4: idx.append(v.index);wh.append(g.weight)
  idx=np.array(idx);wh=np.array(wh);X=PV[idx];D=TIPD[s][:,idx];sh=np.exp(-(D-D.min(0))/.003);sh/=sh.sum(0);tot=np.zeros(len(X));add={}
  for i,f in enumerate(DIGS):
    pts=[np.array(J[f'DEF-{f}.01.{s}'][0])]+[np.array(J[f'DEF-{f}.0{j}.{s}'][1]) for j in (1,2,3)]
    L=[np.linalg.norm(pts[j+1]-pts[j]) for j in range(3)];ks=np.r_[0,np.cumsum(L)]
    def along(j): return (X-pts[j])@((pts[j+1]-pts[j])/L[j])
    b1=ss(-.005,.005,along(1));b2=ss(-.004,.004,along(2))*b1
    base=along(0);gate=np.maximum(ss(.004,.026,base) if f=='thumb' else ss(-.004,.016,base),b1)
    gate=gate*(D[i]<ks[-1]+.035);wf=wh*sh[i]*gate;tot+=sh[i]*gate
    for j,q in enumerate((1-b1,b1-b2,b2)): add[f'DEF-{f}.0{j+1}.{s}']=wf*q
  for nm,ww in add.items():
    g=mesh.vertex_groups.get(nm) or mesh.vertex_groups.new(name=nm)
    for vi,x in zip(idx,ww):
      if x>1e-3: g.add([int(vi)],float(x),'REPLACE')
  for vi,x in zip(idx,wh*(1-tot)):
    if x>1e-3: hg.add([int(vi)],float(x),'REPLACE')
    else: hg.remove([int(vi)])
  print('FINGER WEIGHTS',s,'hand verts',len(idx),'in fingers',int((tot>0.5).sum()))
zero=sum(1 for v in mesh.data.vertices if sum(g.weight for g in v.groups)<1e-4)
print('BIND groups',len(mesh.vertex_groups),'unweighted',zero,'of',len(mesh.data.vertices))

# ---- the hood stays on the shoulders when the head turns (bone heat ties its rim to the head)
def texcolor():   # base colour at every vertex
  im=[n.image for n in mesh.data.materials[0].node_tree.nodes if n.type=='TEX_IMAGE' and any(l.to_socket.name=='Base Color' for o in n.outputs for l in o.links)][0]
  w,h=im.size;px=np.array(im.pixels[:]).reshape(h,w,4);C=np.zeros((len(mesh.data.vertices),3));uv=np.array([tuple(l.uv) for l in mesh.data.uv_layers[0].data]);vi=np.array([l.vertex_index for l in mesh.data.loops])
  C[vi]=px[(np.clip(uv[:,1]%1,0,.9999)*h).astype(int),(np.clip(uv[:,0]%1,0,.9999)*w).astype(int),:3];return C
if OFF:
  VC=texcolor();hd=[mesh.vertex_groups['DEF-head'],mesh.vertex_groups['DEF-neck']];sp=mesh.vertex_groups['DEF-spine.003'];nh=0
  for v in mesh.data.vertices:
    c=VC[v.index]
    if .5<v.co.z<.69 and c[2]>c[0]*1.15:
      w=sum(g.weight for g in v.groups if g.group in (hd[0].index,hd[1].index))
      if w>0:
        for g in hd: g.remove([v.index])
        sp.add([v.index],w,'ADD');nh+=1
  print('HOOD verts freed from the head',nh)
# ---- face: brow bones, lid bones (lids turn about the eye centre like real lids), logo on the helmet
EYES={'L':((0.079,-0.102,0.745),0.053,(0.091,0.745)),'R':((-0.081,-0.102,0.745),0.053,(-0.091,0.745))}
BROW={'L':(0.093,-0.168,0.815),'R':(-0.093,-0.168,0.815)}
if OFF:
  EYES={'L':((.0832,-.0986,.7841),.05,(.096,.786)),'R':((-.0801,-.0981,.784),.05,(-.093,.786))}
  BROW={'L':(.1006,-.158,.856),'R':(-.1006,-.153,.856)}
bpy.context.view_layer.objects.active=tgt;bpy.ops.object.mode_set(mode='EDIT')
for s in 'LR':
  b=ad.edit_bones.new('brow'+s);c=Vector(BROW[s]);b.head=c;b.tail=c+Vector((0,0,0.03));b.parent=ad.edit_bones['DEF-head']
  C,R,_=EYES[s];b=ad.edit_bones.new('lid'+s);b.head=C;b.tail=Vector(C)+Vector((0,-0.03,0));b.parent=ad.edit_bones['DEF-head']
bpy.ops.object.mode_set(mode='OBJECT')
import math
def ss(a,b,x):
  t=min(1,max(0,(x-a)/(b-a)));return t*t*(3-2*t)
hv=mesh.vertex_groups['DEF-head']
for s in 'LR':
  g=mesh.vertex_groups.new(name='brow'+s);c=BROW[s];n=0
  for v in mesh.data.vertices:
    x,y,z=v.co
    if y>-0.12 or abs(x-c[0])>0.09: continue
    e=math.hypot((x-c[0])/0.058,(z-c[2])/0.024);w=1-ss(0.9,1.7,e)
    if w>0: g.add([v.index],w,'REPLACE');hv.add([v.index],1-w,'REPLACE');n+=1
  print('BROW',s,n)
SKIN=(0.93,0.74,0.60)
for s in 'LR':
  C,R,(ox,oz)=EYES[s];C=Vector(C);a,bb=(0.045,0.0435) if OFF else (0.050,0.047)
  R=max((v.co-C).length for v in mesh.data.vertices if v.co.y<C.y and ((v.co.x-ox)/a)**2+((v.co.z-oz)/bb)**2<(0.6 if OFF else 1.0))+0.0022
  print('LID R',s,round(R,4))
  verts=[];faces=[];NR,NA=14,64;lashF=[]
  verts.append((ox,oz))
  for j in range(1,NR+1):
    rr=j/NR
    for i in range(NA):
      ph=2*math.pi*i/NA;verts.append((ox+a*1.03*rr*math.cos(ph),oz+bb*1.03*rr*math.sin(ph)))
  for i in range(NA): faces.append((0,1+i,1+(i+1)%NA))
  for j in range(1,NR):
    for i in range(NA):
      p=1+(j-1)*NA+i;q=1+(j-1)*NA+(i+1)%NA;faces.append((p,q,q+NA,p+NA))
      if j>=NR-2 and math.sin(2*math.pi*(i+0.5)/NA)<-0.05: lashF.append(len(faces)-1)
  P3=[]
  for (x,z) in verts:
    u=x-C.x;w=z-C.z;q=max(1e-6,R*R-u*u-w*w);P3.append(tuple(C+Vector((u,-math.sqrt(q),w))))
  me=bpy.data.meshes.new('lidMesh'+s);me.from_pydata(P3,[],faces)
  # rest = open: turned up about the eye centre
  rot=Matrix.Translation(C)@Matrix.Rotation(math.radians(-150),4,'X')@Matrix.Translation(-C)
  for nm,cc in (('lidSkin',(0.68,0.41,0.27,1)),('lidLash',(0.06,0.035,0.025,1))):
    mt=bpy.data.materials.get(nm)
    if not mt:
      mt=bpy.data.materials.new(nm);mt.use_nodes=True;bsd=mt.node_tree.nodes['Principled BSDF'];bsd.inputs['Base Color'].default_value=cc;bsd.inputs['Roughness'].default_value=0.55
    me.materials.append(mt)
  for k in lashF: me.polygons[k].material_index=1
  me.transform(rot)

  ob=bpy.data.objects.new('lidMesh'+s,me);sc.collection.objects.link(ob);ob.parent=tgt
  vg=ob.vertex_groups.new(name='lid'+s);vg.add(list(range(len(me.vertices))),1.0,'REPLACE');am=ob.modifiers.new('arm','ARMATURE');am.object=tgt
if not OFF:
  # logo: a fine grid projected onto the helmet front
  LW=0.30;LH=LW*213/560;LZ=0.945
  bpy.ops.mesh.primitive_grid_add(x_subdivisions=90,y_subdivisions=36,size=1);lg=bpy.context.object;lg.name='logo';lg.data.name='logo'
  lg.scale=(LW,LH,1);lg.rotation_euler=(math.radians(90),0,0);lg.location=(0,-0.5,LZ)
  bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
  sw=lg.modifiers.new('sw','SHRINKWRAP');sw.target=mesh;sw.wrap_method='PROJECT';sw.use_project_y=True;sw.use_negative_direction=True;sw.use_positive_direction=True;sw.offset=0.0012
  bpy.ops.object.modifier_apply(modifier='sw')
  img=bpy.data.images.load('/home/user/Tiny-craftsman/assets/brand/logo-stack-dark.png')
  mat=bpy.data.materials.new('logo');mat.use_nodes=True;nt=mat.node_tree;bs=nt.nodes['Principled BSDF'];tx=nt.nodes.new('ShaderNodeTexImage');tx.image=img
  nt.links.new(tx.outputs['Color'],bs.inputs['Base Color']);nt.links.new(tx.outputs['Alpha'],bs.inputs['Alpha']);bs.inputs['Roughness'].default_value=0.45
  try: mat.surface_render_method='BLENDED'
  except Exception: pass
  try: mat.blend_method='BLEND'
  except Exception: pass
  lg.data.materials.append(mat);lg.parent=tgt
  vg=lg.vertex_groups.new(name='DEF-head');vg.add(list(range(len(lg.data.vertices))),1.0,'REPLACE');am=lg.modifiers.new('arm','ARMATURE');am.object=tgt
print('FACE ok')
# ---- retarget: each bone's turn in the world from the recording's rest, laid on our bone. Hand and fingers keep the palm:
# our hand frame (along the hand, palm normal: forward) is mapped onto the recording's (along +x, palm down) whole, not only the
# direction, so a fist closes toward the palm and the thumb stays the thumb.
Rs0={n:(src.matrix_world@src.data.bones[n].matrix_local).to_quaternion() for n in ORDER if n in src.data.bones}
Bt={n:tgt.data.bones[n].matrix_local.copy() for n in ORDER}
def frame3(y,z):
  y=Vector(y).normalized();z=Vector(z);z=(z-y*z.dot(y)).normalized();x=y.cross(z);return Matrix((x,y,z)).transposed()
A={}
for n in ORDER:
  if n not in src.data.bones or n=='root': continue
  sb=src.data.bones[n];ds=(src.matrix_world.to_3x3()@(sb.tail_local-sb.head_local)).normalized()
  tb=tgt.data.bones[n];dt=(tb.tail_local-tb.head_local).normalized()
  s=n[-1]
  if n in FING or n.startswith(('DEF-hand.','DEF-forearm.')):
    hb=src.data.bones['DEF-hand.'+s];hd=(src.matrix_world.to_3x3()@(hb.tail_local-hb.head_local))
    Mh=(frame3(hd,(0,0,-1))@frame3(*HANDF[s]['']).transposed()).to_quaternion()
    A[n]=(Mh@dt).rotation_difference(ds)@Mh
    if 'forearm' in n: A[n]=dt.rotation_difference(ds).slerp(A[n],0.5)
  else: A[n]=dt.rotation_difference(ds)
hs0=(src.matrix_world@src.data.bones['DEF-hips'].head_local);SCALE=J['DEF-hips'][0][2]/hs0.z
KEEP=sys.argv[sys.argv.index('--')+1].split(',') if '--' in sys.argv else None
tgt.animation_data_create();IDLE={}

# ---- arms must not go through the body. Tiny's arms are short, his belly and head big; the recordings are of an adult.
# Each frame: the body (all but the arms) and the arm (forearm, hand, fingers) are skinned from the mesh's
# weights; the arm's depth inside the body is measured (signed distance to the nearest body points along their normals);
# where it is inside, the arm is turned at the shoulder - out to the side and/or forward/back - by the least angle that
# leaves a gap, then the turns are smoothed in time and checked again. The worst frame of every motion is printed.
from scipy.spatial import cKDTree
from scipy.ndimage import maximum_filter1d,gaussian_filter1d
BN=[n for n in ORDER if n!='root'];BI={n:i for i,n in enumerate(BN)}
ARMB={s:{f'DEF-upper_arm.{s}',f'DEF-forearm.{s}',f'DEF-hand.{s}'}|{n for n in FING if n.endswith(s)} for s in 'LR'}
gname={g.index:g.name for g in mesh.vertex_groups};WV=np.zeros((len(PV),len(BN)))
for v in mesh.data.vertices:
  for g in v.groups:
    nm=gname[g.group];nm='DEF-head' if nm.startswith('brow') else nm
    if nm in BI: WV[v.index,BI[nm]]+=g.weight
WV/=np.maximum(WV.sum(1,keepdims=True),1e-9);NV=np.array([tuple(v.normal) for v in mesh.data.vertices])
dom=np.array(BN)[WV.argmax(1)]
def thin(ix,c):
  k=np.floor(PV[ix]/c).astype(np.int64);_,u=np.unique(k,axis=0,return_index=True);return ix[np.sort(u)]
body=thin(np.where([d not in ARMB['L'] and d not in ARMB['R'] for d in dom])[0],0.012)
ARMP={}
for s in 'LR':
  ARMP[s]=thin(np.where([d in ARMB[s] and d!=f'DEF-upper_arm.{s}' for d in dom])[0],0.005)   # the upper arm meets the body at the armpit
print('COLLIDE body pts',len(body),'arm pts',len(ARMP['L']),len(ARMP['R']))
BtI=np.array([np.array(Bt[n].inverted()) for n in BN])
def skin(posed,ix,nrm=False):
  S=np.array([np.array(posed[n]) for n in BN])@BtI
  X=np.einsum('bij,nj->bni',S[:,:3,:3],PV[ix])+S[:,None,:3,3];P=np.einsum('nb,bni->ni',WV[ix],X)
  if not nrm: return P
  N=np.einsum('nb,bni->ni',WV[ix],np.einsum('bij,nj->bni',S[:,:3,:3],NV[ix]));return P,N/np.linalg.norm(N,axis=1,keepdims=True)
def depth(tree,BP,BNm,Q):   # deepest arm point inside the body, m (<0: the least gap); only near the surface (3.5 cm) - farther,
  d,i=tree.query(Q,k=5);p=BP[i].mean(1);n=BNm[i].sum(1);n/=np.linalg.norm(n,axis=1,keepdims=True)   # normals lie
  s=np.einsum('nj,nj->n',Q-p,n);s=np.where(d[:,0]<0.035,s,np.maximum(s,d[:,0]));return -s.min()
def rotM(ax,deg,j):
  R=Matrix.Rotation(math.radians(deg),4,Vector(ax));return Matrix.Translation(Vector(j))@R@Matrix.Translation(-Vector(j))
CAND=sorted([(a,b) for a in range(0,76,3) for b in range(-45,46,3)],key=lambda c:c[0]+1.3*abs(c[1]))[1:]
GAP=0.0015;TOL=0.003
def axes(posed,s):
  R=posed['DEF-spine.003'].to_3x3();k=1 if s=='L' else -1
  return np.array(R@Vector((0,-1,0))),np.array(R@Vector((k,0,0))),np.array(posed[f'DEF-upper_arm.{s}'].translation)
def turn(posed,s,a,b):
  f,l,j=axes(posed,s);R=rotM(f,a,j)@rotM(l,b,j)
  for n in ARMB[s]: posed[n]=R@posed[n]   # new matrices: the recorded ones stay for draw()
def measure(frames):
  out={s:np.zeros(len(frames)) for s in 'LR'};need={s:np.zeros((len(frames),2)) for s in 'LR'}
  for fi,posed in enumerate(frames):
    BP,BNm=skin(posed,body,True);tree=cKDTree(BP)
    for s in 'LR':
      Q=skin(posed,ARMP[s]);out[s][fi]=dp=depth(tree,BP,BNm,Q)
      if dp<=-GAP: continue
      f,l,j=axes(posed,s);h=Q.mean(0)
      sa=1 if ((Matrix.Rotation(0.02,3,Vector(f))@Vector(h-j))-Vector(h-j)).dot(Vector(l))>0 else -1   # + a: arm out to the side
      for a,b in CAND:
        R=np.array((Matrix.Rotation(math.radians(sa*a),3,Vector(f))@Matrix.Rotation(math.radians(b),3,Vector(l))))
        if depth(tree,BP,BNm,(Q-j)@R.T+j)<=-GAP: need[s][fi]=(sa*a,b);break
      else: need[s][fi]=(sa*75,0)
  return out,need
# where turning at the shoulder is not enough or wrings the arm (a guard at the chin, a roll, a fall): the arm is drawn toward
# the pose it was modelled in (out from the body, always clear), by the least share that frees it
CHAIN={s:[f'DEF-upper_arm.{s}',f'DEF-forearm.{s}',f'DEF-hand.{s}']+[n for n in FING if n.endswith(s)] for s in 'LR'}
def drawn(posed,s,c):
  new={}
  for i,n in enumerate(CHAIN[s]):
    p=J[n][2];off=Bt[p].inverted()@Bt[n];loc=(posed[p]@off).inverted()@posed[n]
    if i<3: loc=Matrix.Translation(loc.translation)@loc.to_quaternion().slerp(Quaternion(),c).to_matrix().to_4x4()
    new[n]=new.get(p,posed[p])@off@loc
  return new
def draw(frames,name,loop):
  mode='wrap' if loop else 'nearest';top={}
  for s in 'LR':
    C=np.zeros(len(frames))
    for it in range(3):
      need=np.zeros(len(frames));worst=-9
      for fi,posed in enumerate(frames):
        BP,BNm=skin(posed,body,True);tree=cKDTree(BP);c=C[fi]
        def dp(c): return depth(tree,BP,BNm,skin({**posed,**drawn(posed,s,c)},ARMP[s]))
        d=dp(c);worst=max(worst,d)
        while d>-GAP and c<1: c=min(1,c+.05);d=dp(c)
        need[fi]=c
      if it and worst<=TOL: break
      C=np.maximum(C,np.minimum(1,gaussian_filter1d(maximum_filter1d(need,7,mode=mode),1.6,mode=mode)))
    for fi,posed in enumerate(frames): posed.update(drawn(posed,s,C[fi]))
    top[s]=C.max()
  d,_=measure(frames);w=max(d[s].max() for s in 'LR')
  print('DRAWN',name,'share max L %.2f R %.2f, worst %+.0f mm'%(top['L'],top['R'],w*1000),'' if w<=TOL else '  <-- STILL INSIDE',flush=True)
  return frames
def fix(frames,name,loop):
  orig=[dict(q) for q in frames]
  mode='wrap' if loop else 'nearest';d0,need=measure(frames);d1=d0;tot={s:np.zeros((len(frames),2)) for s in 'LR'}
  for it in range(4):
    if max(need[s].__abs__().max() for s in 'LR')==0: break
    for s in 'LR':
      inc=np.zeros_like(need[s])
      for c in (0,1):
        p=np.maximum(need[s][:,c],0);m=np.maximum(-need[s][:,c],0)
        p=gaussian_filter1d(maximum_filter1d(p,9,mode=mode),2.5,mode=mode);m=gaussian_filter1d(maximum_filter1d(m,9,mode=mode),2.5,mode=mode)
        inc[:,c]=np.where(p>=m,p,-m)
      inc[np.abs(inc)<0.3]=0;tot[s]+=inc
      for fi,posed in enumerate(frames):
        if inc[fi].any(): turn(posed,s,inc[fi][0],inc[fi][1])
    d1,need=measure(frames)
  rep=[]
  for s in 'LR':
    i0=int(d0[s].argmax());i1=int(d1[s].argmax())
    rep.append(f'{s}: was {">" if d0[s][i0]>.034 else ""}{d0[s][i0]*1000:+.0f} mm (f{i0}) -> {d1[s][i1]*1000:+.0f} mm (f{i1}), turn max {np.abs(tot[s]).max():.0f} deg')
  print('ARMS',name,' | '.join(rep),'' if max(d1[s].max() for s in 'LR')<=TOL else '  <-- STILL INSIDE',flush=True)
  if max(d1[s].max() for s in 'LR')>TOL or max(np.abs(tot[s]).max() for s in 'LR')>60:
    for q,o in zip(frames,orig): q.update(o)
    draw(frames,name,loop)
  return frames
# the check is plain arithmetic, so the motions go to the processor's cores (forked workers get the frames, send back numbers)
import multiprocessing as mp
JOBS=[]
def _job(i): name,fr,loop=JOBS[i];fix(fr,name,loop);return np.array([[np.array(q[n]) for n in ORDER] for q in fr])
def fix_all(jobs):
  JOBS[:]=jobs
  with mp.get_context('fork').Pool(min(len(jobs),mp.cpu_count())) as P: res=P.map(_job,range(len(jobs)),chunksize=1)
  return [(j[0],[{n:Matrix(a[i].tolist()) for i,n in enumerate(ORDER)} for a in r]) for j,r in zip(jobs,res)]
def write(name,frames):
  na=bpy.data.actions.new(name);tgt.animation_data.action=na;prev={}
  for f,posed in enumerate(frames):
    for n in ORDER:
      if n=='root': continue
      p=J[n][2];pb=tgt.pose.bones[n];basis=(posed[p]@(Bt[p].inverted()@Bt[n])).inverted()@posed[n];q=basis.to_quaternion()
      if n in prev: q.make_compatible(prev[n])
      prev[n]=q;pb.rotation_mode='QUATERNION';pb.rotation_quaternion=q;pb.keyframe_insert('rotation_quaternion',frame=f,group=n)
      if n=='DEF-hips': pb.location=basis.translation;pb.keyframe_insert('location',frame=f,group=n)
  tr=tgt.animation_data.nla_tracks.new();tr.name=name;tr.strips.new(name,0,na);tgt.animation_data.action=None
rest={n:Bt[n].copy() for n in ORDER};BP,BNm=skin(rest,body,True)
print('REST depth L %.1f mm R %.1f mm'%tuple(depth(cKDTree(BP),BP,BNm,skin(rest,ARMP[s]))*1000 for s in 'LR'))
import os
if os.environ.get('RIG_DUMP'):
  np.savez('collide.npz',PV=PV,NV=NV,WV=WV,body=body,AL=ARMP['L'],AR=ARMP['R'],dom=dom);sys.exit(0)
todo=[]
for act in ACTS:
  if KEEP and act.name not in KEEP: continue
  src.animation_data.action=act
  f0,f1=int(act.frame_range[0]),int(act.frame_range[1]);frames=[]
  for f in range(f0,f1+1):
    sc.frame_set(f);posed={}
    for n in ORDER:
      p=J[n][2]
      if n=='root': posed[n]=Bt[n].copy();continue
      base=posed[p]@(Bt[p].inverted()@Bt[n])
      Rs=(src.matrix_world@src.pose.bones[n].matrix).to_quaternion()
      W=Rs@Rs0[n].inverted()@A[n]@Bt[n].to_quaternion()
      pos=base.translation.copy()
      if n=='DEF-hips':
        hs=(src.matrix_world@src.pose.bones[n].matrix).translation;pos=Bt[n].translation+(hs-hs0)*SCALE
      posed[n]=Matrix.Translation(pos)@W.to_matrix().to_4x4()
    frames.append(posed)
  if act.name=='A_TPose': write(act.name,frames)
  else: todo.append((act.name,frames,act.name.endswith('_Loop')))
for name,frames in fix_all(sorted(todo,key=lambda j:-len(j[1]))):
  if name=='Idle_Loop': IDLE=dict(enumerate(frames))
  write(name,frames)

# ---- gestures made for Tiny: over his idle, bones aimed at directions (Blender: +x his left, -y forward, +z up);
# fingers: ('curl', deg) = the joint bent from straight toward the palm; hand: ('palm', along, palm faces)
def PM(a,b): return ('palm',V(*a),V(*b))
def V(*a): return Vector(a).normalized()
def mir(v):
  if isinstance(v,Vector): return Vector((-v.x,v.y,v.z))
  if v[0]=='palm': return ('palm',mir(v[1]),mir(v[2]))
  if v[0]=='rot': return ('rot',Vector((-v[1].x,v[1].y,v[1].z)),-v[2])
  return v
def M(d): return {k.replace('.L','.R'):mir(v) for k,v in d.items()}
def both(d): r=dict(d);r.update(M(d));return r
DIG=('thumb','f_index','f_middle','f_ring','f_pinky')
def fingers(s,**c):   # c: digit=(j1,j2,j3) degrees; 'rest' for the others
  r={}
  for f in DIG:
    for i,a in enumerate(c.get(f,c.get('rest',(0,0,0)))): r[f'DEF-{f}.0{i+1}.{s}']=('curl',a)
  return r
OPEN=dict(rest=(4,6,4),thumb=(0,4,4));FIST=dict(rest=(85,90,55),thumb=(25,35,35))
LOOSE=dict(rest=(35,45,30),thumb=(10,20,15));POINT=dict(FIST,f_index=(0,0,0))
P={}
P['waveA']={'DEF-upper_arm.L':V(0.95,-0.2,0.25),'DEF-forearm.L':V(0.7,-0.3,0.65),'DEF-hand.L':PM((0.6,-0.2,0.78),(0,-1,0)),'DEF-head':V(-0.1,0,1),**fingers('L',**OPEN)}
P['waveB']=dict(P['waveA'],**{'DEF-forearm.L':V(0.35,-0.35,0.87),'DEF-hand.L':PM((0.05,-0.2,0.98),(0,-1,0))})
P['point']={'DEF-upper_arm.R':V(-0.9,-0.35,0.12),'DEF-forearm.R':V(-0.9,-0.4,0.15),'DEF-hand.R':PM((-0.9,-0.4,0.15),(0,0,-1)),'DEF-head':('rot',V(0,0,1),-12),'DEF-spine.003':('rot',V(0,0,1),-8),**fingers('R',**POINT)}
P['think']={'DEF-upper_arm.R':V(-0.35,-0.8,-0.35),'DEF-forearm.R':V(0.3,-0.6,0.7),'DEF-hand.R':V(0.6,-0.2,0.75),'DEF-head':V(0.1,-0.05,1),**fingers('R',rest=(60,75,45),f_index=(20,30,20),thumb=(10,15,15))}
P['shrug']=both({'DEF-shoulder.L':V(1,0,0.45),'DEF-upper_arm.L':V(0.45,-0.2,-0.87),'DEF-forearm.L':V(0.75,-0.6,0.2),'DEF-hand.L':PM((0.85,-0.5,0.1),(-0.1,-0.25,1)),**fingers('L',**OPEN)});P['shrug']['DEF-head']=V(0.2,0,1)
P['armsOut']=both({'DEF-upper_arm.L':V(0.9,-0.35,0.25),'DEF-forearm.L':V(0.85,-0.4,0.35),'DEF-hand.L':PM((0.85,-0.35,0.4),(-0.3,-0.6,0.7)),**fingers('L',rest=(2,4,3))});P['armsOut'].update({'DEF-spine.003':V(0,0.12,1),'DEF-head':V(0,0.12,1)})
P['cheer']=both({'DEF-upper_arm.L':V(0.9,-0.2,0.4),'DEF-forearm.L':V(0.45,-0.25,0.86),'DEF-hand.L':PM((0.3,-0.2,0.93),(-0.2,-1,0)),**fingers('L',**FIST)});P['cheer']['DEF-head']=V(0,0.1,1)
P['cheer2']=both({'DEF-upper_arm.L':V(0.95,-0.2,0.15),'DEF-forearm.L':V(0.6,-0.3,0.74),'DEF-hand.L':PM((0.45,-0.25,0.86),(-0.2,-1,0)),**fingers('L',**FIST)});P['cheer2']['DEF-head']=V(0,0.05,1)
P['scared']=both({'DEF-shoulder.L':V(1,0,0.4),'DEF-upper_arm.L':V(0.6,-0.7,-0.4),'DEF-forearm.L':V(0.15,-0.55,0.8),'DEF-hand.L':PM((0.1,-0.3,0.95),(0,-1,-0.2)),**fingers('L',rest=(8,18,14),thumb=(0,5,5))});P['scared'].update({'DEF-spine.003':V(0,0.2,1),'DEF-head':V(0,0.15,1)})
P['nod']={'DEF-head':V(0,-0.35,1)}
P['noL']={'DEF-head':('rot',V(0,0,1),24)};P['noR']={'DEF-head':('rot',V(0,0,1),-24)}
P['hips']=both({'DEF-upper_arm.L':V(0.75,0.35,-0.56),'DEF-forearm.L':V(0.0,-0.35,-0.94),'DEF-hand.L':V(-0.6,-0.4,-0.7),**fingers('L',rest=(60,75,45),thumb=(10,20,20))});P['hips'].update({'DEF-spine.003':V(0,0.08,1),'DEF-head':V(0,0.08,1)})
# poses that touch the body: knuckles brought to a point (at rest, carried by a bone) without going in; short arms, so solved
REACH={'think':[('R','DEF-head',(-0.05,-0.17,0.60))],'hips':[('L','DEF-hips',(0.17,-0.05,0.33)),('R','DEF-hips',(-0.17,-0.05,0.33))]}
if OFF: REACH={'think':[('R','DEF-head',(-0.10,-0.185,0.62))],'hips':[('L','DEF-hips',(0.175,-0.05,0.355)),('R','DEF-hips',(-0.175,-0.05,0.355))]}
G={'Wave':[(0,None),(0.35,'waveA'),(0.6,'waveB'),(0.85,'waveA'),(1.1,'waveB'),(1.35,'waveA'),(1.9,None)],
 'Point':[(0,None),(0.4,'point'),(1.8,'point'),(2.2,None)],
 'Think':[(0,None),(0.6,'think'),(2.6,'think'),(3.1,None)],
 'Shrug':[(0,None),(0.3,'shrug'),(1.3,'shrug'),(1.7,None)],
 'ArmsOut':[(0,None),(0.45,'armsOut'),(1.8,'armsOut'),(2.3,None)],
 'Cheer':[(0,None),(0.3,'cheer'),(0.6,'cheer2'),(0.9,'cheer'),(1.2,'cheer2'),(1.5,'cheer'),(1.9,None)],
 'Scared':[(0,None),(0.15,'scared'),(1.6,'scared'),(2.1,None)],
 'Nod':[(0,None),(0.2,'nod'),(0.4,None),(0.6,'nod'),(0.85,None)],
 'ShakeHead':[(0,None),(0.2,'noL'),(0.45,'noR'),(0.7,'noL'),(0.95,'noR'),(1.2,None)],
 'HandsOnHips':[(0,None),(0.4,'hips'),(2.0,'hips'),(2.4,None)]}
def pose(base,ks):   # idle frame + [(pose name, weight)]
  posed={}
  for n in ORDER:
    p=J[n][2]
    if n=='root': posed[n]=Bt['root'].copy();continue
    off=Bt[p].inverted()@Bt[n];cur=posed[p]@off@((base[p]@off).inverted()@base[n]);Wq=cur.to_quaternion();res=Wq.copy()
    for key,wt in ks:
      if not key or wt<=0 or n not in P[key]: continue
      spec=P[key][n]
      if isinstance(spec,Vector): tq=(Wq@Vector((0,1,0))).rotation_difference(spec)@Wq
      elif spec[0]=='curl': tq=(posed[p]@off).to_quaternion()@Quaternion((1,0,0),math.radians(spec[1]))
      elif spec[0]=='palm': tq=(frame3(spec[1],spec[2])@frame3(*HANDF[n[-1]]['']).transposed()).to_quaternion()@Bt[n].to_quaternion()
      else: tq=Quaternion(spec[1],math.radians(spec[2]))@Wq
      hs=P[key].get(n.replace('forearm','hand')) if 'forearm' in n else None
      if isinstance(hs,tuple):   # the forearm takes half of the palm's turn
        ax=tq@Vector((0,1,0));c=(tq@Bt[n].to_quaternion().inverted())@Vector(HANDF[n[-1]][''][1]);d=hs[2]
        c=c-ax*c.dot(ax);d=d-ax*d.dot(ax);tq=Quaternion(ax,math.atan2(ax.dot(c.cross(d)),c.dot(d))/2)@tq
      res=res.slerp(tq,wt)
    posed[n]=Matrix.Translation(cur.translation)@res.to_matrix().to_4x4()
  return posed
def solve(key):
  rng=np.random.default_rng(3)
  for s,bone,pt in REACH[key]:
    nm=[f'DEF-{b}.{s}' for b in ('upper_arm','forearm','hand')];v0=[P[key][n].copy() for n in nm]
    q=pose(IDLE[0],[(key,1)]);BP,BNm=skin(q,body,True);tree=cKDTree(BP);T=q[bone]@Bt[bone].inverted()@Vector(pt)
    def cost(v):
      P[key].update(zip(nm,v));q=pose(IDLE[0],[(key,1)]);dp=depth(tree,BP,BNm,skin(q,ARMP[s]))
      return (q[f'DEF-f_middle.01.{s}'].translation-T).length+20*max(0,dp+.003)+.012*sum((a-b).length for a,b in zip(v,v0)),dp
    best=v0;cb,dp=cost(best);sg=.35
    for it in range(500):
      v=[(a+Vector(rng.normal(0,sg,3))).normalized() for a in best];c,d=cost(v)
      if c<cb: best,cb,dp=v,c,d
      sg=max(.04,sg*.995)
    cost(best);print('REACH',key,s,'cost %.3f depth %.1f mm'%(cb,dp*1000),[tuple(round(x,2) for x in a) for a in best])
if IDLE and (not KEEP or 'gestures' in KEEP):
  for key in REACH: solve(key)
  fps=sc.render.fps;ilen=len(IDLE)
  def ssf(x): x=min(1,max(0,x));return x*x*(3-2*x)
  todo=[]
  for gname,keys in G.items():
    n1=int(keys[-1][0]*fps);frames=[]
    for f in range(n1+1):
      t=f/fps;i=0
      while i<len(keys)-1 and keys[i+1][0]<=t: i+=1
      a,b=keys[i],keys[min(i+1,len(keys)-1)];w=1 if a is b else ssf((t-a[0])/(b[0]-a[0]))
      frames.append(pose(IDLE[f%ilen],[(a[1],1),(b[1],w)] if a[1] and b[1] else [(a[1],1-w),(b[1],w)]))
    todo.append((gname,frames,False))
  for name,frames in fix_all(todo): write(name,frames)
tgt.animation_data.use_nla=True
# ---- shape key 'cap': hair above the helmet's rim pressed inside its shell (helmet.json: the shell's inner radii by direction)
if OFF and os.path.exists('helmet.npz'):
  h=np.load('helmet.npz');c=h['c'];R=h['R'];na,ne=R.shape;mesh.shape_key_add(name='Basis');k=mesh.shape_key_add(name='cap');k.value=0;nc=0
  for v in mesh.data.vertices:
    d=np.array(v.co)-c;r0=np.linalg.norm(d)
    if v.co.z<.74 or r0<.05: continue
    az=(math.atan2(d[1],d[0])/(2*math.pi)%1)*na;el=(math.asin(d[2]/r0)/math.pi+.5)*(ne-1)
    i,j=int(az)%na,min(int(el),ne-2);u,w=az-int(az),el-j;q=(R[i,j]*(1-u)+R[(i+1)%na,j]*u)*(1-w)+(R[i,j+1]*(1-u)+R[(i+1)%na,j+1]*u)*w
    if q>0 and r0>q*.965: k.data[v.index].co=Vector(c+d*(q*.965/r0));nc+=1
  print('CAP hair verts pressed',nc)
for pb in tgt.pose.bones: pb.rotation_quaternion=(1,0,0,0);pb.location=(0,0,0)
bpy.data.objects.remove(src)
for o in bpy.data.objects: o.select_set(o.type in ('MESH','ARMATURE'))
bpy.ops.export_scene.gltf(filepath='tiny_anim.glb',use_selection=True,export_animation_mode='NLA_TRACKS',export_image_format='WEBP',export_skins=True,export_def_bones=False,export_yup=True)
print('DONE')
