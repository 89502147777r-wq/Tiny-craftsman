# pilot props -> gN.glb (real or Tiny scale, metres, on the ground), plus a preview each
import bpy,sys,math
from mathutils import Vector,Matrix
W=sys.argv[-1]
bpy.ops.wm.read_factory_settings(use_empty=True)
src={'glasses':'bd1104e5','keyboard':'79a8ea63','office':'dadca975'}[W]
bpy.ops.import_scene.gltf(filepath=src+'/m.glb');bpy.context.view_layer.update()
M=[o for o in bpy.data.objects if o.type=='MESH']
for o in M: w=o.matrix_world.copy();o.parent=None;o.matrix_world=w
bpy.context.view_layer.update()
def bb(L):
  P=[o.matrix_world@Vector(c) for o in L for c in o.bound_box];return Vector([min(p[i] for p in P) for i in range(3)]),Vector([max(p[i] for p in P) for i in range(3)])
def mat(n,c,r=.5,a=1,metal=0):
  m=bpy.data.materials.new(n);m.use_nodes=True;b=m.node_tree.nodes['Principled BSDF'];b.inputs['Base Color'].default_value=(*c,1);b.inputs['Roughness'].default_value=r;b.inputs['Alpha'].default_value=a;b.inputs['Metallic'].default_value=metal
  if a<1: m.surface_render_method='BLENDED'
  return m
def rm(o): M.remove(o);bpy.data.objects.remove(o)
def fit(s,c): # scale about c, then c to the origin
  T=Matrix.Scale(s,4)@Matrix.Translation(-c)
  for o in M: o.matrix_world=T@o.matrix_world
if W=='glasses':
  fr=mat('frame',(.012,.012,.014),.25);le=mat('lens',(.85,.93,1),.03,.12)
  for o in M: o.data.materials.clear();o.data.materials.append(le if o.name.endswith('.002') else fr)
  a,b=bb(M);fit(.31/(b.x-a.x),Vector(((a.x+b.x)/2,a.y,(a.z+b.z)/2)))
elif W=='keyboard':
  rm(next(o for o in M if 'outline' in o.name));a,b=bb(M);fit(.30/(b.x-a.x),Vector(((a.x+b.x)/2,(a.y+b.y)/2,a.z)));bpy.context.view_layer.update();a,b=bb(M);print('KB',a[:],b[:])
  dg=bpy.context.evaluated_depsgraph_get();o=M[0];inv=o.matrix_world.inverted()
  def top(x,y):
    ok,p,n,_=o.ray_cast(inv@Vector((x,y,1)),(inv.to_3x3()@Vector((0,0,-1))).normalized());return (o.matrix_world@p).z if ok else 0
  H=b.y-a.y
  for i,(t,c) in enumerate((('COPY',(.05,.45,.12)),('PASTE',(.80,.26,.01)),('UNDO',(.75,.03,.02)))):
    w,h=.088,H*.46;x=-.095+i*.095;y=a.y+H*.5
    z=max(top(x+u*w/2,y+v*h/2) for u in(-1,-.5,0,.5,1) for v in(-1,-.5,0,.5,1))
    bpy.ops.mesh.primitive_cube_add(size=1,location=(x,y,z+.004));k=bpy.context.object;k.name='key_'+t;k.scale=(w,h,.022);bpy.ops.object.transform_apply(location=False,scale=True)
    for v in k.data.vertices:
      if v.co.z>0: v.co.x*=.88;v.co.y*=.86
    bv=k.modifiers.new('b','BEVEL');bv.width=.005;bv.segments=3;bpy.ops.object.modifier_apply(modifier='b');bpy.ops.object.shade_smooth();k.data.materials.append(mat('key_'+t,c,.45))
    bpy.ops.object.text_add(location=(x,y,z+.0155));tx=bpy.context.object;tx.data.body=t;tx.data.font=bpy.data.fonts.load('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf');tx.data.align_x='CENTER';tx.data.align_y='CENTER';tx.data.extrude=.0004;tx.data.resolution_u=4
    bpy.context.view_layer.update();tx.scale=(.066/tx.dimensions.x,)*2+(1,);bpy.ops.object.convert(target='MESH');bpy.ops.object.transform_apply(location=False,scale=True);tx=bpy.context.object;tx.data.materials.append(mat('txt_'+t,(1,1,1),.5));tx.name='label_'+t;tx.parent=k;tx.matrix_parent_inverse=k.matrix_world.inverted();M+=[k]
else:
  for o in list(M):
    a,b=bb([o]);c=(a+b)/2
    if not(4.85<c.x<6.7 and -5.85<c.y<-3.0) : rm(o)
  a,b=bb(M);print('OFFICE',len(M),a[:],b[:],[(o.name,o.data.materials[0].name) for o in M]);fit(1,Vector(((a.x+b.x)/2,(a.y+b.y)/2,a.z)))
bpy.context.view_layer.update()
bpy.ops.export_scene.gltf(filepath=f'{W}_raw.glb',export_format='GLB')
a,b=bb(M);c=(a+b)/2;R=(b-a).length
sc=bpy.context.scene;sc.render.engine='CYCLES';sc.cycles.samples=24;sc.cycles.device='CPU';sc.render.resolution_x=sc.render.resolution_y=520;sc.render.threads_mode='FIXED';sc.render.threads=2
wd=bpy.data.worlds.new('w');sc.world=wd;wd.use_nodes=True;wd.node_tree.nodes['Background'].inputs[0].default_value=(.75,.8,.9,1);sc.view_settings.view_transform='AgX'
s=bpy.data.lights.new('s','SUN');s.energy=3;so=bpy.data.objects.new('s',s);sc.collection.objects.link(so);so.rotation_euler=(.7,.3,.4)
cm=bpy.data.cameras.new('c');co=bpy.data.objects.new('c',cm);sc.collection.objects.link(co);cm.clip_start=.001;d=Vector({'glasses':(.5,-1,.25),'keyboard':(0,-.8,1),'office':(1,-.7,.6)}[W]).normalized();co.location=c+d*R*1.75;co.rotation_euler=(-d).to_track_quat('-Z','Y').to_euler();cm.lens=50;sc.camera=co;sc.render.filepath=f'{W}.png';sc.render.film_transparent=False
bpy.ops.render.render(write_still=True)
