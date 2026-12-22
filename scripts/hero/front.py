import bpy,numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.geometry import barycentric_transform
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath='t.glb')
m=[o for o in bpy.data.objects if o.type=='MESH'][0];mw=m.matrix_world.copy();m.parent=None;m.matrix_world=mw
for o in bpy.data.objects: o.select_set(o==m)
bpy.context.view_layer.objects.active=m;bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
me=m.data;me.calc_loop_triangles()
img=[i for i in bpy.data.images if i.size[0]>0][0];W,H=img.size;px=np.array(img.pixels[:]).reshape(H,W,4)
bvh=BVHTree.FromObject(m,bpy.context.evaluated_depsgraph_get())
uv=me.uv_layers.active.data
# polygon index -> loop triangles
tris={};[tris.setdefault(t.polygon_index,[]).append(t) for t in me.loop_triangles]
X0,X1,Z0,Z1,S=-0.26,0.26,0.58,1.0,0.001
nx,nz=int((X1-X0)/S),int((Z1-Z0)/S);rgb=np.zeros((nz,nx,3));dep=np.full((nz,nx),np.nan)
for j in range(nz):
  z=Z1-j*S
  for i in range(nx):
    x=X0+i*S;h=bvh.ray_cast(Vector((x,-1,z)),Vector((0,1,0)))
    if h[0] is None: continue
    p=h[0];
    for t in tris[h[2]]:
      a,b,c=(me.vertices[k].co for k in t.vertices)
      ua,ub,uc=(Vector((*uv[l].uv,0)) for l in t.loops)
      q=barycentric_transform(p,a,b,c,ua,ub,uc)
      if True:
        rgb[j,i]=px[min(H-1,max(0,int(q.y*H))),min(W-1,max(0,int(q.x*W))),:3];dep[j,i]=p.y;break
np.save('front_rgb.npy',rgb);np.save('front_dep.npy',dep)
from PIL import Image
Image.fromarray((np.clip(rgb,0,1)**(1/2.2)*255).astype('uint8')).save('front.png')
