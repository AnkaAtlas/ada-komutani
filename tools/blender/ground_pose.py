# Önizleme için asker pozları (ground_view.py pose=aim|walk|run gun=w_rifle). Kemik eksenlerinden bağımsız: küresel dönüşle çalışır.
import bpy, math
import numpy as np
from mathutils import Vector, Matrix, Quaternion

PAR = dict(spine='hips', chest='spine', head='chest', armUL='chest', armLL='armUL', handL='armLL', armUR='chest', armLR='armUR', handR='armLR',
           legUL='hips', legLL='legUL', footL='legLL', legUR='hips', legLR='legUR', footR='legLR')
ORDER = ['hips', 'spine', 'chest', 'head', 'armUL', 'armLL', 'handL', 'armUR', 'armLR', 'handR', 'legUL', 'legLL', 'footL', 'legUR', 'legLR', 'footR']


def ik(s, t, l1, l2, pole):
    d = t - s
    D = min(d.length, (l1 + l2) * .999)
    d.normalize()
    a = math.acos(max(-1, min(1, (l1 * l1 + D * D - l2 * l2) / (2 * l1 * D))))
    n = (pole - d * pole.dot(d)).normalized()
    e = s + d * (math.cos(a) * l1) + n * (math.sin(a) * l1)
    return e, s + d * D


def frame(h, up):
    x = h.cross(up).normalized()
    u = x.cross(h)
    return Matrix((x, h, u)).transposed()


def apply(pose, gun):
    ar = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
    bpy.context.view_layer.update()
    rest = {b.name: ar.matrix_world @ b.matrix_local for b in ar.data.bones}
    J = {k: m.to_translation() for k, m in rest.items()}
    grip = {s: next(o for o in bpy.data.objects if o.name.startswith('grip' + s) or o.name == 'L0_grip' + s).matrix_world.copy() for s in 'LR'}
    X = lambda a: Quaternion((1, 0, 0), math.radians(a))
    Z = lambda a: Quaternion((0, 0, 1), math.radians(a))
    G, P = {}, {}
    loc = {n: Quaternion() for n in ORDER}
    hp = Vector((0, 0, 0))
    if pose == 'aim':
        loc.update(hips=Z(-22), spine=X(-6), chest=X(-6) @ Z(4), head=Z(18) @ X(4), legUL=Z(8) @ X(24), legLL=X(-26), footL=X(4), legUR=X(-16), legLR=X(-16), footR=X(26))
        hp = Vector((0, 0, -.045))
    elif pose == 'walk':
        loc.update(hips=Z(4), spine=X(-4), chest=Z(-8), head=X(3), legUL=X(30), legLL=X(-14), footL=X(-6), legUR=X(-18), legLR=X(-34), footR=X(-6))
        hp = Vector((0, 0, -.03))
    elif pose == 'run':
        loc.update(hips=X(-8), spine=X(-6), chest=Z(-10), head=X(10), legUL=X(70), legLL=X(-80), footL=X(-5), legUR=X(-25), legLR=X(-50), footR=X(-20))
        hp = Vector((0, 0, -.05))
    for n in ORDER:
        p = PAR.get(n)
        if p:
            G[n] = G[p] @ loc[n]
            P[n] = P[p] + G[p] @ (J[n] - J[p])
        else:
            G[n], P[n] = loc[n], J[n] + hp
    # silah
    if pose == 'aim':
        wp, wf, wu = Vector((.11, .30, 1.395)) + hp * .6, Vector((-.02, 1, 0)), Vector((0, 0, 1))
    else:
        wp, wf, wu = Vector((.13, .24, 1.12)), Vector((-.75, .55, -.32)), Vector((-.1, .2, 1))
    W = frame(wf.normalized(), wu).to_4x4()
    W.translation = wp
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=gun)
    new = [o for o in bpy.data.objects if o not in before]
    bpy.context.view_layer.update()
    g2 = next(o for o in new if o.name.startswith('L0_grip2')).matrix_world.translation.copy()
    for o in new:
        if o.parent is None:
            o.matrix_world = W @ o.matrix_world
    tgt = {'R': W.copy(), 'L': W @ Matrix.Translation(g2)}
    for s, pole in (('R', Vector((.55, -.25, -1))), ('L', Vector((-.35, .1, -1)))):
        q = (tgt[s].to_3x3() @ grip[s].to_3x3().inverted()).to_quaternion()
        wrist = tgt[s].to_translation() - q @ (grip[s].to_translation() - J['hand' + s])
        U, L_, H = 'armU' + s, 'armL' + s, 'hand' + s
        e, w = ik(P[U], wrist, (J[L_] - J[U]).length, (J[H] - J[L_]).length, pole)
        G[U] = (J[L_] - J[U]).rotation_difference(e - P[U])
        P[L_] = e
        G[L_] = (J[H] - J[L_]).rotation_difference(w - e)
        P[H], G[H] = w, q
        print(s, 'bilek hata', (w - wrist).length)
    bpy.context.view_layer.objects.active = ar
    inv = ar.matrix_world.inverted()
    for n in ORDER:
        M = G[n].to_matrix().to_4x4() @ Matrix.Translation(-J[n]) @ rest[n]
        M = Matrix.Translation(P[n]) @ M
        ar.pose.bones[n].matrix = inv @ M
        bpy.context.view_layer.update()
