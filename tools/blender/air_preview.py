# blender -b --factory-startup -P air_preview.py -- <cikis klasoru> <L0|L1|L2> <ad ...> ; ortam: AIR_VIEW="az,el,uzaklik,cx,cy,cz" tek yakin gorunus
import bpy, sys, os, math
import numpy as np
from mathutils import Vector
a = sys.argv[sys.argv.index('--') + 1:]; out, lod, names = a[0], a[1], a[2:]
MD = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'client', 'public', 'models')
W, H = 760, 480
for name in names:
    if not os.path.exists(os.path.join(MD, name + '.glb')): continue
    bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=os.path.join(MD, name + '.glb'))
    sc = bpy.context.scene; lo = Vector((1e9,) * 3); hi = -lo; bpy.context.view_layer.update()
    for o in list(sc.objects):
        if o.type == 'MESH':
            if not o.name.startswith(lod) or (o.name.endswith('burner') and not os.environ.get('AIR_BURN')): o.hide_render = True; continue
            if 'rotor' in o.name and os.environ.get('AIR_BB') is None: pass
            for c in o.bound_box:
                p = o.matrix_world @ Vector(c); lo = Vector(map(min, lo, p)); hi = Vector(map(max, hi, p))
    for m in bpy.data.materials:
        if m.name.startswith('TeamColor') and m.node_tree:
            t = m.node_tree; b = next(x for x in t.nodes if x.type == 'BSDF_PRINCIPLED'); l = b.inputs['Base Color'].links
            if l:
                x = t.nodes.new('ShaderNodeMix'); x.data_type = 'RGBA'; x.blend_type = 'MULTIPLY'; x.inputs[0].default_value = 1
                t.links.new(l[0].from_socket, x.inputs[6]); x.inputs[7].default_value = (.03, .16, .7, 1); t.links.new(x.outputs[2], b.inputs['Base Color'])
    c = (lo + hi) / 2; d = max((hi - lo).length, .1)
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; bg = next(n for n in w.node_tree.nodes if n.type == 'BACKGROUND'); bg.inputs[0].default_value = (.55, .68, .85, 1); bg.inputs[1].default_value = .75
    s = bpy.data.objects.new('s', bpy.data.lights.new('s', 'SUN')); s.data.energy = 3.6; s.data.angle = .02; s.rotation_euler = (math.radians(48), 0, math.radians(-150)); sc.collection.objects.link(s)
    me = bpy.data.meshes.new('g'); g = d * 6; z = lo.z - .01 if lo.z > -.2 else lo.z - d; me.from_pydata([(-g, -g, z), (g, -g, z), (g, g, z), (-g, g, z)], [], [(0, 1, 2, 3)]); go = bpy.data.objects.new('g', me); sc.collection.objects.link(go)
    gm = bpy.data.materials.new('g'); gm.use_nodes = True; next(n for n in gm.node_tree.nodes if n.type == 'BSDF_PRINCIPLED').inputs['Base Color'].default_value = (.32, .31, .28, 1); me.materials.append(gm)
    cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); sc.collection.objects.link(cam); sc.camera = cam; cam.data.clip_end = 5000; cam.data.clip_start = .01
    sc.render.engine = 'BLENDER_EEVEE'; sc.eevee.taa_render_samples = 24; sc.render.resolution_x, sc.render.resolution_y = W, H
    try: sc.eevee.use_raytracing = False
    except Exception: pass
    sc.view_settings.view_transform = 'AgX'; sc.view_settings.look = 'AgX - Medium High Contrast'
    ims = []
    if os.environ.get('AIR_VIEW'):
        views = [tuple(map(float, v.split(','))) for v in os.environ['AIR_VIEW'].split(';')]
    else: views = [(35, 18), (90, 4), (0, 4), (145, 20), (0, 89.5), (40, -28)]
    for v in views:
        az, el = math.radians(v[0]), math.radians(v[1]); D = Vector((math.sin(az) * math.cos(el), math.cos(az) * math.cos(el), math.sin(el)))  # az=0: onden (+Y)
        tgt = Vector(v[3:6]) if len(v) > 5 else c; dist = v[2] if len(v) > 2 else d * (3.6 if v[1] > 80 else 2.4)
        cam.location = tgt + D * dist; cam.data.lens = 50 if len(v) > 2 else 85
        cam.rotation_euler = (tgt - cam.location).to_track_quat('-Z', 'Y').to_euler(); go.hide_render = el < 0
        sc.render.filepath = os.path.join(out, '_t.png'); bpy.ops.render.render(write_still=True)
        im = bpy.data.images.load(sc.render.filepath, check_existing=False); px = np.zeros(W * H * 4, np.float32); im.pixels.foreach_get(px); ims.append(px.reshape(H, W, 4)); bpy.data.images.remove(im)
    while len(ims) % 2 and len(ims) > 1: ims.append(np.zeros_like(ims[0]))
    k = 2 if len(ims) > 1 else 1; rows = [np.concatenate(ims[i:i + k], 1) for i in range(0, len(ims), k)]; M = np.concatenate(rows[::-1], 0)
    im = bpy.data.images.new('m', M.shape[1], M.shape[0]); im.pixels.foreach_set(M.ravel()); im.filepath_raw = os.path.join(out, f'{name}_{lod}{os.environ.get("AIR_TAG", "")}.png'); im.file_format = 'PNG'; im.save(); print('onizleme', im.filepath_raw, tuple(round(x, 2) for x in hi - lo), 'z0', round(lo.z, 3))
