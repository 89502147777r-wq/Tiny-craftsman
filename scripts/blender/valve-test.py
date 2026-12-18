# Ball valve DN15 in cutaway — a 3.5 s Blender (Cycles) test for «Как устроено внутри».
# python3 valve.py <out_dir> [frame|all] [samples] [scale%]
import bpy, bmesh, math, sys, os
from mathutils import Vector

OUT = sys.argv[1] if len(sys.argv) > 1 else 'out'
WHICH = sys.argv[2] if len(sys.argv) > 2 else '40'
SAMPLES = int(sys.argv[3]) if len(sys.argv) > 3 else 64
SCALE = int(sys.argv[4]) if len(sys.argv) > 4 else 100
HERE = os.path.dirname(os.path.abspath(__file__))
mm = 0.001

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene

# ---------- materials
def mat(name, base, metal=0.0, rough=0.5, coat=0.0, bump=0.0, sss=0.0, aniso=0.0):
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; p = nt.nodes['Principled BSDF']
    p.inputs['Base Color'].default_value = (*base, 1); p.inputs['Metallic'].default_value = metal
    p.inputs['Roughness'].default_value = rough
    if coat: p.inputs['Coat Weight'].default_value = coat; p.inputs['Coat Roughness'].default_value = 0.08
    if sss: p.inputs['Subsurface Weight'].default_value = sss; p.inputs['Subsurface Radius'].default_value = (1, 1, 1); p.inputs['Subsurface Scale'].default_value = 0.002
    if aniso: p.inputs['Anisotropic'].default_value = aniso
    if bump:   # (fine machining / casting grain)
        n = nt.nodes.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = 2500; n.inputs['Detail'].default_value = 6
        b = nt.nodes.new('ShaderNodeBump'); b.inputs['Strength'].default_value = bump; b.inputs['Distance'].default_value = 0.0002
        nt.links.new(n.outputs['Fac'], b.inputs['Height']); nt.links.new(b.outputs['Normal'], p.inputs['Normal'])
        r = nt.nodes.new('ShaderNodeMapRange'); r.inputs['To Min'].default_value = rough * 0.8; r.inputs['To Max'].default_value = rough * 1.25
        nt.links.new(n.outputs['Fac'], r.inputs['Value']); nt.links.new(r.outputs['Result'], p.inputs['Roughness'])
    return m

M = dict(
    nickel=mat('nickel', (0.72, 0.72, 0.71), 1, 0.12, bump=0.15),
    brassCut=mat('brassCut', (0.86, 0.56, 0.22), 1, 0.24, bump=0.35, aniso=0.4),
    brassRaw=mat('brassRaw', (0.70, 0.46, 0.18), 1, 0.42, bump=0.6),
    chrome=mat('chrome', (0.92, 0.92, 0.93), 1, 0.04),
    ptfe=mat('ptfe', (0.93, 0.93, 0.90), 0, 0.45, sss=0.3),
    red=mat('red', (0.42, 0.012, 0.01), 0, 0.42, coat=0.5),
    rubber=mat('rubber', (0.02, 0.02, 0.02), 0, 0.55),
    steel=mat('steel', (0.62, 0.62, 0.63), 1, 0.3, bump=0.2),
    floor=mat('floor', (0.02, 0.021, 0.024), 0, 0.62, bump=0.2),
)

# ---------- helpers
def link(o): bpy.context.collection.objects.link(o); return o
def mesh_obj(name, bm, material):
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    o = link(bpy.data.objects.new(name, me)); o.data.materials.append(material)
    for p in o.data.polygons: p.use_smooth = True
    return o
def cyl(name, r, h, material, seg=96, axis='Z', at=(0, 0, 0), hexa=False):
    bm = bmesh.new(); bmesh.ops.create_cone(bm, cap_ends=True, segments=6 if hexa else seg, radius1=r, radius2=r, depth=h)
    o = mesh_obj(name, bm, material)
    if axis == 'X': o.rotation_euler = (0, math.pi / 2, 0)
    if axis == 'Y': o.rotation_euler = (math.pi / 2, 0, 0)
    if hexa: o.data.polygons.foreach_set('use_smooth', [False] * len(o.data.polygons))
    o.location = at; return o
def sphere(name, r, material, at=(0, 0, 0)):
    bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=96, v_segments=64, radius=r)
    o = mesh_obj(name, bm, material); o.location = at; return o
def torus(name, R, r, material, axis='X', at=(0, 0, 0)):
    bpy.ops.mesh.primitive_torus_add(major_radius=R, minor_radius=r, major_segments=96, minor_segments=16, location=at)
    o = bpy.context.active_object; o.name = name; o.data.materials.append(material)
    if axis == 'X': o.rotation_euler = (0, math.pi / 2, 0)
    bpy.ops.object.shade_smooth(); return o
def boolean(o, cutter, op='DIFFERENCE'):
    md = o.modifiers.new(cutter.name, 'BOOLEAN'); md.operation = op; md.object = cutter; md.solver = 'EXACT'
    md.material_mode = 'TRANSFER'; return md
