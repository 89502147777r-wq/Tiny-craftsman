# Tiny's rig: run with Blender's Python module (pip install bpy) from a folder that holds
#   t.glb  - the generated model reduced (gltf-transform weld; simplify --ratio 0.1; resize 2048; webp)
#   ual/a/ - git clone https://github.com/J-Ponzo/gltf-universal-animation-library (Quaternius UAL, CC0)
# python3 -c "import sys,runpy;sys.argv=['rig.py','--','Idle_Loop,Walk_Loop,...,gestures'];runpy.run_path('rig.py')"
# then: gltf-transform meshopt tiny_anim.glb assets/models/hero/tiny.glb
# Joints, eyes and brows are measured for this model (front.py casts a front colour/depth map of the head).
import bpy, sys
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
ORDER=list(J)
ad=bpy.data.armatures.new('TinyRig');tgt=bpy.data.objects.new('Tiny',ad);sc.collection.objects.link(tgt)
bpy.context.view_layer.objects.active=tgt;bpy.ops.object.mode_set(mode='EDIT')
for n in ORDER:
  h,t,p=J[n];b=ad.edit_bones.new(n);b.head=h;b.tail=t
  if p: b.parent=ad.edit_bones[p]
  sb=src.data.bones.get(n)
  if sb: b.align_roll((src.matrix_world.to_3x3()@sb.matrix_local.to_3x3()).col[2])
bpy.ops.object.mode_set(mode='OBJECT')
# ---- bind with automatic weights
# proxy: watertight voxel copy gets the automatic weights, then they are copied to the real mesh
px=mesh.copy();px.data=mesh.data.copy();sc.collection.objects.link(px);px.name='proxy'
for o in bpy.data.objects: o.select_set(o==px)
bpy.context.view_layer.objects.active=px
r=px.modifiers.new('r','REMESH');r.mode='VOXEL';r.voxel_size=0.005;bpy.ops.object.modifier_apply(modifier='r')
print('PROXY verts',len(px.data.vertices))
for o in bpy.data.objects: o.select_set(o in (px,tgt))
bpy.context.view_layer.objects.active=tgt
bpy.ops.object.parent_set(type='ARMATURE_AUTO')
pz=sum(1 for v in px.data.vertices if sum(g.weight for g in v.groups)<1e-4);print('PROXY unweighted',pz)
for g in px.vertex_groups: mesh.vertex_groups.new(name=g.name)
dt=mesh.modifiers.new('dt','DATA_TRANSFER');dt.object=px;dt.use_vert_data=True;dt.data_types_verts={'VGROUP_WEIGHTS'};dt.vert_mapping='POLYINTERP_NEAREST'
dt.layers_vgroup_select_src='ALL';dt.layers_vgroup_select_dst='NAME'
for o in bpy.data.objects: o.select_set(o==mesh)
bpy.context.view_layer.objects.active=mesh;bpy.ops.object.modifier_apply(modifier='dt')
bpy.data.objects.remove(px)
mesh.parent=tgt;am=mesh.modifiers.new('arm','ARMATURE');am.object=tgt
zero=sum(1 for v in mesh.data.vertices if sum(g.weight for g in v.groups)<1e-4)
print('BIND groups',len(mesh.vertex_groups),'unweighted',zero,'of',len(mesh.data.vertices))

# ---- face: brow bones, lid bones (lids turn about the eye centre like real lids), logo on the helmet
EYES={'L':((0.079,-0.102,0.745),0.053,(0.091,0.745)),'R':((-0.081,-0.102,0.745),0.053,(-0.091,0.745))}
BROW={'L':(0.093,-0.168,0.815),'R':(-0.093,-0.168,0.815)}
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
  C,R,(ox,oz)=EYES[s];C=Vector(C);a,bb=0.050,0.047
  R=max((v.co-C).length for v in mesh.data.vertices if v.co.y<C.y and ((v.co.x-ox)/a)**2+((v.co.z-oz)/bb)**2<1.0)+0.0022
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
# ---- retarget
Rs0={n:(src.matrix_world@src.data.bones[n].matrix_local).to_quaternion() for n in ORDER if n in src.data.bones}
Bt={n:tgt.data.bones[n].matrix_local.copy() for n in ORDER}
A={}
for n in ORDER:
  if n not in src.data.bones or n=='root': continue
  sb=src.data.bones[n];ds=(src.matrix_world.to_3x3()@(sb.tail_local-sb.head_local)).normalized()
  tb=tgt.data.bones[n];dt=(tb.tail_local-tb.head_local).normalized()
  A[n]=dt.rotation_difference(ds)
