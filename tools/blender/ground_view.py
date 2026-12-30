# GLB'yi geri yükleyip küçük önizleme ızgarası basar: -- model.glb çıktı.png [L=0] [w=460] [görünümler]
import bpy, sys, math, os
import numpy as np
from mathutils import Vector
a = sys.argv[sys.argv.index('--') + 1:]
opt = dict(x.split('=') for x in a[2:] if '=' in x)
L = opt.get('L', '0')
W = int(opt.get('w', 460))
views = opt.get('v', 'on,yan,ust,capraz,arka,yakin').split(',')
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
bpy.ops.import_scene.gltf(filepath=a[0])
if 'pose' in opt:
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    import ground_pose
    ground_pose.apply(opt['pose'], os.path.join(os.path.dirname(a[0]), opt.get('gun', 'w_rifle') + '.glb'))
obs = [o for o in sc.objects if o.type == 'MESH']
hide = opt.get('hide', '~').split(',')
for o in obs:
    if not o.name.startswith('L' + L) or any(h in o.name for h in hide):
        o.hide_render = True
vis = [o for o in obs if not o.hide_render]
if 'team' in opt or 1:
    m = bpy.data.materials.get('TeamColor')
    if m:
        b = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
        l = b.inputs['Base Color'].links
        if l:
            src = l[0].from_socket
            mx = m.node_tree.nodes.new('ShaderNodeMix')
            mx.data_type, mx.blend_type = 'RGBA', 'MULTIPLY'
            mx.inputs[0].default_value = 1
            m.node_tree.links.new(src, mx.inputs[6])
            mx.inputs[7].default_value = (.85, .06, .04, 1)
            m.node_tree.links.new(mx.outputs[2], b.inputs['Base Color'])
bpy.context.view_layer.update()
P = np.array([(o.matrix_world @ Vector(c))[:] for o in vis for c in o.bound_box])
mn, mx = P.min(0), P.max(0)
if 'box' in opt:
    q = [float(x) for x in opt['box'].split(':')]
    mn, mx = np.array(q[:3]), np.array(q[3:])
ctr, dim = (mn + mx) / 2, mx - mn
R = np.linalg.norm(dim) / 2
w = bpy.data.worlds.new('w')
sc.world = w
w.use_nodes = True
nt = w.node_tree
bg = nt.nodes['Background'] if 'Background' in nt.nodes else nt.nodes.new('ShaderNodeBackground')
tc, sep, rmp = nt.nodes.new('ShaderNodeTexCoord'), nt.nodes.new('ShaderNodeSeparateXYZ'), nt.nodes.new('ShaderNodeValToRGB')
nt.links.new(tc.outputs['Generated'], sep.inputs[0])
nt.links.new(sep.outputs[2], rmp.inputs[0])
rmp.color_ramp.elements[0].color = (.33, .31, .27, 1)
rmp.color_ramp.elements[0].position = .0
rmp.color_ramp.elements[1].color = (.45, .6, .85, 1)
e = rmp.color_ramp.elements.new(.05)
e.color = (.75, .82, .9, 1)
nt.links.new(rmp.outputs[0], bg.inputs[0])
bg.inputs[1].default_value = 1.0
sun = bpy.data.objects.new('s', bpy.data.lights.new('s', 'SUN'))
sun.data.energy = 4.5
sun.data.angle = .02
sun.rotation_euler = (math.radians(48), math.radians(12), math.radians(150 if 'sun' not in opt else float(opt['sun'])))
sc.collection.objects.link(sun)
cam = bpy.data.objects.new('c', bpy.data.cameras.new('c'))
sc.collection.objects.link(cam)
sc.camera = cam
cam.data.clip_end = 2000
cam.data.clip_start = .01
sc.render.engine = 'BLENDER_EEVEE'
sc.eevee.taa_render_samples = 24
try:
    sc.eevee.use_raytracing = True
except Exception:
    pass
sc.view_settings.view_transform = 'AgX'
try:
    sc.view_settings.look = 'AgX - Medium High Contrast'
except Exception:
    pass
D = {'on': (0, 1, 0), 'yan': (1, 0, 0), 'ust': (0, -.001, 1), 'capraz': (.75, 1, .5), 'arka': (-.8, -1, .55), 'yakin': (.9, 1, .3), 'alt': (.6, .8, -.6), 'sol': (-1, 0, 0), 'arkaduz': (0, -1, 0), 'capraz2': (-.8, 1, .35)}
H = int(W * .72)
tiles = []
tmp = a[1] + '.tmp.png'
for v in views:
    zoom = 1.0
    if ':' in v:
        v, z = v.split(':')
        zoom = float(z)
    d = Vector(D[v]).normalized()
    ort = v in ('on', 'yan', 'ust', 'sol', 'arkaduz')
    cam.data.type = 'ORTHO' if ort else 'PERSP'
    cam.data.lens = 60
    k = 2.1 if not ort else 3
    if v == 'yakin':
        k = 1.15
    q = d.to_track_quat('Z', 'Y')
    cam.rotation_euler = q.to_euler()
    # görünür alanı sığdır
    M = q.to_matrix().transposed()
    cs = np.array([(M @ Vector((x - ctr[0], y - ctr[1], z - ctr[2])))[:] for x in (mn[0], mx[0]) for y in (mn[1], mx[1]) for z in (mn[2], mx[2])])
    ex = 1.0 * max((cs[:, 0].max() - cs[:, 0].min()), (cs[:, 1].max() - cs[:, 1].min()) / .72) * 1.06 / zoom
    cam.data.ortho_scale = ex
    dist = R * 3 if ort else ex / (36 / 60) / (1.5 if v == 'yakin' else 1) + (0 if v == 'yakin' else R * .5)
    cam.location = Vector(ctr) + d * dist
    sc.render.resolution_x, sc.render.resolution_y = W, H
    sc.render.filepath = tmp
    bpy.ops.render.render(write_still=True)
    im = bpy.data.images.load(tmp)
    t = np.empty(W * H * 4, np.float32)
    im.pixels.foreach_get(t)
    bpy.data.images.remove(im)
    tiles.append(t.reshape(H, W, 4))
nc = 3 if len(tiles) > 4 else (2 if len(tiles) > 1 else 1)
while len(tiles) % nc:
    tiles.append(np.zeros_like(tiles[0]))
rows = [np.concatenate(tiles[i:i + nc], 1) for i in range(0, len(tiles), nc)]
A = np.concatenate(rows[::-1], 0)
im = bpy.data.images.new('o', A.shape[1], A.shape[0])
im.pixels.foreach_set(A.astype(np.float32).ravel())
im.filepath_raw = a[1]
im.file_format = 'PNG'
im.save()
os.remove(tmp)
print('ölçü', np.round(dim, 2), 'min', np.round(mn, 2), 'max', np.round(mx, 2))