def hide(o): o.hide_render = True; o.hide_viewport = True; o.display_type = 'WIRE'; return o
def bevel(o, w, seg=3):
    md = o.modifiers.new('bevel', 'BEVEL'); md.width = w; md.segments = seg; md.limit_method = 'ANGLE'; return md

# ---------- the body (nickel-plated forged brass): centre bulge + hex ends + stem boss; cavity, bores, stem hole; threads
body = sphere('body', 17 * mm, M['nickel']); body.scale = (1.25, 1, 1)
for s in (-1, 1):
    h = cyl('hex', 14.5 * mm, 12 * mm, M['nickel'], axis='X', at=(s * 25 * mm, 0, 0), hexa=True)
    boolean(body, h, 'UNION'); hide(h)
    n = cyl('neck', 12.2 * mm, 8 * mm, M['nickel'], axis='X', at=(s * 18 * mm, 0, 0)); boolean(body, n, 'UNION'); hide(n)
boss = cyl('boss', 8 * mm, 14 * mm, M['nickel'], at=(0, 0, 16 * mm)); boolean(body, boss, 'UNION'); hide(boss)
cav = sphere('cavity', 13.2 * mm, M['brassRaw']); boolean(body, cav); hide(cav)
for s in (-1, 1):
    b = cyl('bore', 10.2 * mm, 16 * mm, M['brassRaw'], axis='X', at=(s * 24 * mm, 0, 0)); boolean(body, b); hide(b)
    w = cyl('way', 7.6 * mm, 16 * mm, M['brassRaw'], axis='X', at=(s * 12 * mm, 0, 0)); boolean(body, w); hide(w)
stemHole = cyl('stemhole', 3.6 * mm, 20 * mm, M['brassRaw'], at=(0, 0, 16 * mm)); boolean(body, stemHole); hide(stemHole)
bevel(body, 0.6 * mm)
threads = []
for s in (-1, 1):
    for k in range(6):   # (the inner pipe thread G1/2: pitch 1,81 mm — rings read as the thread's teeth in section)
        threads.append(torus('thread', 10.2 * mm, 0.75 * mm, M['nickel'], at=(s * (20.5 + 1.81 * k) * mm, 0, 0)))

# ---------- the ball (chrome-plated brass) with its bore and the stem's slot; PTFE seats
ball = sphere('ball', 12.5 * mm, M['chrome'])
bb = cyl('ballbore', 7.5 * mm, 30 * mm, M['brassCut'], axis='X'); boolean(ball, bb); hide(bb); bb.parent = ball
slb = bmesh.new(); bmesh.ops.create_cube(slb, size=1); sl2 = mesh_obj('slotbox', slb, M['brassCut']); sl2.scale = (4.4 * mm, 14 * mm, 6 * mm); sl2.location = (0, 0, 12 * mm)
boolean(ball, sl2); hide(sl2); sl2.parent = ball
seats = []
for s in (-1, 1):
    st = cyl('seat', 12.0 * mm, 3.2 * mm, M['ptfe'], axis='X', at=(s * 10.4 * mm, 0, 0))
    hole = cyl('seathole', 8.2 * mm, 5 * mm, M['ptfe'], axis='X', at=(s * 10.4 * mm, 0, 0)); boolean(st, hole); hide(hole)
    cup = sphere('seatcup', 12.5 * mm, M['ptfe']); boolean(st, cup); hide(cup)   # (the seat's spherical face hugs the ball)
    seats.append(st)

# ---------- the stem, its O-rings, the gland nut, the lever (red-coated steel) and its nut
stem = bpy.data.objects.new('stemrig', None); link(stem)
sh = cyl('stem', 3.4 * mm, 26 * mm, M['steel'], at=(0, 0, 20 * mm)); sh.parent = stem
tang = bmesh.new(); bmesh.ops.create_cube(tang, size=1); tg = mesh_obj('tang', tang, M['steel']); tg.scale = (4.0 * mm, 12 * mm, 5 * mm); tg.location = (0, 0, 9.5 * mm); tg.parent = stem
for z in (17.5, 20.5): o = torus('oring', 3.4 * mm, 0.9 * mm, M['rubber'], axis='Z', at=(0, 0, z * mm)); o.parent = stem
nut = cyl('gland', 7.2 * mm, 5 * mm, M['nickel'], at=(0, 0, 25.5 * mm), hexa=True)
lb = bmesh.new(); bmesh.ops.create_cube(lb, size=1); lever = mesh_obj('lever', lb, M['red'])
lever.scale = (95 * mm, 13 * mm, 3.2 * mm); lever.location = (-40 * mm, 0, 30 * mm); lever.parent = stem; bevel(lever, 1.4 * mm, 4)
grip = cyl('grip', 6.5 * mm, 3.4 * mm, M['red'], at=(-87 * mm, 0, 30 * mm)); grip.parent = stem
ln = cyl('levernut', 4.6 * mm, 4 * mm, M['nickel'], at=(0, 0, 33.6 * mm), hexa=True); ln.parent = stem

