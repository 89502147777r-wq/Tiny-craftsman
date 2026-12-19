import bpy, sys
from mathutils import Vector
src, out = sys.argv[1], sys.argv[2]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
want = {'plastic_black': 7000, 'level': 6000, 'liquid': 1500, 'bubble': 900, 'lines': 3100}
meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
for o in meshes:
    t = sum(len(p.vertices) - 2 for p in o.data.polygons); goal = want.get(o.data.materials[0].name, 3000)
    if t > goal:
        md = o.modifiers.new('dec', 'DECIMATE'); md.ratio = goal / t
        bpy.context.view_layer.objects.active = o; bpy.ops.object.modifier_apply(modifier='dec')
    o.name = o.data.materials[0].name
# real size: 600 mm long (a box level for 600 mm blocks), the bottom face on y = 0, its middle at the origin
for o in meshes:
    mw = o.matrix_world.copy(); o.parent = None; o.matrix_world = mw
for o in list(bpy.context.scene.objects):
    if o.type != 'MESH': bpy.data.objects.remove(o)
bpy.ops.object.select_all(action='SELECT'); bpy.context.view_layer.objects.active = meshes[0]
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
vs = [v.co for o in meshes for v in o.data.vertices]
lo = Vector([min(v[i] for v in vs) for i in range(3)]); hi = Vector([max(v[i] for v in vs) for i in range(3)])
print('BB', lo, hi)
k = 0.6 / (hi.x - lo.x); ctr = Vector(((lo.x + hi.x) / 2, (lo.y + hi.y) / 2, lo.z))
from mathutils import Matrix
for o in meshes: o.data.transform(Matrix.Scale(k, 4) @ Matrix.Translation(-ctr))
# the bubble of the middle (horizontal) vial — its own object, so the game can slide it along the vial; the end vials' stay put
bo = [o for o in meshes if o.name == 'bubble'][0]
bpy.ops.object.select_all(action='DESELECT'); bo.select_set(True); bpy.context.view_layer.objects.active = bo
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.separate(type='LOOSE'); bpy.ops.object.mode_set(mode='OBJECT')
parts = [o for o in bpy.context.scene.objects if o.type == 'MESH' and o.data.materials and o.data.materials[0].name == 'bubble']
def cx(o): vs = [v.co for v in o.data.vertices]; return sum(v.x for v in vs) / len(vs)
mids = [o for o in parts if abs(cx(o)) < 0.05]; rest = [o for o in parts if abs(cx(o)) >= 0.05]
bpy.ops.object.select_all(action='DESELECT')
for o in mids: o.select_set(True)
bpy.context.view_layer.objects.active = mids[0]; bpy.ops.object.join(); mid = mids[0]
if rest:
    bpy.ops.object.select_all(action='DESELECT')
    for o in rest: o.select_set(True)
    bpy.context.view_layer.objects.active = rest[0]; bpy.ops.object.join(); rest[0].name = 'bubble_ends'
mid.name = 'bubble_mid'
meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
# (the specular-colour texture — an 8-bit map the exporter cannot write; the look does not need it)
for m in bpy.data.materials:
    if not m.node_tree: continue
    for n in list(m.node_tree.nodes):
        if n.type == 'TEX_IMAGE' and n.image and n.image.name.startswith('Image_1'): m.node_tree.nodes.remove(n)
        elif n.type == 'MIX': m.node_tree.nodes.remove(n)
for im in bpy.data.images:
    if im.size[0] > 512: im.scale(512, 512); im.pack()
bpy.ops.object.select_all(action='SELECT')
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_image_format='WEBP', export_apply=True)
tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in meshes); print('TRIS', tris, 'k', k)