hs0=(src.matrix_world@src.data.bones['DEF-hips'].head_local);SCALE=0.235/hs0.z
KEEP=sys.argv[sys.argv.index('--')+1].split(',') if '--' in sys.argv else None
tgt.animation_data_create();IDLE={}
for act in ACTS:
  if KEEP and act.name not in KEEP: continue
  src.animation_data.action=act
  na=bpy.data.actions.new(act.name);tgt.animation_data.action=na
  f0,f1=int(act.frame_range[0]),int(act.frame_range[1]);prev={}
  for f in range(f0,f1+1):
    sc.frame_set(f);posed={}
    for n in ORDER:
      pb=tgt.pose.bones[n];p=J[n][2]
      if n=='root': posed[n]=Bt[n].copy();continue
      off=Bt[p].inverted()@Bt[n];base=posed[p]@off
      Rs=(src.matrix_world@src.pose.bones[n].matrix).to_quaternion()
      W=Rs@Rs0[n].inverted()@A[n]@Bt[n].to_quaternion()
      pos=base.translation.copy()
      if n=='DEF-hips':
        hs=(src.matrix_world@src.pose.bones[n].matrix).translation;pos=Bt[n].translation+(hs-hs0)*SCALE
      M=Matrix.Translation(pos)@W.to_matrix().to_4x4();posed[n]=M
      if act.name=='Idle_Loop': IDLE.setdefault(f-f0,{})[n]=M.copy()
      basis=base.inverted()@M;q=basis.to_quaternion()
      if n in prev: q.make_compatible(prev[n])
      prev[n]=q;pb.rotation_mode='QUATERNION';pb.rotation_quaternion=q
      pb.keyframe_insert('rotation_quaternion',frame=f-f0,group=n)
      if n=='DEF-hips': pb.location=basis.translation;pb.keyframe_insert('location',frame=f-f0,group=n)
  tr=tgt.animation_data.nla_tracks.new();tr.name=act.name;tr.strips.new(act.name,0,na);tgt.animation_data.action=None
  print('ANIM',act.name,f1-f0+1)

# ---- gestures made for Tiny: over his idle, bones aimed at directions (Blender: +x his left, -y forward, +z up)
def V(*a): return Vector(a).normalized()
def M(d): return {k.replace('.L','.R'):(Vector((-v.x,v.y,v.z)) if isinstance(v,Vector) else ('rot',Vector((-v[1].x,v[1].y,v[1].z)),-v[2])) for k,v in d.items()}
def both(d): r=dict(d);r.update(M(d));return r
P={}
P['waveA']={'DEF-upper_arm.L':V(0.75,-0.15,0.65),'DEF-forearm.L':V(0.42,-0.25,0.87),'DEF-hand.L':V(0.42,-0.25,0.87),'DEF-head':V(-0.1,0,1)}
P['waveB']=dict(P['waveA'],**{'DEF-forearm.L':V(-0.05,-0.25,0.97),'DEF-hand.L':V(-0.1,-0.25,0.96)})
P['point']={'DEF-upper_arm.R':V(-0.8,-0.55,0.22),'DEF-forearm.R':V(-0.75,-0.6,0.2),'DEF-hand.R':V(-0.72,-0.66,0.18),'DEF-head':('rot',V(0,0,1),-12),'DEF-spine.003':('rot',V(0,0,1),-8)}
P['think']={'DEF-upper_arm.R':V(-0.05,-0.85,-0.5),'DEF-forearm.R':V(0.45,-0.35,0.82),'DEF-hand.R':V(0.6,-0.5,0.62),
  'DEF-upper_arm.L':V(0.15,-0.3,-0.94),'DEF-forearm.L':V(-0.85,-0.45,0.1),'DEF-hand.L':V(-0.9,-0.4,0.1),'DEF-head':V(0.14,-0.08,1)}