# ---------- the cut: the front half (y < 0) of body, threads, ball, seats — the cutters stay put in the world, so the turning ball is cut where it is
def cutter(name, material):
    b = bmesh.new(); bmesh.ops.create_cube(b, size=1); c = mesh_obj(name, b, material)
    c.scale = (200 * mm, 100 * mm, 60 * mm); c.location = (0, -50 * mm, -2 * mm); return hide(c)
cutB = cutter('cutBrass', M['brassCut']); cutP = cutter('cutPTFE', M['ptfe'])
for o in [body, ball] + threads: boolean(o, cutB)
for o in seats: boolean(o, cutP)

# ---------- the motion: the valve shuts (90°: lever and ball) 0,7–2,5 s, eased; ball rides the stem
FPS = 24; sc.render.fps = FPS; sc.frame_start = 1; sc.frame_end = int(3.5 * FPS)
def ease(x): x = max(0, min(1, x)); return x * x * (3 - 2 * x)
for f in range(sc.frame_start, sc.frame_end + 1):
    t = (f - 1) / FPS; a = -ease((t - 0.7) / 1.8) * math.pi / 2   # (the lever swings away from the camera)
    stem.rotation_euler = (0, 0, a); stem.keyframe_insert('rotation_euler', frame=f)
    ball.rotation_euler = (0, 0, a); ball.keyframe_insert('rotation_euler', frame=f)

# ---------- the floor, the light, the camera
fl = bmesh.new(); bmesh.ops.create_grid(fl, x_segments=1, y_segments=1, size=1); floor = mesh_obj('floor', fl, M['floor'])
floor.scale = (2, 2, 1); floor.location = (0, 0, -17.2 * mm)
w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; wn = w.node_tree
env = wn.nodes.new('ShaderNodeTexEnvironment'); env.image = bpy.data.images.load(os.path.join(HERE, 'studio.hdr'))
bg = wn.nodes['Background']; bg.inputs['Strength'].default_value = 0.18; wn.links.new(env.outputs['Color'], bg.inputs['Color'])
# (the camera sees a dark backdrop, the metal still reflects the studio)
lp = wn.nodes.new('ShaderNodeLightPath'); dark = wn.nodes.new('ShaderNodeBackground'); dark.inputs['Color'].default_value = (0.012, 0.013, 0.016, 1)
mix = wn.nodes.new('ShaderNodeMixShader'); out = wn.nodes['World Output']
wn.links.new(lp.outputs['Is Camera Ray'], mix.inputs['Fac']); wn.links.new(bg.outputs['Background'], mix.inputs[1]); wn.links.new(dark.outputs['Background'], mix.inputs[2])
wn.links.new(mix.outputs['Shader'], out.inputs['Surface'])
def area(name, loc, size, power, color=(1, 1, 1)):
    l = bpy.data.lights.new(name, 'AREA'); l.size = size; l.energy = power; l.color = color
    o = link(bpy.data.objects.new(name, l)); o.location = loc
    d = Vector((0, 0, 5 * mm)) - Vector(loc); o.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler(); return o
area('key', (-0.10, -0.12, 0.22), 0.08, 3, (1.0, 0.95, 0.88))
area('rim', (0.10, 0.16, 0.12), 0.06, 5, (0.8, 0.88, 1.0))
area('fill', (0.14, -0.18, 0.03), 0.15, 0.8)

cd = bpy.data.cameras.new('cam'); cam = link(bpy.data.objects.new('cam', cd)); sc.camera = cam
cd.lens = 60; cd.sensor_width = 36; cd.dof.use_dof = True; cd.dof.aperture_fstop = 4.0
aim = link(bpy.data.objects.new('aim', None)); aim.location = (0, 0, 8 * mm); cd.dof.focus_object = aim
tr = cam.constraints.new('TRACK_TO'); tr.target = aim; tr.track_axis = 'TRACK_NEGATIVE_Z'; tr.up_axis = 'UP_Y'
for f, p in ((1, (-0.06, -0.24, 0.10)), (sc.frame_end, (-0.03, -0.185, 0.06))):   # (a slow push in and down, one shot)
    cam.location = p; cam.keyframe_insert('location', frame=f)

# ---------- render
r = sc.render; r.engine = 'CYCLES'; r.resolution_x = 1080; r.resolution_y = 1920; r.resolution_percentage = SCALE
sc.cycles.device = 'CPU'; sc.cycles.samples = SAMPLES; sc.cycles.use_denoising = True
sc.cycles.max_bounces = 8; sc.cycles.glossy_bounces = 6; sc.cycles.caustics_reflective = False; sc.cycles.caustics_refractive = False
sc.view_settings.view_transform = 'AgX'; sc.view_settings.look = 'AgX - Medium High Contrast'
r.image_settings.file_format = 'PNG'
os.makedirs(OUT, exist_ok=True)
if WHICH == 'all':
    r.filepath = os.path.join(OUT, 'f'); bpy.ops.render.render(animation=True)
elif WHICH == 'glb':
    sc.frame_set(1)
    bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, 'valve.glb'), export_apply=True, use_visible=True, export_cameras=True, export_lights=False)
else:
    for fr in WHICH.split(','):
        sc.frame_set(int(fr)); r.filepath = os.path.join(OUT, f'f{int(fr):04d}.png'); bpy.ops.render.render(write_still=True)
