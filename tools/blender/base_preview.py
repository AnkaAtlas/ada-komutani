# GLB önizleme: blender -b --factory-startup -P base_preview.py -- cikti_klasoru ad [ad ...] [-night] [-near] ; 2x2: ön çapraz, arka çapraz, L1, L2
import math
import os
import sys
import numpy as np
import bpy
from mathutils import Vector

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
TEX = os.path.join(ROOT, 'client', 'public', 'textures')


def material(night):
    mt = bpy.data.materials.new('ATLAS')
    mt.use_nodes = True
    nt = mt.node_tree
    b = nt.nodes['Principled BSDF']

    def img(f, nc):
        n = nt.nodes.new('ShaderNodeTexImage')
        n.image = bpy.data.images.load(os.path.join(TEX, f), check_existing=True)
        if nc:
            n.image.colorspace_settings.name = 'Non-Color'
        return n
    vc = nt.nodes.new('ShaderNodeVertexColor')
    c = img('base_color.jpg', False)
    mx = nt.nodes.new('ShaderNodeVectorMath')
    mx.operation = 'MULTIPLY'
    nt.links.new(c.outputs[0], mx.inputs[0])
    nt.links.new(vc.outputs[0], mx.inputs[1])
    nt.links.new(mx.outputs[0], b.inputs['Base Color'])
    o = img('base_orm.jpg', True)
    sp = nt.nodes.new('ShaderNodeSeparateColor')
    nt.links.new(o.outputs[0], sp.inputs[0])
    nt.links.new(sp.outputs[1], b.inputs['Roughness'])
    nt.links.new(sp.outputs[2], b.inputs['Metallic'])
    n = img('base_normal.jpg', True)
    nm = nt.nodes.new('ShaderNodeNormalMap')
    nt.links.new(n.outputs[0], nm.inputs['Color'])
    nt.links.new(nm.outputs[0], b.inputs['Normal'])
    if night:
        e = img('base_emit.jpg', False)
        nt.links.new(e.outputs[0], b.inputs['Emission Color'])
        b.inputs['Emission Strength'].default_value = 1.5
    return mt


def main():
    a = sys.argv[sys.argv.index('--') + 1:]
    out, names = a[0], [x for x in a[1:] if x[0] != '-']
    night, near = '-night' in a, '-near' in a
    os.makedirs(out, exist_ok=True)
    sc = bpy.context.scene
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o)
    sc.render.engine = 'BLENDER_EEVEE' if 'BLENDER_EEVEE' in [e.identifier for e in bpy.types.RenderSettings.bl_rna.properties['engine'].enum_items] else 'BLENDER_EEVEE_NEXT'
    sc.eevee.taa_render_samples = 24
    sc.view_settings.view_transform = 'AgX'
    W, H = (900, 640)
    sc.render.resolution_x, sc.render.resolution_y = W, H
    sc.render.film_transparent = False
    w = bpy.data.worlds.new('w')
    w.use_nodes = True
    w.node_tree.nodes['Background'].inputs[0].default_value = (.03, .04, .08, 1) if night else (.52, .66, .85, 1)
    w.node_tree.nodes['Background'].inputs[1].default_value = .5 if night else .9
    sc.world = w
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
    sun.data.energy = .15 if night else 4
    sun.data.angle = .02
    sun.data.color = (1, .94, .84)
    sun.rotation_euler = (math.radians(50), 0, math.radians(150))
    sc.collection.objects.link(sun)
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    sc.collection.objects.link(cam)
    sc.camera = cam
    cam.data.clip_end = 3000
    gm = bpy.data.materials.new('g')
    gm.use_nodes = True
    gm.node_tree.nodes['Principled BSDF'].inputs[0].default_value = (.55, .44, .28, 1)
    gm.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = 1
    bpy.ops.mesh.primitive_plane_add(size=900, location=(0, 0, 0))
    gr = bpy.context.object
    gr.data.materials.append(gm)
    team = bpy.data.materials.new('team')
    team.use_nodes = True
    team.node_tree.nodes['Principled BSDF'].inputs[0].default_value = (.03, .15, .74, 1)
    mt = material(night)
    for name in names:
        pre = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=os.path.join(ROOT, 'client', 'public', 'models', name + '.glb'))
        new = [o for o in bpy.data.objects if o not in pre]
        for o in new:
            if o.type == 'MESH':
                for s in o.material_slots:
                    s.material = team if s.material and s.material.name.startswith('Team') else mt
        gr.location.z = -.02 if not name.startswith('b_port') else -30
        pts = [o.matrix_world @ Vector(c) for o in new if o.type == 'MESH' for c in o.bound_box]
        lo = np.array([min(p[i] for p in pts) for i in range(3)])
        hi = np.array([max(p[i] for p in pts) for i in range(3)])
        lo[2] = max(lo[2], 0)
        cen = (lo + hi) / 2
        rad = np.linalg.norm(hi - lo) / 2
        shots = [(0, 38, 24, 1), (0, 215, 30, 1), (1, 38, 24, 1), (2, 38, 24, 1)]
        if near:
            shots = [(0, 90, 8, .62), (0, 60, 12, .62), (0, 140, 14, .7), (0, 270, 14, .7)]
        tiles = []
        for lod, az, el, zf in shots:
            for o in new:
                o.hide_render = o.type == 'MESH' and not o.name.startswith(f'L{lod}_')
            az, el = math.radians(az), math.radians(el)
            d = Vector((math.cos(az) * math.cos(el), math.sin(az) * math.cos(el), math.sin(el)))
            cam.data.lens = 40
            f = (.36 if name == 'b_airbase' and near else 1)
            cam.location = Vector(cen) + d * rad * 2.25 * zf * f
            cam.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler()
            p = os.path.join(out, '_t.png')
            sc.render.filepath = p
            bpy.ops.render.render(write_still=True)
            im = bpy.data.images.load(p)
            a = np.empty(W * H * 4, np.float32)
            im.pixels.foreach_get(a)
            tiles.append(a.reshape(H, W, 4))
            bpy.data.images.remove(im)
        sheet = np.vstack([np.hstack(tiles[2:]), np.hstack(tiles[:2])])
        im = bpy.data.images.new('s', W * 2, H * 2)
        im.pixels.foreach_set(sheet.ravel())
        im.file_format = 'JPEG'
        im.save(filepath=os.path.join(out, name + ('_near' if near else '') + ('_night' if night else '') + '.jpg'), quality=88)
        bpy.data.images.remove(im)
        for o in new:
            bpy.data.objects.remove(o)


main()
