# Tank, zırhlı taşıyıcı, cip, ikmal sandığı.  blender -b --factory-startup -P ground_vehicles.py -- tank apc jeep crate [--fast]
import sys, os, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from ground_lib import *

OLIVE = ['6e7350', '4b3c2b', '2b2e26']
MARK = rgb('d8d6c4')


def camo_mats(m, scale, cols=OLIVE, seed=4):
    m.mats['camo'] = camo(cols, scale, seed=seed, stretch=(1, .75, 1.3))
    m.mats['paint'] = base(cols[0], .74)


def mg(p, base, fwd=1.0, s=1.0, lod=1, mat='gun', mount=True):
    """12.7 mm makineli; base = muylu, namlu +Y"""
    b = np.asarray(base, float)
    B = lambda c, sz, **k: p.box(b + np.array(c) * s, np.array(sz) * s, mat=k.pop('mat', mat), lod=k.pop('lod', lod), **k)
    B((0, .02, 0), (.09, .62, .13), bevel=.012 * s, fx={'l': [('lines', 0, 0, 1, 1, 5, 2)], 'r': [('lines', 0, 0, 1, 1, 5, 2)]})
    B((0, -.02, .075), (.085, .34, .035), lod=0)
    p.lathe(b + np.array((0, .33, .02)) * s, (0, 1, 0), [(0, .042 * s), (.34 * s, .042 * s), (.34 * s, .024 * s), (.98 * s, .022 * s), (.98 * s, .034 * s), (1.1 * s, .034 * s), (1.1 * s, 0)], seg=(8, 6, 3), mat=mat, lod=2 if lod else 0,
            keep1=[0, 1, 3, 6], keep2=[0, 3, 6])
    B((.13, .05, -.03), (.13, .3, .22), mat='paint', lod=min(lod, 1), bevel=.01 * s)
    B((.075, .05, .06), (.06, .12, .03), mat='brass', lod=0)
    for x in (-.05, .05):
        p.tube([b + np.array(q) * s for q in ((x, -.29, .02), (x, -.4, .05), (x, -.42, -.06))], .012 * s, seg=(5, 3, 3), mat='dark', lod=0)
    if mount:
        B((0, .05, -.12), (.07, .16, .14), mat='dark', lod=lod)