P['shrug']=both({'DEF-shoulder.L':V(1,0,0.45),'DEF-upper_arm.L':V(0.45,-0.2,-0.87),'DEF-forearm.L':V(0.75,-0.6,0.2),'DEF-hand.L':V(0.8,-0.55,0.25)});P['shrug']['DEF-head']=V(0.2,0,1)
P['armsOut']=both({'DEF-upper_arm.L':V(0.9,-0.35,0.25),'DEF-forearm.L':V(0.85,-0.4,0.35),'DEF-hand.L':V(0.8,-0.4,0.45)});P['armsOut'].update({'DEF-spine.003':V(0,0.12,1),'DEF-head':V(0,0.12,1)})
P['cheer']=both({'DEF-upper_arm.L':V(0.5,-0.15,0.85),'DEF-forearm.L':V(0.22,-0.2,0.95),'DEF-hand.L':V(0.15,-0.2,0.97)});P['cheer']['DEF-head']=V(0,0.15,1)
P['cheer2']=both({'DEF-upper_arm.L':V(0.55,-0.15,0.82),'DEF-forearm.L':V(0.4,-0.2,0.9),'DEF-hand.L':V(0.35,-0.2,0.92)});P['cheer2']['DEF-head']=V(0,0.1,1)
P['scared']=both({'DEF-shoulder.L':V(1,0,0.4),'DEF-upper_arm.L':V(0.45,-0.75,-0.45),'DEF-forearm.L':V(0.05,-0.55,0.83),'DEF-hand.L':V(0.0,-0.5,0.86)});P['scared'].update({'DEF-spine.003':V(0,0.2,1),'DEF-head':V(0,0.15,1)})
P['nod']={'DEF-head':V(0,-0.35,1)}
P['noL']={'DEF-head':('rot',V(0,0,1),24)};P['noR']={'DEF-head':('rot',V(0,0,1),-24)}
P['hips']=both({'DEF-upper_arm.L':V(0.6,0.3,-0.74),'DEF-forearm.L':V(-0.55,-0.25,-0.8),'DEF-hand.L':V(-0.5,-0.3,-0.8)});P['hips'].update({'DEF-spine.003':V(0,0.08,1),'DEF-head':V(0,0.08,1)})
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
idle=bpy.data.actions.get('Idle_Loop')
if idle and (not KEEP or 'gestures' in KEEP):
  fps=sc.render.fps;ilen=int(idle.frame_range[1]);tgt.animation_data.use_nla=False
  def ssf(x): x=min(1,max(0,x));return x*x*(3-2*x)
  for gname,keys in G.items():
    na=bpy.data.actions.new(gname);n1=int(keys[-1][0]*fps);prev={}
    for f in range(n1+1):
      t=f/fps;i=0
      while i<len(keys)-1 and keys[i+1][0]<=t: i+=1
      a,b=keys[i],keys[min(i+1,len(keys)-1)];w=1 if a is b else ssf((t-a[0])/(b[0]-a[0]))
      base=dict(IDLE[f%ilen]);base['root']=Bt['root'].copy()
      tgt.animation_data.action=na
      posed={}
      for n in ORDER:
        pb=tgt.pose.bones[n];p=J[n][2]
        if n=='root': posed[n]=base[n];continue
        off=Bt[p].inverted()@Bt[n]
        # idle local transform, then our aim on top
        loc_idle=(base[p]@off).inverted()@base[n]
        cur=posed[p]@off@loc_idle;Wq=cur.to_quaternion()
        res=Wq.copy()
        for key,wt in ((a[1],1-w),(b[1],w)):
          if not key or wt<=0 or n not in P[key]: continue
          spec=P[key][n]
          if isinstance(spec,Vector):
            d=(Wq@Vector((0,1,0)));tq=d.rotation_difference(spec)@Wq
          else: tq=Quaternion(spec[1],math.radians(spec[2]))@Wq
          res=res.slerp(tq,wt) if res==Wq else res.slerp(tq,wt/(wt+1e-9) if False else wt)
        Mx=Matrix.Translation(cur.translation)@res.to_matrix().to_4x4();posed[n]=Mx
        basis=(posed[p]@off).inverted()@Mx;q=basis.to_quaternion()
        if n in prev: q.make_compatible(prev[n])
        prev[n]=q;pb.rotation_mode='QUATERNION';pb.rotation_quaternion=q;pb.keyframe_insert('rotation_quaternion',frame=f,group=n)
        if n=='DEF-hips': pb.location=basis.translation;pb.keyframe_insert('location',frame=f,group=n)
    tr=tgt.animation_data.nla_tracks.new();tr.name=gname;tr.strips.new(gname,0,na);tgt.animation_data.action=None
    print('GEST',gname,n1+1)
tgt.animation_data.use_nla=True
for pb in tgt.pose.bones: pb.rotation_quaternion=(1,0,0,0);pb.location=(0,0,0)
bpy.data.objects.remove(src)
for o in bpy.data.objects: o.select_set(o.type in ('MESH','ARMATURE'))
bpy.ops.export_scene.gltf(filepath='tiny_anim.glb',use_selection=True,export_animation_mode='NLA_TRACKS',export_image_format='WEBP',export_skins=True,export_def_bones=False,export_yup=True)
print('DONE')