def wheel8(p, c, r, w, side, lug=8, rim='paint', tire_lod=2):
    """lastik tekerlek; dış yüz +side X"""
    x = side
    R = r
    prof = [(-w / 2, R * .60), (-w / 2, R * .9), (-w * .36, R), (w * .36, R), (w / 2, R * .9), (w / 2, R * .62), (w * .36, R * .58)]
    c = np.asarray(c, float)
    p.lathe(c, (x, 0, 0), prof, seg=(20, 12, 7), mat='rubber', keep1=[0, 1, 2, 3, 4, 5, 6], keep2=[0, 2, 3, 6], td=1.0, smooth=50)
    p.lathe(c, (x, 0, 0), [(w * .37, R * .60), (w * .40, R * .56), (w * .20, R * .42), (w * .24, R * .2), (w * .46, R * .17), (w * .5, R * .1), (w * .5, 0)], seg=(16, 10, 7), mat=rim,
            keep1=[0, 2, 3, 4, 6], keep2=[0, 6], td=1.3, smooth=35)
    p.cyl(c - (x * w * .5, 0, 0), c - (x * w * .3, 0, 0), R * .6, seg=(12, 8, 5), mat='dark', caps='0', lod=1)
    pts = [c + (x * w * .22, math.cos(a) * R * .31, math.sin(a) * R * .31) for a in np.linspace(0, 2 * math.pi, lug, endpoint=False)]
    p.bolts(pts, (x, 0, 0), .026 * R / .5, .03 * R / .5, 'steel')
    # diş blokları
    n = 22
    for i in range(n):
        a = 2 * math.pi * i / n
        for s, o in ((-1, 0), (1, .5)):
            a2 = a + o * 2 * math.pi / n
            d = np.array([0, math.cos(a2), math.sin(a2)])
            t = np.array([0, -math.sin(a2), math.cos(a2)])
            X = np.array([1.0, 0, 0])
            q = c + d * (R - .012) + X * s * w * .22
            h = .03 * R / .5
            A = [q + X * sx * w * .2 + t * (st * R * .085 + sx * s * R * .05) for sx, st in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
            Bk = [v + d * h * .75 for v in A]
            p.link(A, Bk, drop=('lo',), mat='rubber', lod=0, key='lug%s' % s, td=.7)


def periscope(p, c, yaw=0, w=.2, lod=1):
    R = rotm((0, 0, yaw))
    c = np.asarray(c, float)
    p.box(c, (w, .13, .09), rot=(0, 0, yaw), top=(1, .7, 0, -.02), mat='paint', lod=lod, bevel=.008, drop='d')
    p.box(c + R @ np.array([0, .065, .0]), (w * .8, .012, .05), rot=(0, 0, yaw), mat='scope', lod=0, drop='bd')


def antenna(p, b, h, lod=0):
    b = np.asarray(b, float)
    p.cyl(b, b + (0, 0, .14), .035, .025, seg=(7, 5, 3), mat='dark', lod=lod)
    p.tube([b + (0, 0, .13), b + (0, -.02, h * .5), b + (0, -.1, h)], [.011, .008, .004], seg=(4, 3, 3), mat='dark', lod=lod)


def tow_hook(p, c, d=1, sym=True):
    c = np.asarray(c, float)
    p.tube([c + (-.07, 0, .05), c + (-.07, .09 * d, .03), c + (0, .13 * d, 0), c + (.07, .09 * d, .03), c + (.07, 0, .05)], .02, seg=(6, 4, 3), sym=sym, mat='dark', lod=0)
    p.box(c + (0, -.01 * d, .05), (.24, .05, .14), sym=sym, mat='paint', lod=0, bevel=.01)


def lamp(p, c, r=.08, sym=True, d=1, box=True):
    c = np.asarray(c, float)
    p.lathe(c, (0, d, 0), [(0, r * .8), (.02, r), (.09, r), (.09, r * .86), (.075, r * .82)], seg=(10, 7, 4), sym=sym, mat='dark', lod=1, key=f'lampb{r}')
    p.lathe(c + (0, .07 * d, 0), (0, d, 0), [(0, r * .84), (.018, r * .5), (.024, 0)], seg=(10, 7, 4), sym=sym, mat='lamp', lod=1, key=f'lampg{r}')


def jerry(p, c, rot=0, lod=0):
    c = np.asarray(c, float)
    p.box(c, (.34, .16, .44), rot=(0, 0, rot), bevel=.03, mat='paint', lod=lod, key='jerry', fx={'f': [('panel', .15, .15, .85, .8, .012), ('lines', .15, .15, .85, .8, 2, 2, .01)], 'b': [('panel', .15, .15, .85, .8, .012)]})
    p.box(c + (0, 0, .25), (.2, .03, .05), rot=(0, 0, rot), mat='paint', lod=0)


def tank():
    m = Model('tank', bevel_r=.012, ao_dist=.7, seed=1)
    camo_mats(m, .62)
    m.track_tex = track_texture
    b = m.part('body')
    b.defaults = dict(mat='camo')
    # alt tekne
    hull = [(-3.45, .62), (-3.1, .46), (2.7, .46), (3.62, .98), (3.62, 1.06), (-3.62, 1.06)]
    b.prism(hull, 'x', -1.13, 1.13, drop=(4,), mat={'*': 'camo', 1: 'under', 'lo': 'under', 'hi': 'under'}, fx={2: [('bolts', .04, .1, .96, .9, .016, .3), ('lines', 0, 0, 1, 1, 3, 1)]})
    # üst tekne: eğimli ön zırh
    up = [(-3.7, 1.04), (3.62, 1.04), (3.66, 1.09), (1.62, 1.44), (-3.62, 1.44), (-3.72, 1.36)]
    b.prism(up, 'x', -1.80, 1.80, bevel=.022, mat={'*': 'camo', 0: 'under'},
            fx={2: [('lines', 0, 0, 1, 1, 3, 1, .01), ('bolts', .02, .06, .98, .94, .016, .33)], 4: [], 3: [('lines', 0, .0, 1, .42, 4, 3, .008)]})
    # çamurluk uçları
    b.hexa([(1.14, 3.6, .98), (1.8, 3.6, .98), (1.14, 3.95, .74), (1.8, 3.95, .74), (1.14, 3.6, 1.06), (1.8, 3.6, 1.06), (1.14, 3.98, .8), (1.8, 3.98, .8)], sym=True, lod=1)
    b.box((1.47, -3.76, .88), (.64, .03, .42), sym=True, mat='rubber', lod=1)
    # yan etek: modüler zırh
    ys = np.linspace(3.3, -3.45, 7)
    for i in range(6):
        y0, y1 = ys[i] - .015, ys[i + 1] + .015
        zb = .60 if i < 3 else .72
        th = .11 if i < 3 else .06
        b.prism([(y0, zb + (.2 if i == 0 else 0)), (y0, 1.40), (y1, 1.40), (y1, zb + (.12 if i == 5 else 0))], 'x', 1.80, 1.80 + th, sym='u' if i == 1 else True, bevel=.014, lod=2,
                fx={'hi': [('bolts', .08, .14, .92, .9, .02, .32), ('lines', 0, 0, 1, 1, 2 if i < 3 else 1, 1, .008)]}, drop=('lo',))
    # motor güvertesi
    for x in (-.62, .62):
        b.box((x, -2.75, 1.455), (1.08, 1.25, .05), bevel=.01, lod=1, drop='d', fx={'u': [('grille', .06, .06, .94, .46, 9, 'h'), ('grille', .06, .54, .94, .94, 9, 'h')]})
        b.lathe((x, -1.72, 1.44), (0, 0, 1), [(0, .3), (.06, .3), (.06, .27), (.03, .27), (.03, 0)], seg=(16, 10, 6), lod=1, mat='paint', keep1=[0, 1, 4])
        for k in range(4):
            a = k * math.pi / 4
            b.bar((x - math.cos(a) * .27, -1.72 - math.sin(a) * .27, 1.49), (x + math.cos(a) * .27, -1.72 + math.sin(a) * .27, 1.49), .012, mat='dark')
    b.box((0, -1.72, 1.45), (.45, .5, .04), lod=0, drop='d', bevel=.008)
    # arka: egzoz ızgaraları, kutular, çeki
    for x in (-.78, .78):
        b.box((x, -3.72, 1.24), (.9, .07, .26), lod=1, bevel=.012, drop='f', fx={'b': [('grille', .04, .1, .96, .9, 5, 'h')]}, mat='dark')
    b.box((0, -3.62, .84), (1.7, .06, .34), lod=1, bevel=.01, drop='f', fx={'b': [('lines', 0, 0, 1, 1, 3, 1), ('bolts', .03, .08, .97, .92, .015, .2)]})
    tow_hook(b, (.8, -3.64, .74), -1)
    tow_hook(b, (.72, 3.42, .82), 1)
    b.cyl((0, -3.64, .78), (0, -3.78, .78), .07, seg=(8, 6, 4), mat='dark', lod=0)
    for x in (-1.5, 1.5):
        b.box((x, -3.745, 1.27), (.26, .06, .1), mat='dark', lod=0, drop='f')
        b.box((x - .05, -3.776, 1.27), (.08, .012, .06), mat='lampr', lod=0, drop='f', key='tl')
        b.box((x + .05, -3.776, 1.27), (.08, .012, .06), mat='lampo', lod=0, drop='f', key='tl2')
    # sürücü kapağı ve periskoplar
    b.lathe((-.55, 1.42, 1.43), (0, 0, 1), [(0, .3), (.045, .28), (.055, 0)], seg=(14, 9, 5), lod=1, mat='camo', keep1=[0, 2])
    for x, yw in ((-.8, 25), (-.55, 0), (-.3, -25)):
        periscope(b, (x, 1.76 - abs(x + .55) * .3, 1.45), yw, .19)
    # ön farlar + koruma
    for sx in (-1, 1):
        c = np.array([sx * 1.36, 2.98, 1.31])
        b.box(c, (.36, .16, .18), mat='camo', lod=1, bevel=.012)
        for k in (-.09, .09):
            lamp(b, c + (k, .06, 0), .062, sym=False)
        b.tube([c + (-.23, .1, -.1), c + (-.23, .22, .1), c + (0, .24, .14), c + (.23, .22, .1), c + (.23, .1, -.1)], .014, seg=(5, 3, 3), mat='dark', lod=0)
    # yedek palet baklaları ön zırhta
    for i in range(5):
        b.box((-.0 + (i - 2) * .27 + .15, 2.92, 1.235), (.245, .17, .07), rot=(-9.6, 0, 0), mat='dark', lod=0, key='spl', bevel=.012, fx={'u': [('recess', .12, .15, .88, .85, .015)]})
    # çeki halatı
    b.tube([(1.62, 1.35, 1.47), (1.66, .4, 1.47), (1.64, -1.2, 1.47), (1.6, -2.7, 1.47), (1.45, -3.2, 1.47), (1.2, -3.35, 1.47)], .022, seg=(6, 3, 3), mat='steel', lod=0)
    b.tube([(-1.62, 1.35, 1.47), (-1.66, .4, 1.47), (-1.64, -1.2, 1.47), (-1.6, -2.7, 1.47), (-1.45, -3.2, 1.47), (-1.2, -3.35, 1.47)], .022, seg=(6, 3, 3), mat='steel', lod=0)
    # avadanlık
    b.box((1.62, .9, 1.49), (.07, 1.15, .05), mat='wood', lod=0, sym=False)
    b.box((1.62, 1.55, 1.49), (.2, .28, .03), mat='dark', lod=0, bevel=.006)
    # paletler
    wy = [2.32 - i * .765 for i in range(7)]
    circ = [(y, .40, .40) for y in wy] + [(3.12, .66, .34), (-3.12, .70, .34)]
    path = wrap_path(circ, .14)
    # üst kol: sarkma
    path[:, 1] = np.where((path[:, 1] > .9), path[:, 1] - .03 * np.sin((path[:, 0] + 3.1) * 4) ** 2, path[:, 1])
    path[:, 1] = np.maximum(path[:, 1], .035)
    for sd, sx in (('L', -1), ('R', 1)):
        t = m.part('track_' + sd, (0, 0, 0))
        t.add(track_prim(path, sx * 1.47 - .31, sx * 1.47 + .31, .07, 48, lods=(1, 2, 6), teeth=.012))
    # yol tekerlekleri
    def road(p, c, sx):
        c = np.asarray(c, float)
        p.lathe(c + (sx * .15, 0, 0), (sx, 0, 0), [(-.075, .33), (.055, .33), (.075, .31), (.075, .285)], seg=(18, 11, 7), mat='rubber', keep1=[0, 1, 3], keep2=[0, 1, 3], td=.8)
        p.lathe(c - (sx * .15, 0, 0), (sx, 0, 0), [(-.075, .2), (-.075, .33), (.075, .33)], seg=(14, 9, 7), mat='rubber', lod=1, keep1=[1, 2], td=.6)
        p.lathe(c + (sx * .15, 0, 0), (sx, 0, 0), [(.075, .285), (.02, .25), (.0, .14), (.075, .115), (.09, 0)], seg=(14, 9, 6), mat='camo', keep1=[0, 2, 4], keep2=[0, 4], td=1.6, fx={0: [('bcircle', .68, 10, .014), ('bcircle', .26, 6, .012)]})
    w = m.part('wheel_L1', (-1.47, wy[0], .40))
    road(w, w.origin, -1)
    for i in range(7):
        if i:
            m.alias(f'wheel_L{i+1}', 'wheel_L1', (-1.47, wy[i], .40))
        m.alias(f'wheel_R{i+1}', 'wheel_L1', (1.47, wy[i], .40), mirror=True)

    def spr(p, c, sx, r, teeth):
        c = np.asarray(c, float)
        p.lathe(c, (sx, 0, 0), [(-.2, r * .82), (.2, r * .82), (.2, r * .7), (.1, r * .5), (.12, r * .25), (.24, r * .22), (.24, 0)], seg=(16, 10, 6), mat='camo', keep1=[0, 1, 3, 6], keep2=[0, 1, 6])
        for k in range(teeth):
            a = 2 * math.pi * k / teeth
            d, t = np.array([0, math.cos(a), math.sin(a)]), np.array([0, -math.sin(a), math.cos(a)])
            X = np.array([1.0, 0, 0])
            q = c + X * sx * .17
            A = [q + d * r * .78 + t * s * .045 + X * e * .03 for s, e in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
            B = [q + d * r * 1.02 + t * s * .018 + X * e * .02 for s, e in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
            p.link(A, B, drop=('lo',), mat='steel', lod=0, key='tooth')
    s1 = m.part('sprocket_L', (-1.47, -3.12, .70))
    spr(s1, s1.origin, -1, .33, 11)
    m.alias('sprocket_R', 'sprocket_L', (1.47, -3.12, .70), mirror=True)
    s2 = m.part('idler_L', (-1.47, 3.12, .66))
    spr(s2, s2.origin, -1, .33, 0)
    m.alias('idler_R', 'idler_L', (1.47, 3.12, .66), mirror=True)

    # ------- taret
    O = (0, -.1, 1.44)
    t = m.part('turret', O)
    t.defaults = dict(mat='camo')
    t.cyl((0, -.1, 1.42), (0, -.1, 1.50), 1.08, seg=(24, 14, 8), caps='', lod=1, mat='dark')
    A = [(-.95, 1.0), (-1.40, .35), (-1.44, -1.55), (-1.28, -2.45), (1.28, -2.45), (1.44, -1.55), (1.40, .35), (.95, 1.0)]
    Bt = [(-.62, .62), (-1.12, .12), (-1.18, -1.55), (-1.12, -2.38), (1.12, -2.38), (1.18, -1.55), (1.12, .12), (.62, .62)]
    t.frustum(A, Bt, [1.50, 1.50, 1.50, 1.66, 1.66, 1.50, 1.50, 1.50], [2.20, 2.24, 2.26, 2.24, 2.24, 2.26, 2.24, 2.20], bevel=.025, mat={'*': 'camo', 'lo': 'under'},
              fx={1: [('lines', 0, 0, 1, 1, 3, 1, .01), ('bolts', .02, .08, .98, .92, .016, .3)], 5: [('lines', 0, 0, 1, 1, 3, 1, .01), ('bolts', .02, .08, .98, .92, .016, .3)], 'hi': [('lines', 0, 0, 1, 1, 3, 4, .008)]})
    # ok başı ön zırh modülleri
    for sx in (-1, 1):
        I = [(sx * .30, .55, 1.50), (sx * .30, 1.42, 1.60), (sx * .30, 1.62, 1.80), (sx * .30, .45, 2.23)]
        Ou = [(sx * 1.44, .1, 1.50), (sx * 1.44, .62, 1.60), (sx * 1.46, .78, 1.80), (sx * 1.20, -.05, 2.25)]
        t.link(I, Ou, bevel=.022, lod=2, fx={1: [('bolts', .05, .1, .95, .9, .016, .3)], 2: [('lines', 0, 0, 1, 1, 2, 1, .01), ('bolts', .04, .06, .96, .94, .018, .28)]})
    # taret yan ek zırh / stowage
    for sx in (-1, 1):
        t.hexa([(sx * 1.40, -2.2, 1.68), (sx * 1.60, -2.2, 1.72), (sx * 1.42, -.45, 1.62), (sx * 1.62, -.45, 1.68), (sx * 1.18, -2.2, 2.16), (sx * 1.40, -2.2, 2.14), (sx * 1.20, -.45, 2.18), (sx * 1.44, -.45, 2.14)],
               bevel=.018, lod=1, fx={'r': [('lines', 0, 0, 1, 1, 4, 1, .01), ('bolts', .02, .08, .98, .92, .015, .22)], 'l': [('lines', 0, 0, 1, 1, 4, 1, .01)]})
        # sis havanları
        for k in range(4):
            a = math.radians(18 + 17 * k)
            q = np.array([sx * (1.40 - k * .02), -.05 - k * .105, 2.13])
            d = np.array([sx * math.sin(a), math.cos(a), .45])
            d /= np.linalg.norm(d)
            t.cyl(q, q + d * .26, .048, seg=(8, 6, 3), mat='dark', lod=1 if k % 2 == 0 else 0, bev=.0, key='smk')
        t.box((sx * 1.36, -.2, 2.07), (.1, .5, .08), lod=0, mat='paint')
    # arka sepet
    for z in (1.78, 1.95, 2.12):
        t.tube([(-1.22, -2.4, z), (-1.22, -2.86, z), (1.22, -2.86, z), (1.22, -2.4, z)], .016, seg=(4, 3, 3), mat='dark', lod=1 if z != 1.95 else 0, smooth=30)
    for x in np.linspace(-1.22, 1.22, 7):
        t.bar((x, -2.86, 1.78), (x, -2.86, 2.12), .012, mat='dark')
    t.box((0, -2.62, 1.79), (2.4, .46, .02), mat='dark', lod=1)
    for x, w_, h_, mt in ((-.85, .6, .3, 'canvas'), (-.2, .55, .26, 'canvas'), (.4, .5, .32, 'paint'), (.93, .45, .28, 'canvas')):
        t.box((x, -2.62, 1.8 + h_ / 2), (w_, .38, h_), bevel=.06, bevel_lods=1, mat=mt, lod=1 if mt == 'canvas' else 0, smooth=60, fx={'b': [('lines', 0, 0, 1, 1, 3, 1, .02)], 'u': [('lines', 0, 0, 1, 1, 3, 1, .02)]})
    # komutan kulesi + kapak
    c = np.array([.52, -.55, 2.24])
    t.lathe(c, (0, 0, 1), [(0, .40), (.09, .37), (.11, .30), (.11, 0)], seg=(18, 10, 6), lod=2, mat='camo', keep1=[0, 1, 3])
    t.lathe(c + (0, 0, .11), (0, 0, 1), [(0, .28), (.04, .27), (.055, 0)], seg=(16, 9, 5), lod=0, mat='paint')
    for k in range(6):
        a = math.radians(k * 60 + 30)
        periscope(t, c + (math.sin(a) * .35, math.cos(a) * .35, .08), -math.degrees(a), .16, lod=0)
    # panoramik nişangah
    q = np.array([.62, .02, 2.24])
    t.cyl(q, q + (0, 0, .14), .15, .13, seg=(12, 8, 5), lod=1, mat='paint')
    t.box(q + (0, 0, .27), (.27, .27, .27), bevel=.04, lod=1, mat='camo', fx={'f': [('recess', .15, .2, .85, .85, .03), ('rect', .2, .25, .8, .8, rgb('0d1a22'), .06)]})
    # nişancı görüşü
    t.box((.55, .47, 2.27), (.42, .42, .17), top=(.9, .8), lod=1, bevel=.015, drop='d', fx={'f': [('rect', .1, .15, .9, .85, rgb('0d1a22'), .06), ('panel', .05, .08, .95, .92)]})
    # doldurucu kapağı ve makineli
    c = np.array([-.52, -.6, 2.24])
    t.lathe(c, (0, 0, 1), [(0, .36), (.06, .34), (.06, .29), (.085, .27), (.1, 0)], seg=(18, 10, 6), lod=1, mat='camo', keep1=[0, 1, 4])
    mg(t, c + (0, .42, .27), s=.92)
    t.box(c + (0, .40, .09), (.1, .12, .2), lod=1, mat='dark')
    # tavan ayrıntısı
    t.box((0, -1.75, 2.27), (1.5, .8, .035), lod=0, drop='d', bevel=.01, fx={'u': [('lines', 0, 0, 1, 1, 2, 1, .01), ('bolts', .03, .06, .97, .94, .018, .24)]})
    t.box((-.05, -1.15, 2.28), (.32, .24, .07), lod=0, drop='d', bevel=.01, fx={'u': [('grille', .1, .1, .9, .9, 5, 'h')]})
    t.cyl((.92, -1.95, 2.2), (.92, -1.95, 2.48), .02, seg=(6, 4, 3), lod=0, mat='dark')
    t.lathe((.92, -1.95, 2.46), (0, 0, 1), [(0, .02), (.02, .06), (.07, .06), (.09, 0)], seg=(8, 5, 3), lod=0, mat='dark')
    antenna(t, (-1.0, -2.15, 2.24), .52)
    antenna(t, (1.05, -2.2, 2.24), .52)
    for x, y in ((-1.02, -1.2), (1.02, -1.2), (-.95, -.2), (.95, -1.9)):
        t.handle((x, y - .13, 2.24), (x, y + .13, 2.24), (0, 0, .06), .011)
    # takım rengi şeritleri
    for sx in (-1, 1):
        t.hexa([(sx * 1.605, -1.75, 1.80), (sx * 1.62, -1.75, 1.80), (sx * 1.625, -1.05, 1.80), (sx * 1.64, -1.05, 1.80), (sx * 1.475, -1.75, 2.03), (sx * 1.49, -1.75, 2.03), (sx * 1.505, -1.05, 2.03), (sx * 1.52, -1.05, 2.03)], mat='team', lod=2, drop='l' if sx > 0 else 'l')
    t.box((-.35, -2.0, 2.29), (.55, .3, .02), mat='team', lod=2, drop='d')
    # ------- namlu
    g = m.part('barrel', (0, .72, 1.88), parent='turret')
    g.defaults = dict(mat='camo')
    g.box((0, 1.05, 1.88), (.56, .72, .5), top=(.86, .8, 0, -.02), bevel=.035, lod=2, fx={'f': [('bolts', .08, .08, .92, .92, .018, .14)]})
    g.lathe((0, 1.38, 1.88), (0, 1, 0), [(0, .2), (.05, .2), (.12, .135), (1.05, .125), (1.05, .118), (1.12, .118), (1.12, .165), (1.2, .178), (1.72, .178), (1.8, .165), (1.8, .115), (2.55, .108), (2.55, .115), (2.6, .115), (2.6, .106), (3.62, .098), (3.62, .118), (3.86, .118), (3.86, .066), (3.6, .062)],
            seg=(16, 10, 6), keep1=[0, 1, 2, 5, 6, 9, 10, 15, 16, 17, 18, 19], keep2=[2, 5, 6, 9, 10, 17], td=1.0, smooth=35)
    g.cyl((0, 4.98, 1.88), (0, 5.02, 1.88), .064, seg=(10, 6, 4), mat='black', caps='1', lod=1)
    g.box((0, 5.12, 2.015), (.07, .12, .05), lod=0, mat='dark')
    g.cyl((.21, 1.3, 1.93), (.21, 1.62, 1.93), .03, seg=(8, 5, 3), lod=0, mat='gun')
    g.empty('muzzle', (0, 5.26, 1.88))
    g.empty('muzzle2', (.21, 1.66, 1.93))
    b.empty('exhaust', (-.78, -3.8, 1.3))
    t.empty('cockpit', (.52, -.55, 2.75))
    b.empty('seat', (.52, -.5, 1.4))
    # yazılar
    for sx in (-1, 1):
        m.decal('214', (sx * 1.6, -.72, 1.90), (sx, 0, .25), .24, MARK, w=.42, parts=['turret'], depth=.25)
        m.decal('214', (sx * 1.9, 1.65, 1.13), (sx, 0, 0), .17, MARK, depth=.15, parts=['body'])
    m.decal('06-214', (.75, 3.0, .75), (0, .8, -1), .12, MARK, up=(0, 1, .8), depth=.3, parts=['body'], cos=.3)

    def paint(c):
        land_grime(c, 1.05, .9, .38)
        bi = m.partidx('barrel')
        k = (c.part == bi) & (c.P[:, 1] > 4.95)
        c.C[k] = mix(c.C[k], rgb('1c1b1a')[None], smooth(4.95, 5.15, c.P[k, 1]) * .8)
    m.paint = paint
    m.build()


def apc():
    m = Model('apc', bevel_r=.012, ao_dist=.7, seed=2)
    camo_mats(m, .7, seed=14)
    b = m.part('body')
    b.defaults = dict(mat='camo')
    # alt tekne (tekerlek arası)
    b.prism([(-3.2, 1.2), (-3.2, .8), (-2.9, .52), (2.75, .52), (3.3, .85), (3.3, 1.2)], 'x', -.94, .94, drop=(5,), mat={'*': 'camo', 2: 'under', 'lo': 'under', 'hi': 'under'})
    # üst gövde
    H = [(1.44, 2.55, 1.16), (1.45, 2.4, 1.30), (1.45, -3.3, 1.30), (1.44, -3.3, 1.16), (1.12, 3.40, 1.16), (1.10, 3.46, 1.28), (1.16, 1.75, 1.98), (1.18, -3.2, 2.0), (1.0, 1.55, 2.0), (1.0, 3.2, .84), (1.42, -3.34, 1.2)]
    pts = [(sx * x, y, z) for x, y, z in H if z > .9 for sx in (-1, 1)]
    b.hull(pts, bevel=.022, mat={'*': 'camo', 'd': 'under'}, fx={'r': [('lines', 0, 0, 1, 1, 5, 1, .008), ('bolts', .02, .06, .98, .94, .014, .3)], 'l': [('lines', 0, 0, 1, 1, 5, 1, .008), ('bolts', .02, .06, .98, .94, .014, .3)],
                                                             'u': [('lines', 0, 0, 1, 1, 3, 5, .008)], 'b': []})
    # burun altı: dalga kıran levha
    b.hexa([(-1.08, 3.32, .86), (1.08, 3.32, .86), (-1.08, 3.40, .84), (1.08, 3.40, .84), (-1.1, 3.44, 1.24), (1.1, 3.44, 1.24), (-1.1, 3.51, 1.22), (1.1, 3.51, 1.22)], bevel=.012, lod=1, fx={'f': [('bolts', .02, .08, .98, .92, .014, .25), ('lines', 0, 0, 1, 1, 4, 1, .008)]})
    # ön eğimli zırhta kapak ve levha
    q = [(-1.02, 3.40, 1.31), (1.02, 3.40, 1.31), (1.0, 1.9, 1.94), (-1.0, 1.9, 1.94)]
    b.plate(q, (.06, .1, .94, .5), .022, mat='camo', lod=1, taper=.01, bevel=.006, fx={'u': [('bolts', .02, .08, .98, .92, .014, .22)]})
    b.plate(q, (.52, .6, .92, .95), .03, mat='camo', lod=0, taper=.03, bevel=.006, fx={'u': [('grille', .06, .08, .94, .92, 8, 'h')]})
    # yan ek zırh kasetleri
    for y0, y1 in ((1.55, .55), (.5, -.55), (-.6, -1.75), (-1.8, -3.0)):
        qs = [(1.455, y1, 1.33), (1.455, y0, 1.33), (1.20, y0, 1.92), (1.20, y1, 1.92)]
        b.plate(qs, (.02, .04, .98, .86), .045, sym='u' if y0 == .5 else True, lod=1, taper=.04, bevel=.012, fx={'u': [('bolts', .05, .1, .95, .9, .016, .28)]}, drop=('lo',))
    # tekerlek üstü lastik çamurluk
    wy = [2.32, .98, -.62, -1.98]
    wn = ['F', 'M', 'N', 'R']
    for y in wy:
        b.prism([(y - .66, 1.0), (y - .5, 1.17), (y + .5, 1.17), (y + .66, 1.0), (y + .64, .98), (y + .49, 1.14), (y - .49, 1.14), (y - .64, .98)], 'x', .95, 1.47, sym=True, mat='rubber', lod=1, key='flap')
    # süspansiyon
    for y in wy:
        b.box((.98, y, .6), (.5, .14, .12), sym=True, mat='under', lod=1, key='arm')
        b.cyl((.95, y + .16, .55), (.90, y + .10, 1.12), .05, sym=True, mat='dark', lod=0, seg=(8, 5, 3), caps='')
    # farlar + koruma
    for sx in (-1, 1):
        c = np.array([sx * .95, 3.30, 1.46])
        b.box(c + (0, -.04, -.02), (.34, .2, .2), lod=1, bevel=.02)
        for k in (-.08, .08):
            lamp(b, c + (k, .05, 0), .06, sym=False)
        b.tube([c + (-.2, .0, -.12), c + (-.2, .18, .02), c + (0, .2, .1), c + (.2, .18, .02), c + (.2, .0, -.12)], .012, seg=(5, 3, 3), mat='dark', lod=0)
        # aynalar
        b.tube([(sx * 1.2, 1.95, 1.85), (sx * 1.38, 2.05, 2.0), (sx * 1.44, 2.05, 2.08)], .013, seg=(5, 3, 3), mat='dark', lod=0)
        b.box((sx * 1.37, 2.06, 2.12), (.18, .05, .24), mat='dark', lod=1, bevel=.012, fx={'b': [('rect', .08, .08, .92, .92, rgb('8a99a5'), .05, .3)]})
    tow_hook(b, (.6, 3.44, .92), 1)
    tow_hook(b, (.8, -3.32, .9), -1)
    # sürücü/komutan kapakları
    for x in (-.55,):
        b.lathe((x, 1.35, 1.99), (0, 0, 1), [(0, .3), (.05, .28), (.065, 0)], seg=(16, 10, 6), lod=1, keep1=[0, 2])
        for k in (-1, 0, 1):
            periscope(b, (x + k * .23, 1.72 - abs(k) * .08, 2.0), -k * 25, .18)
    b.lathe((.5, 1.25, 1.99), (0, 0, 1), [(0, .28), (.05, .26), (.065, 0)], seg=(16, 10, 6), lod=1, keep1=[0, 2])
    # tavan: arka kapaklar, havalandırma, istif
    for x in (-.5, .5):
        b.box((x, -2.35, 2.02), (.84, 1.1, .05), bevel=.015, lod=1, drop='d', fx={'u': [('panel', .05, .05, .95, .95, .01), ('lines', .05, .05, .95, .95, 1, 3, .01)]})
        b.handle((x - .1, -1.95, 2.045), (x + .1, -1.95, 2.045), (0, 0, .05), .01)
    b.box((.85, .55, 2.02), (.42, .7, .1), bevel=.02, lod=1, drop='d', mat='paint', fx={'u': [('grille', .1, .06, .9, .94, 8, 'h')]})
    # egzoz (sağ)
    b.box((1.42, 1.15, 1.72), (.16, .75, .22), bevel=.03, lod=1, mat='dark', fx={'r': [('grille', .05, .1, .95, .9, 9, 'v')]})
    b.cyl((1.42, .78, 1.72), (1.42, .60, 1.78), .06, seg=(9, 6, 4), mat='dark', lod=1, caps='')
    b.empty('exhaust', (1.42, .58, 1.79))
    # arka rampa
    b.plate([(-1.0, -3.31, 1.2), (1.0, -3.31, 1.2), (.98, -3.22, 1.92), (-.98, -3.22, 1.92)], (.04, -.5, .96, .94), .06, lod=1, bevel=.015, taper=.01,
            fx={'u': [('door', .30, .1, .70, .92), ('bolts', .02, .03, .98, .97, .016, .25)]})
    for sx in (-1, 1):
        b.box((sx * 1.2, -3.34, 1.42), (.2, .12, .42), lod=1, bevel=.015, mat='paint')
        b.box((sx * 1.2, -3.405, 1.52), (.1, .02, .08), mat='lampr', lod=0, key='tl')
        b.box((sx * 1.2, -3.405, 1.38), (.1, .02, .08), mat='lampo', lod=0, key='tl2')
        jerry(b, (sx * 1.24, -3.36, 1.78), 0)
    # yan basamak, halat, kürek
    b.box((1.462, .18, 1.22), (.03, .5, .05), sym=True, lod=0, mat='dark')
    b.tube([(-1.47, 2.2, 1.24), (-1.5, 1.2, 1.22), (-1.5, -1.0, 1.22), (-1.47, -2.8, 1.24)], .018, seg=(5, 3, 3), mat='steel', lod=0)
    for x, y in ((-.95, .2), (.95, -.6), (-.95, -1.4), (.95, -1.5)):
        b.handle((x, y - .13, 1.99), (x, y + .13, 1.99), (0, 0, .06), .011)
    antenna(b, (-1.05, -2.95, 1.98), .75)
    # takım rengi
    b.plate([(1.455, -3.0, 1.33), (1.455, -1.8, 1.33), (1.20, -1.8, 1.92), (1.20, -3.0, 1.92)], (.2, .2, .8, .66), .058, sym=True, mat='team', lod=2)
    b.box((0, .95, 2.005), (.5, .34, .02), mat='team', lod=2, drop='d')
    # tekerlekler
    nm = ['FL', 'ML1', 'ML2', 'RL']
    w = m.part('wheel_FL', (-1.23, wy[0], .55))
    wheel8(w, w.origin, .55, .40, -1)
    for i in range(4):
        if i:
            m.alias('wheel_' + nm[i], 'wheel_FL', (-1.23, wy[i], .55))
        m.alias('wheel_' + nm[i].replace('L', 'R', 1), 'wheel_FL', (1.23, wy[i], .55), mirror=True)
    # taret
    t = m.part('turret', (0, -.75, 1.99))
    t.defaults = dict(mat='camo')
    t.cyl((0, -.75, 1.98), (0, -.75, 2.05), .82, seg=(24, 14, 8), caps='', lod=1, mat='dark')
    T = [(.62, .12, 2.04), (.90, -.25, 2.04), (.92, -1.45, 2.04), (.6, -1.72, 2.06), (.42, .02, 2.42), (.62, -.25, 2.50), (.66, -1.4, 2.52), (.5, -1.6, 2.48), (.70, .16, 2.14), (.98, -.25, 2.16), (.98, -1.42, 2.16)]
    t.hull([(sx * x, y, z) for x, y, z in T for sx in (-1, 1)], bevel=.018, mat={'*': 'camo', 'd': 'under'}, fx={'u': [('lines', 0, 0, 1, 1, 2, 3, .008)], 'r': [('bolts', .04, .08, .96, .92, .014, .22)], 'l': [('bolts', .04, .08, .96, .92, .014, .22)]})
    # nişangahlar
    t.box((.40, -.28, 2.56), (.26, .34, .2), bevel=.025, lod=1, drop='d', fx={'f': [('rect', .12, .15, .88, .85, rgb('0d1a22'), .06)]})
    t.cyl((-.36, -.85, 2.5), (-.36, -.85, 2.58), .12, seg=(12, 8, 5), lod=1, mat='paint')
    t.box((-.36, -.85, 2.67), (.2, .2, .19), bevel=.03, lod=1, fx={'f': [('rect', .15, .15, .85, .85, rgb('0d1a22'), .06)]})
    t.lathe((.28, -1.05, 2.51), (0, 0, 1), [(0, .25), (.04, .23), (.05, 0)], seg=(14, 9, 5), lod=1, keep1=[0, 2])
    # tanksavar füze kutuları (sol)
    for z in (2.20, 2.40):
        t.box((-1.10, -.8, z), (.20, 1.15, .18), bevel=.015, lod=1, mat='paint', key='atgm', fx={'f': [('hatch', .1, .1, .9, .9)], 'b': [('hatch', .1, .1, .9, .9)], 'l': [('lines', 0, 0, 1, 1, 4, 1)]})
    t.box((-.95, -.8, 2.3), (.2, .3, .16), lod=1, mat='dark')
    # sis havanları
    for sx in (-1, 1):
        for k in range(3):
            a = math.radians(15 + 20 * k)
            q0 = np.array([sx * (.80 + .0 * k), -.18 - k * .11, 2.36])
            d = nrm(np.array([sx * math.sin(a), math.cos(a), .5]))
            t.cyl(q0, q0 + d * .22, .042, seg=(8, 5, 3), mat='dark', lod=1 if k == 1 else 0, key='smk')
    # arka sepet
    for z in (2.18, 2.42):
        t.tube([(-.55, -1.6, z), (-.55, -1.98, z), (.55, -1.98, z), (.55, -1.6, z)], .014, seg=(4, 3, 3), mat='dark', lod=0, smooth=30)
    for x in np.linspace(-.55, .55, 5):
        t.bar((x, -1.98, 2.12), (x, -1.98, 2.42), .011, mat='dark')
    t.box((-.22, -1.8, 2.25), (.55, .3, .24), bevel=.05, mat='canvas', lod=1, smooth=60, fx={'b': [('lines', 0, 0, 1, 1, 3, 1, .02)]})
    t.box((.32, -1.8, 2.23), (.4, .3, .2), bevel=.03, mat='paint', lod=0)
    g = m.part('barrel', (0, .02, 2.26), parent='turret')
    g.defaults = dict(mat='camo')
    g.box((0, .16, 2.26), (.36, .42, .32), top=(.8, .8), bevel=.025, lod=2, fx={'f': [('bolts', .1, .1, .9, .9, .014, .1)]})
    g.lathe((0, .34, 2.26), (0, 1, 0), [(0, .09), (.08, .085), (.1, .062), (.75, .055), (.78, .044), (2.2, .036), (2.2, .058), (2.46, .058), (2.46, .024), (2.36, .02), (2.36, 0)], seg=(12, 8, 5), mat='gun', keep1=[0, 1, 3, 5, 6, 7, 8, 10], keep2=[0, 3, 7])
    for y in (2.6, 2.68):
        g.box((0, y, 2.26), (.122, .035, .05), mat='black', lod=0)
    g.cyl((.13, .3, 2.32), (.13, .72, 2.32), .022, seg=(7, 5, 3), lod=0, mat='gun')
    g.empty('muzzle', (0, 2.84, 2.26))
    t.empty('cockpit', (-.36, -.6, 2.85))
    b.empty('seat', (-.5, 1.3, 1.3))
    for sx in (-1, 1):
        m.decal('7-103', (sx * 1.36, -.02, 1.62), (sx, 0, .4), .17, MARK, parts=['body'], depth=.2)
        m.decal('103', (sx * .85, -1.1, 2.33), (sx, 0, .5), .15, MARK, parts=['turret'], depth=.3)
    m.decal('7-103', (.72, -3.3, 1.75), (0, -1, 0), .08, MARK, parts=['body'], depth=.25)
    m.decal('7-103', (0, 3.45, 1.04), (0, 1, 0), .1, MARK, parts=['body'], depth=.2)
    m.paint = lambda c: land_grime(c, 1.35, .85, .38)
    m.build()


def jeep():
    m = Model('jeep', bevel_r=.01, ao_dist=.5, seed=3)
    camo_mats(m, 1.0, ['7a7a58', '574a36', '3a3f30'], seed=23)
    b = m.part('body')
    b.defaults = dict(mat='camo')
    # şasi
    b.prism([(-2.1, .78), (-2.1, .55), (-1.0, .42), (1.0, .42), (2.05, .58), (2.05, .78)], 'x', -.52, .52, mat='under', lod=2, drop=(5,))
    # alt kabin (kapılar)
    b.hull([(sx * x, y, z) for sx in (-1, 1) for x, y, z in ((.92, .92, .52), (.92, -.88, .52), (1.05, .98, .84), (1.05, -.92, .84), (1.03, 1.0, 1.24), (1.03, -2.12, 1.24), (1.02, -2.12, 1.06), (1.05, -.95, 1.0))], bevel=.022,
           mat={'*': 'camo', 'd': 'under'})
    b.box((0, -1.55, .98), (1.96, 1.2, .3), lod=2, bevel=.02, drop='u')
    b.box((0, -2.12, .92), (1.7, .12, .4), lod=1, bevel=.02, fx={'b': [('panel', .2, .2, .8, .95)]})
    # kaput
    hood = [(.98, .92, 1.27), (.84, 2.02, 1.12), (.98, .92, 1.02), (.84, 2.12, .72), (.84, 2.14, .98), (.70, 1.98, 1.17), (.80, .95, 1.33)]
    b.hull([(sx * x, y, z) for sx in (-1, 1) for x, y, z in hood], bevel=.025, mat={'*': 'camo', 'd': 'under'}, fx={'u': [('lines', 0, 0, 1, 1, 3, 1, .01), ('grille', .37, .3, .63, .62, 7, 'h')]})
    b.box((0, 1.48, .82), (1.24, 1.1, .56), mat='under', lod=1, drop='u')
    # ızgara ve farlar
    b.box((0, 2.12, .92), (1.0, .07, .34), lod=1, bevel=.012, fx={'f': [('grille', .03, .08, .97, .92, 9, 'v')]})
    for sx in (-1, 1):
        c = np.array([sx * .68, 2.10, .95])
        b.box(c, (.3, .1, .28), lod=1, bevel=.02)
        lamp(b, c + (0, .02, .02), .085, sym=False)
        b.box(c + (0, .055, -.11), (.2, .02, .035), mat='lampo', lod=0)
        # çamurluk
        b.prism([(.78, .66), (1.0, 1.06), (1.24, 1.12), (1.78, 1.10), (2.02, .92), (2.06, .84), (2.12, .86), (2.08, .96), (1.82, 1.16), (1.24, 1.18), (.95, 1.12), (.72, .70)], 'x', sx * .74, sx * 1.09, lod=1, mat='dark')
        b.prism([(-2.12, .84), (-2.0, 1.02), (-1.72, 1.09), (-1.14, 1.09), (-.88, 1.0), (-.72, .68), (-.66, .70), (-.82, 1.05), (-1.12, 1.15), (-1.74, 1.15), (-2.05, 1.06), (-2.18, .86)], 'x', sx * .92, sx * 1.09, lod=1, mat='dark')
        b.box((sx * .98, .03, .50), (.2, 1.5, .05), lod=1, mat='dark', bevel=.012)
        for y in (.6, -.5):
            b.bar((sx * .9, y, .62), (sx * 1.0, y, .5), .02, mat='dark')
    # tampon + vinç
    b.hull([(sx * x, y, z) for sx in (-1, 1) for x, y, z in ((.98, 2.02, .56), (.98, 2.02, .76), (.75, 2.28, .56), (.75, 2.28, .76), (.98, 1.95, .56), (.98, 1.95, .76))], bevel=.02, lod=2, mat='dark', fx={'f': [('bolts', .05, .15, .95, .85, .014, .25)]})
    b.cyl((-.2, 2.30, .68), (.2, 2.30, .68), .055, seg=(9, 6, 4), mat='steel', lod=0)
    b.box((.28, 2.29, .67), (.12, .1, .15), mat='dark', lod=0, bevel=.01)
    b.box((-.28, 2.29, .67), (.12, .1, .15), mat='dark', lod=0, bevel=.01)
    tow_hook(b, (.6, 2.26, .62), 1)
    b.box((0, -2.2, .62), (1.9, .14, .18), lod=1, mat='dark', bevel=.02)
    tow_hook(b, (.6, -2.24, .58), -1)
    # sera (üst kabin)
    lo = dict(f=(.98, 1.0), r=(1.02, -.95))
    G = [(.99, .98, 1.22), (1.01, -1.0, 1.22), (.78, .46, 1.80), (.80, -.92, 1.80)]
    b.hull([(sx * x, y, z) for sx in (-1, 1) for x, y, z in G], bevel=.022, fx={'u': [('lines', 0, 0, 1, 1, 2, 2, .01)]})
    # camlar
    ws = [(.99, .98, 1.22), (-.99, .98, 1.22), (-.78, .46, 1.80), (.78, .46, 1.80)]
    b.plate(ws, (.07, .2, .49, .88), .012, mat='glass', lod=2)
    b.plate(ws, (.51, .2, .93, .88), .012, mat='glass', lod=2)
    b.plate(ws, (.04, .12, .96, .2), .016, mat='dark', lod=0)
    for x in (.28, -.45):
        b.bar((x, .98, 1.32), (x + .3, .78, 1.55), .009, mat='dark')
    sd = [(1.01, -1.0, 1.22), (.99, .98, 1.22), (.78, .46, 1.80), (.80, -.92, 1.80)]
    b.plate(sd, (.10, .2, .46, .84), .012, mat='glass', lod=2, sym=True)
    b.plate(sd, (.52, .2, .84, .84), .012, mat='glass', lod=2, sym=True)
    for s0, s1 in ((.06, .5), (.49, .9)):
        for r in ((s0, .1, s1, .18), (s0, .86, s1, .93)):
            b.plate(sd, r, .02, mat='camo', lod=0, sym=True)
    # kapılar
    dq = [(1.05, -.9, .84), (1.05, .95, .84), (1.03, .95, 1.24), (1.03, -.9, 1.24)]
    for s0, s1 in ((.02, .49), (.51, .97)):
        b.plate(dq, (s0, -.3 if s0 > .1 else -.2, s1, .97), .03, sym='u' if s0 > .1 else True, lod=1, taper=.02, bevel=.008, fx={'u': [('panel', .06, .08, .94, .92, .008), ('rect', .1, .7, .3, .82, rgb('1c1d1a'), .5)]})
        for t in (.1, .8):
            b.plate(dq, (s1 - .012, t - .04, s1 + .02, t + .1), .045, mat='dark', lod=0, sym=True, key='hng')
    b.plate([(-.80, -1.0, 1.22), (.80, -1.0, 1.22), (.72, -.93, 1.80), (-.72, -.93, 1.80)], (.25, .25, .75, .85), .012, mat='glass', lod=1)
    # aynalar, şnorkel, anten
    b.tube([(1.0, .92, 1.28), (1.07, .98, 1.36), (1.08, .98, 1.5)], .012, seg=(5, 3, 3), sym=True, mat='dark', lod=0)
    b.box((1.075, .99, 1.50), (.15, .05, .24), sym=True, mat='dark', lod=1, bevel=.015, fx={'b': [('rect', .08, .08, .92, .92, rgb('8a99a5'), .05, .3)]})
    b.tube([(.9, 1.3, 1.16), (.98, 1.12, 1.28), (.93, .85, 1.55), (.86, .62, 1.80), (.86, .62, 1.94)], .045, seg=(8, 5, 3), mat='dark', lod=1)
    b.box((.86, .64, 1.98), (.12, .14, .12), mat='dark', lod=1, bevel=.02, fx={'f': [('grille', .1, .1, .9, .9, 5, 'h')]})
    antenna(b, (-.88, -1.95, 1.24), 1.0)
    # arka kasa: yan duvar, yük
    for sx in (-1, 1):
        b.box((sx * .98, -1.56, 1.32), (.05, 1.1, .2), lod=1, bevel=.012, fx={'r': [('lines', 0, 0, 1, 1, 4, 1)], 'l': [('lines', 0, 0, 1, 1, 4, 1)]})
    b.box((0, -2.12, 1.32), (1.95, .05, .2), lod=1, bevel=.012)
    b.box((-.45, -1.45, 1.37), (.8, .7, .34), bevel=.06, mat='canvas', lod=1, smooth=60, fx={'u': [('lines', 0, 0, 1, 1, 3, 1, .02)], 'b': [('lines', 0, 0, 1, 1, 3, 1, .02)]})
    b.box((.45, -1.35, 1.36), (.6, .45, .3), bevel=.02, mat='paint', lod=1, fx={'u': [('panel', .06, .06, .94, .94)], 'b': [('panel', .1, .5, .9, .9)]})
    b.tube([(-.8, -1.95, 1.33), (.1, -1.95, 1.33)], .1, seg=(8, 5, 3), mat='canvas', lod=1, caps=True)
    # yedek lastik arkada
    wheel = m.part('spare')
    m.parts.pop('spare')
    b.lathe((.38, -2.16, 1.14), (0, -1, 0), [(0, .2), (0, .36), (.06, .42), (.18, .42), (.24, .36), (.24, .24), (.17, .22), (.17, 0)], seg=(18, 10, 6), mat='rubber', lod=2, keep1=[1, 2, 3, 4, 5, 7], keep2=[1, 4, 7], smooth=50)
    jerry(b, (-.42, -2.26, 1.06), 0, lod=1)
    jerry(b, (-.80, -2.26, 1.06), 0)
    b.box((-.6, -2.27, .84), (.8, .2, .04), mat='dark', lod=0)
    for sx in (-1, 1):
        b.box((sx * .92, -2.18, .92), (.12, .03, .2), mat='dark', lod=0)
        b.box((sx * .92, -2.2, .97), (.08, .02, .06), mat='lampr', lod=0, key='tl')
        b.box((sx * .92, -2.2, .88), (.08, .02, .06), mat='lampo', lod=0, key='tl2')
    b.empty('exhaust', (-.75, -2.25, .5))
    b.tube([(-.6, -1.6, .5), (-.75, -1.9, .48), (-.75, -2.24, .48)], .035, seg=(7, 4, 3), mat='dark', lod=0)
    # takım rengi
    b.plate(dq, (.12, .12, .40, .62), .036, mat='team', lod=2, sym=True)
    b.plate([(-.68, 1.06, 1.317), (-.22, 1.06, 1.317), (-.22, 1.85, 1.19), (-.68, 1.85, 1.19)], (0.1, .1, .9, .8), .014, mat='team', lod=2)
    # tekerlekler
    w = m.part('wheel_FL', (-.93, 1.42, .46))
    wheel8(w, w.origin, .46, .30, -1, rim='paint')
    m.alias('wheel_RL', 'wheel_FL', (-.93, -1.42, .46))
    m.alias('wheel_FR', 'wheel_FL', (.93, 1.42, .46), mirror=True)
    m.alias('wheel_RR', 'wheel_FL', (.93, -1.42, .46), mirror=True)
    # taret
    O = np.array([0, -.28, 1.80])
    t = m.part('turret', O)
    t.defaults = dict(mat='camo')
    t.lathe(O - (0, 0, .01), (0, 0, 1), [(0, .52), (.07, .52), (.07, .40), (-.0, .40)], seg=(22, 12, 8), lod=1, mat='dark', smooth=30, keep1=[0, 1, 2])
    t.cyl(O - (0, 0, .01), O + (0, 0, .02), .41, seg=(14, 8, 6), mat='black', caps='1', lod=1)
    # zırh kalkanı
    for sx in (-1, 1):
        t.link([(sx * .11, .20, 1.86), (sx * .50, .02, 1.86), (sx * .54, .0, 2.24), (sx * .11, .22, 2.30)], [(sx * .11, .16, 1.86), (sx * .48, -.02, 1.86), (sx * .52, -.04, 2.24), (sx * .11, .18, 2.30)], lod=2, bevel=.008, fx={'*': [('bolts', .08, .08, .92, .92, .01, .14)]})
        t.link([(sx * .50, .02, 1.86), (sx * .56, -.62, 1.86), (sx * .60, -.62, 2.14), (sx * .54, .0, 2.24)], [(sx * .47, .0, 1.86), (sx * .53, -.62, 1.86), (sx * .57, -.62, 2.14), (sx * .51, -.02, 2.24)], lod=2, bevel=.008, fx={'*': [('bolts', .06, .08, .94, .92, .01, .14)]})
        t.box((sx * .3, .125, 2.13), (.2, .06, .1), rot=(0, 0, -25 * sx), mat='scope', lod=0)
    t.box((0, .02, 1.93), (.1, .16, .2), mat='dark', lod=1)
    g = m.part('barrel', (0, .06, 2.10), parent='turret')
    mg(g, (0, .06, 2.10), s=1.0, lod=1)
    g.empty('muzzle', (0, 1.17, 2.12))
    t.empty('cockpit', (0, -.5, 2.55))
    b.empty('seat', (-.4, .1, 1.05))
    for sx in (-1, 1):
        m.decal('52', (sx * 1.08, .5, 1.0), (sx, 0, 0), .17, MARK, parts=['body'], depth=.1)
    m.decal('34-052', (0, 2.29, .60), (0, 1, 0), .05, MARK, parts=['body'], depth=.05)
    m.decal('34-052', (.0, -2.15, .82), (0, -1, 0), .08, MARK, parts=['body'], depth=.08)
    m.paint = lambda c: land_grime(c, 1.15, .85, .42)
    m.build()


def crate():
    m = Model('crate', bevel_r=.008, ao_dist=.5, seed=5)
    m.mats['paint'] = base('5f6547', .72)
    m.mats['cloth'] = base('cfcab2', .9, 0, 0, .1, 3)
    b = m.part('body')
    # palet
    for x in (-.62, 0, .62):
        b.box((x, 0, .07), (.14, 1.6, .14), mat='wood', lod=1, bevel=.008, key='pal')
    for y in np.linspace(-.7, .7, 6):
        b.box((0, y, .155), (1.6, .2, .03), mat='wood', lod=1, key='pal2')
    # sandık
    b.box((0, 0, .86), (1.46, 1.46, 1.38), bevel=.02, lod=2, fx={k: [('panel', .1, .1, .9, .9, .012), ('lines', .1, .1, .9, .9, 1, 4, .012)] for k in 'lrfb'})
    for sx in (-1, 1):
        for sy in (-1, 1):
            b.box((sx * .72, sy * .72, .86), (.13, .13, 1.44), bevel=.012, lod=1, mat='paint', key='post', fx={k: [('bolts', .25, .04, .75, .96, .012, .22)] for k in 'lrfb'})
            for z in (.19, 1.53):
                b.box((sx * .72, sy * .72, z), (.17, .17, .12), mat='dark', lod=1, bevel=.01, key='cor')
    for z in (.24, 1.5):
        for s_ in (-1, 1):
            b.box((0, s_ * .735, z), (1.3, .06, .1), lod=1, mat='paint', bevel=.01, key='rl')
            b.box((s_ * .735, 0, z), (.06, 1.3, .1), lod=1, mat='paint', bevel=.01, key='rl2')
    b.box((0, 0, 1.575), (1.3, 1.3, .05), bevel=.015, lod=1, drop='d', fx={'u': [('lines', 0, 0, 1, 1, 3, 3, .01), ('bolts', .04, .04, .96, .96, .014, .2)]})
    # kayışlar
    for x in (-.36, .36):
        b.tube([(x, -.755, .15), (x, -.765, 1.56), (x, -.70, 1.615), (x, .70, 1.615), (x, .765, 1.56), (x, .755, .15)], .028, seg=(4, 4, 3), mat='canvas', lod=1, smooth=20)
        b.box((x, .79, 1.0), (.1, .04, .14), mat='steel', lod=0, bevel=.008)
        b.box((x, -.79, 1.0), (.1, .04, .14), mat='steel', lod=0, bevel=.008)
    for sx in (-1, 1):
        b.handle((sx * .76, -.15, .95), (sx * .76, .15, .95), (sx * .06, 0, 0), .014)
        b.box((sx * .74, 0, .72), (.04, .5, .24), mat='team', lod=2)
        b.box((0, sx * .74, .72), (.44, .04, .24), mat='team', lod=2)
    for sx in (-1, 1):
        for sy in (-1, 1):
            b.tube([(sx * .6, sy * .6, 1.58), (sx * .6, sy * .6, 1.70), (sx * .5, sy * .5, 1.70), (sx * .5, sy * .5, 1.58)], .016, seg=(5, 3, 3), mat='steel', lod=0)
    for sx in (-1, 1):
        m.decal('İKMAL', (sx * .74, 0, 1.18), (sx, 0, 0), .16, MARK, depth=.1)
        m.decal('İKMAL', (0, sx * .74, 1.18), (0, sx, 0), .16, MARK, depth=.1)
    # paraşüt
    c = m.part('chute', (0, 0, 1.7), lod=2)
    N, Rr = 16, 2.7
    P = []
    prof = [(0.02, 6.9), (.7, 6.82), (1.5, 6.5), (2.2, 5.95), (2.62, 5.25), (2.66, 4.75)]
    for r, z in prof:
        ring = []
        for k in range(N * 2):
            a = math.pi * k / N
            f = 1.0 if k % 2 == 0 else 1 + .055 * (r / 2.7)
            ring.append((math.cos(a) * r * f, math.sin(a) * r * f, z + (.0 if k % 2 == 0 else .05 * r / 2.7)))
        P.append(ring)
    js = [None, list(range(0, N * 2, 2)), list(range(0, N * 2, 4))]
    spl = [0, 4, 8, 12, 16, 20, 24, 28]
    nm = {j + 1: ('a' if j % 2 else 'b') for j in range(8)}
    c.grid(P, closed_j=True, jsel=js, isel=[None, [0, 2, 3, 5], [0, 2, 5]], jsplit=spl, names=nm, mat={'a': 'team', '*': 'cloth'}, lod=2, smooth=80, td=.42)
    Pi = [[(x * .985, y * .985, z - .02) for x, y, z in r] for r in P]
    c.grid(Pi, closed_j=True, jsel=js, isel=[None, [0, 2, 3, 5], [0, 2, 5]], jsplit=spl[::2], mat='cloth', lod=2, smooth=80, td=.22, flip=True)
    for k in range(N):
        a = 2 * math.pi * k / N
        q = np.array([math.cos(a), math.sin(a), 0])
        sg = np.array([.55 * np.sign(q[0] + .01), .55 * np.sign(q[1] + .01), 1.7])
        c.bar(np.array([0, 0, 2.9]) + q * .10, q * 2.66 + (0, 0, 4.75), .012, mat='canvas', lod=1 if k % 2 == 0 else 0)
    for sx in (-1, 1):
        for sy in (-1, 1):
            c.bar((sx * .55, sy * .55, 1.7), (sx * .05, sy * .05, 2.95), .018, mat='canvas', lod=1)
    m.paint = lambda c: land_grime(c, .5, .5, .3)
    m.build()


if __name__ == '__main__':
    args = [a for a in sys.argv[sys.argv.index('--') + 1:] if not a.startswith('--')]
    for a in args:
        globals()[a]()
