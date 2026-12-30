# Piyade: iskeletli gövde (LOD başına tek deri ağı).  blender -b --factory-startup -P ground_soldier.py -- rifleman [--fast]
import sys, os, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from ground_lib import *

J = dict(hips=(0, 0, .96), spine=(0, -.005, 1.07), chest=(0, -.01, 1.25), head=(0, 0, 1.52),
         armUR=(.185, -.012, 1.415), armLR=(.340, -.022, 1.195), handR=(.478, .028, .985),
         legUR=(.095, 0, .925), legLR=(.108, .008, .505), footR=(.115, -.018, .095))
for k in list(J):
    if k.endswith('R') and k != 'hipsR':
        J[k[:-1] + 'L'] = (-J[k][0], J[k][1], J[k][2])
J = {k: np.array(v, float) for k, v in J.items()}
PAR = dict(spine='hips', chest='spine', head='chest', armUL='chest', armLL='armUL', handL='armLL', armUR='chest', armLR='armUR', handR='armLR',
           legUL='hips', legLL='legUL', footL='legLL', legUR='hips', legLR='legUR', footR='legLR')
ORDER = ['hips', 'spine', 'chest', 'head', 'armUL', 'armLL', 'handL', 'armUR', 'armLR', 'handR', 'legUL', 'legLL', 'footL', 'legUR', 'legLR', 'footR']


def chain(*seq):
    """[(kemik, eklem noktası, yön, yarı genişlik)...] ; ilk elemanın yalnız adı kullanılır"""
    def fn(V):
        W = {seq[0][0]: np.ones(len(V))}
        for bone, j, d, w in seq[1:]:
            t = np.clip(((V - j) @ nrm(d)) / (2 * w) + .5, 0, 1)
            t = t * t * (3 - 2 * t)
            for k in W:
                W[k] = W[k] * (1 - t)
            W[bone] = t
        return W
    return fn


UPZ = np.array([0, 0, 1.0])
TORSO = chain(('hips',), ('spine', J['spine'], UPZ, .05), ('chest', J['chest'] - (0, 0, .02), UPZ, .07))
VEST = chain(('spine',), ('chest', (0, 0, 1.17), UPZ, .06))
NECK = chain(('chest',), ('head', J['head'] - (0, 0, .01), UPZ, .035))
da1, da2 = nrm(J['armLR'] - J['armUR']), nrm(J['handR'] - J['armLR'])
ARM = chain(('armUR',), ('armLR', J['armLR'], nrm(da1 + da2), .035), ('handR', J['handR'] - da2 * .005, da2, .018))
dl1, dl2 = nrm(J['legLR'] - J['legUR']), nrm(J['footR'] - J['legLR'])
LEG = chain(('legUR',), ('legLR', J['legLR'], nrm(dl1 + dl2), .05), ('footR', J['footR'] + (0, 0, .015), -UPZ, .025))


def ring(c, rx, ry, n, X=(1, 0, 0), Y=(0, 1, 0), p=2.0, ph=0.0, off=None):
    c, X, Y = np.asarray(c, float), np.asarray(X, float), np.asarray(Y, float)
    out = []
    for k in range(n):
        a = 2 * math.pi * k / n + ph
        ca, sa = math.cos(a), math.sin(a)
        x, y = np.sign(ca) * abs(ca) ** (2 / p), np.sign(sa) * abs(sa) ** (2 / p)
        o = off(a) if off else 1.0
        out.append(c + X * x * rx * o + Y * y * ry * o)
    return out


def js(n, *m):
    """alt LOD'larda çevre seyreltme"""
    return [None] + [sorted({int(round(k * n / q)) % n for k in range(q)}) for q in m]


def limb(b, pts, rad, d_of, n, isel, **k):
    P = []
    for i, (c, (r1, r2)) in enumerate(zip(pts, rad)):
        d = nrm(d_of[i])
        X = nrm(np.cross(d, (0, 1, 0)))
        X = -X if X[0] < 0 else X
        Y = nrm(np.cross(X, d))
        Y = -Y if Y[1] < 0 else Y
        P.append(ring(c, r1, r2, n, X, Y))
    return b.grid(P, closed_j=True, isel=isel, smooth=80, **k)


def rifleman():
    m = Model('rifleman', bevel_r=.0045, ao_dist=.13, seed=11, ao_k=.85)
    m.wear = .3
    CAM = ['8a8262', '5d5a3c', '3f3524', 'a59a7c']
    m.mats['cloth'] = camo(CAM, 6.5, .92, seed=41, sharp=.012, stretch=(1, 1, .8), thr=(.51, .57), wear=0)
    m.mats['cover'] = camo(CAM, 7.5, .92, seed=52, sharp=.012, stretch=(1, 1, 1), thr=(.51, .57), wear=0)
    m.mats['vest'] = base('5f5a42', .9, 0, .15, .10, 40, .0004)
    m.mats['pouch'] = base('69634a', .9, 0, .15, .10, 40, .0004)
    m.mats['pack'] = base('55523b', .9, 0, .15, .10, 40, .0004)
    m.mats['web'] = base('474431', .9, 0, 0, .10, 60)
    m.mats['boot'] = base('4d3d2b', .78, 0, .5, .14, 40)
    m.mats['sole'] = base('1e1b18', .92, 0, 0, .1, 40)
    m.mats['glove'] = base('34332c', .85, 0, 0, .12, 60)
    m.mats['skin'] = base('b07d5f', .55, 0, 0, .06, 30, 0, .4)
    m.mats['gaiter'] = base('5b553e', .95, 0, 0, .12, 30, .0004)
    m.mats['pad'] = base('2d2c28', .7, 0, .5, .10, 40)
    m.mats['lens'] = base('0c1215', .06, 0, 0, .02, 10, 0, 0)
    m.mats['gun'] = base('2a2c2f', .5, .4, .5, .10, 60)
    b = m.part('body')
    b.defaults = dict(mat='cloth', lod=2)

    # ---- bacaklar
    U, L, F_ = J['legUR'], J['legLR'], J['footR']
    zs = [(.985, .045, .05), (.965, .078, .088), (.915, .100, .112), (.84, .102, .112), (.74, .094, .102), (.64, .083, .090), (.555, .077, .083), (.505, .075, .080), (.455, .072, .079),
          (.36, .076, .086), (.27, .073, .080), (.215, .069, .074), (.185, .058, .062)]
    pts, rad, dr = [], [], []
    for z, r1, r2 in zs:
        if z > L[2]:
            t = (U[2] - z) / (U[2] - L[2])
            c = U + (L - U) * t
        else:
            t = (L[2] - z) / (L[2] - F_[2])
            c = L + (F_ - L) * t + (0, -.012 * math.sin(math.pi * t), 0)
        pts.append(c)
        rad.append((r1, r2))
        dr.append(dl1 * .5 + dl2 * .5)
    limb(b, pts, rad, dr, 11, [None, [0, 2, 4, 6, 7, 8, 10, 11], [0, 2, 7, 9, 11]], jsel=js(11, 8, 5), sym=True, bone=LEG)
    # diz yastığı
    kc = J['legLR'] + (0, .0, -.012)
    P = []
    for z, w, y in ((.085, .045, .070), (.055, .062, .092), (0, .066, .100), (-.05, .060, .093), (-.085, .042, .072)):
        P.append([kc + (w * math.sin(a), y * math.cos(a * .8) - .0, z) for a in np.linspace(-1.15, 1.15, 6)])
    b.grid(P, mat='pad', sym=True, lod=1, bone=chain(('legUR',), ('legLR', J['legLR'] + (0, 0, .04), -UPZ, .05)), smooth=55, face=(0, 1, 0), jsel=[None, [0, 2, 3, 5], None], isel=[None, [0, 2, 4], None],
           fx={'*': [('panel', .12, .12, .88, .88, .004), ('lines', .2, .2, .8, .8, 1, 4, .003)]})
    for dz in (.045, -.055):
        b.grid([ring(kc + (0, -.002, dz + s), .079, .086, 10) for s in (-.012, .012)], closed_j=True, mat='web', sym=True, lod=0, bone=chain(('legUR',), ('legLR', J['legLR'], -UPZ, .05)), smooth=80)
    # bot
    f = F_
    limb(b, [f + (0, 0, z - f[2]) + (0, y, 0) for z, y in ((.24, -.012), (.20, -.012), (.14, -.008), (.095, -.004), (.05, .0))], [(.056, .062), (.055, .062), (.049, .060), (.047, .070), (.044, .075)], [(0, 0, -1)] * 5, 10,
         [None, [0, 2, 4], [0, 4]], jsel=js(10, 6, 4), mat='boot', sym=True, bone=LEG)
    P = []
    for y, w, zt, zb in ((-.098, .022, .075, .026), (-.082, .036, .095, .022), (-.02, .041, .116, .020), (.045, .044, .104, .020), (.085, .049, .082, .020), (.135, .046, .066, .022), (.168, .032, .052, .026), (.182, .012, .040, .030)):
        c = np.array([f[0] + .004 * (y > .05), f[1] + y, 0])
        P.append([c + (w * x, 0, zb + (zt - zb) * z) for x, z in ((-.85, 0), (-1, .45), (-.72, .86), (0, 1), (.72, .86), (1, .45), (.85, 0))])
    b.grid(P, closed_j=True, cap0=True, cap1=True, mat='boot', sym=True, bone='footR', smooth=70, isel=[None, [0, 2, 4, 6, 7], [0, 3, 7]], jsel=[None, [0, 1, 3, 5, 6], [0, 3, 6]],
           fx={'*': [('lines', .30, .34, .60, .66, 8, 1, .003)]})
    so = [(-.036, -.104), (.034, -.104), (.042, -.05), (.040, .02), (.053, .09), (.046, .15), (.018, .190), (-.012, .190), (-.040, .155), (-.048, .09), (-.040, .02), (-.042, -.05)]
    b.prism([(f[0] + x, f[1] + y) for x, y in so], 'z', 0.0, .030, mat='sole', sym=True, bone='footR', lod=1, smooth=50, td=.6)

    # ---- kalça + gövde
    T = [(.845, .06, .07, 0), (.875, .135, .105, -.005), (.93, .168, .125, -.008), (.99, .165, .122, -.006), (1.04, .152, .112, -.003), (1.10, .150, .110, 0), (1.18, .162, .118, 0), (1.27, .176, .124, -.004), (1.35, .182, .120, -.010), (1.41, .176, .100, -.014), (1.455, .142, .086, -.014), (1.488, .092, .074, -.010)]
    b.grid([ring((0, y, z), rx, ry, 14, p=2.4) for z, rx, ry, y in T], closed_j=True, cap0=True, bone=TORSO, smooth=80, isel=[None, [0, 1, 3, 5, 7, 9, 10, 11], [0, 2, 4, 7, 9, 11]], jsel=js(14, 8, 6))
    # boyunluk
    b.grid([ring((0, y, z), r, r * 1.06, 12) for z, r, y in ((1.455, .088, -.010), (1.48, .079, -.006), (1.50, .073, -.002), (1.525, .070, .002), (1.56, .066, .006))], closed_j=True, mat='gaiter', bone=NECK, smooth=80, isel=[None, [0, 2, 4], [0, 4]], jsel=js(12, 8, 5))
    # ---- baş: yüz ön +Y
    H = [(1.535, .050, .052, .020), (1.552, .062, .076, .022), (1.585, .070, .090, .016), (1.625, .074, .097, .008), (1.665, .077, .099, .004), (1.70, .077, .097, .0), (1.735, .070, .088, -.004)]

    def headring(z, rx, ry, y, hi):
        P = ring((0, y, z), rx, ry, 16, p=2.15)
        for k in (3, 4, 5):  # ön yüz: burun, çene
            a = 1 if k == 4 else .25
            if 1.575 < z < 1.60:
                P[k] = P[k] + (0, .010 * a, 0)
            elif 1.60 <= z < 1.64:
                P[k] = P[k] + (0, .022 * a if k == 4 else 0, 0)
            elif 1.64 <= z < 1.68:
                P[k] = P[k] + (0, .004 * a if k == 4 else -.006, 0)
        return P
    HP = [headring(z, rx, ry, y, 0) for z, rx, ry, y in H]
    b.grid(HP[:4], closed_j=True, cap0=True, mat='gaiter', bone='head', smooth=75, isel=[None, [0, 2, 3], [0, 3]], jsel=js(16, 8, 4))
    b.grid(HP[3:], closed_j=True, mat='skin', bone='head', smooth=75, isel=[None, [0, 1, 3], [0, 3]], jsel=js(16, 8, 4), td=1.4)
    # gözlük
    P = []
    for z, r in ((1.632, .101), (1.640, .107), (1.672, .108), (1.682, .103)):
        P.append([(math.sin(a) * r * .80, .004 + math.cos(a) * r * 1.03 - .003, z + (.008 * (1 - min(1, abs(a) / .16)) if z < 1.65 else 0)) for a in np.linspace(-1.12, 1.12, 9)])
    b.grid(P, mat='lens', bone='head', smooth=60, face=(0, 1, 0), lod=1, isel=[None, [0, 3], None], jsel=[None, [0, 2, 4, 6, 8], None])
    b.grid([ring((0, .002, z), .0835, .1045, 14, p=2.1) for z in (1.648, 1.668)], closed_j=True, mat='web', bone='head', lod=0, smooth=80)
    # miğfer
    hc = np.array([0, -.008, 1.665])
    nr, nj = 6, 16
    P = []

    def rim(a):  # a=pi/2 ön
        s = math.sin(a)
        return .030 * max(0, s) ** 1.5 - .050 * max(0, -s) ** .8 - .012 * abs(math.cos(a)) ** 4
    for i in range(nr):
        t = i / (nr - 1)
        row = []
        for k in range(nj):
            a = 2 * math.pi * k / nj
            z0 = rim(a)
            el = t * math.pi / 2
            r = math.cos(el) ** .80 if t < 1 else 0
            z = z0 + (.136 - z0) * math.sin(el) ** .95
            fl = 1 + .02 * (i == 0)
            row.append(hc + (math.cos(a) * .116 * r * fl, math.sin(a) * .137 * r * fl, z))
        P.append(row)
    b.grid(P, closed_j=True, mat='cover', bone='head', smooth=75, isel=[None, [0, 2, 3, 5], [0, 2, 5]], jsel=js(16, 10, 6), td=1.2)
    Pi = [[hc + (q - hc) * (.93, .93, 1) + (0, 0, .002) for q in P[0]], [hc + (q - hc) * (.80, .80, 1) + (0, 0, .03) for q in P[0]]]
    b.grid([P[0], Pi[0], Pi[1]], closed_j=True, mat='web', bone='head', lod=1, face=(0, 0, -1), smooth=50, isel=[None, [0, 2], None], jsel=js(16, 10, 6), td=.6)
    # miğfer aksesuar: gece görüş yuvası, yan ray, kulaklık, bant
    b.box((0, .131, 1.738), (.046, .016, .036), rot=(-20, 0, 0), bevel=.004, mat='gun', bone='head', lod=1)
    b.box((0, .141, 1.745), (.022, .014, .018), rot=(-20, 0, 0), mat='gun', bone='head', lod=0)
    b.box((.113, -.006, 1.700), (.012, .09, .018), rot=(0, -8, 0), mat='gun', sym=True, bone='head', lod=0)
    b.lathe((.074, -.006, 1.622), (1, .0, .06), [(0, .036), (.018, .038), (.030, .032), (.034, 0)], seg=(10, 6, 4), sym=True, mat='pad', bone='head', lod=1, smooth=60, bevel_=None) if False else b.lathe((.074, -.006, 1.622), (1, .0, .06), [(0, .036), (.018, .038), (.030, .032), (.034, 0)], seg=(10, 6, 4), sym=True, mat='pad', bone='head', lod=1, smooth=60)
    b.tube([(-.098, .03, 1.612), (-.088, .075, 1.578), (-.045, .112, 1.572)], .0045, seg=(5, 3, 3), mat='gun', bone='head', lod=0)
    b.tube([(.092, .035, 1.655), (.078, .055, 1.58), (.045, .072, 1.538), (0, .082, 1.528)], .006, seg=(4, 3, 3), sym=True, mat='web', bone='head', lod=0)
    b.box((0, -.1385, 1.710), (.062, .012, .034), rot=(-24, 0, 0), mat='team', bone='head', lod=1)

    # ---- plaka taşıyıcı
    def shell(rows, d, mat, lod=1, bone=VEST, **k):
        """rows: (z, yarı genişlik, y) ; ön/arka eğrisel levha, d dışa kalınlık"""
        s = 1 if d > 0 else -1
        A = [[(x * w, y - s * .045 * abs(x) ** 2.2, z) for x in (-1, -.72, -.3, .3, .72, 1)] for z, w, y in rows]
        B = [[(x * w * .97, y - s * .045 * abs(x) ** 2.2 + d, z) for x in (-1, -.72, -.3, .3, .72, 1)] for z, w, y in rows]
        A_, B_ = np.array(A), np.array(B)
        b.grid(B_, mat=mat, lod=lod, bone=bone, face=(0, s, 0), smooth=50, isel=[None, [0, 2, len(rows) - 1], [0, len(rows) - 1]], jsel=[None, [0, 2, 3, 5], [0, 2, 3, 5]], **k)
        edge = [np.concatenate([Q[:, 0], Q[-1, 1:], Q[::-1, -1][1:], Q[0, ::-1][1:-1]]) for Q in (A_, B_)]
        b.grid(edge, closed_j=True, mat=mat, lod=min(lod, 1), bone=bone, smooth=40, jsel=[None, None, None], td=.7)
    fr = [(1.075, .125, .118), (1.16, .148, .124), (1.27, .150, .127), (1.36, .135, .118), (1.405, .098, .104)]
    bk = [(1.075, .125, -.118), (1.16, .150, -.125), (1.27, .152, -.132), (1.37, .135, -.128), (1.42, .098, -.112)]
    mol = [('lines', .02, .05, .98, .62, 1, 7, .003)]
    shell(fr, .030, 'vest', 2, fx={'*': mol})
    shell(bk, -.030, 'vest', 2)
    # yan kuşak
    b.grid([ring((0, -.002, z), .184, .138, 14, p=2.5) for z in (1.085, 1.205)], closed_j=True, mat='vest', bone=VEST, lod=1, smooth=80, jsel=js(14, 8, 6), fx={'*': [('lines', 0, 0, 1, 1, 1, 4, .003)]})
    # omuz askıları
    SH = chain(('chest',), ('armUR', (.17, 0, 1.40), (1, 0, .3), .08)) if False else 'chest'
    P = []
    for y, z in ((.130, 1.380), (.108, 1.432), (.050, 1.472), (-.035, 1.478), (-.098, 1.450), (-.148, 1.395)):
        P.append([(x, y, z - max(0, x - .085) * (.55 if abs(y) < .1 else .1) - (.012 if x in (.056, .124) else 0)) for x in (.056, .064, .116, .124)])
    b.grid(P, mat='vest', sym=True, bone=SH, lod=1, face=(0, 0, 1), smooth=60, isel=[None, [0, 2, 3, 5], None], jsel=[None, [0, 3], None])
    # şarjör cepleri
    for x in (-.088, 0, .088):
        y = .158 - 1.6 * x * x
        b.box((x, y + .016, 1.135), (.076, .040, .125), rot=(0, 0, -x * 110), top=(.95, .9), bevel=.007, mat='pouch', bone=VEST, lod=1, drop='b', key='mag' if x else 'mag', smooth=50,
              fx={'f': [('panel', .06, .05, .94, .96, .003), ('rect', .4, .0, .6, 1, rgb('474431')), ('lines', 0, .0, 1, 1, 1, 4, .002)]})
        b.box((x, y + .014, 1.212), (.058, .024, .040), rot=(0, 0, -x * 110), mat='gun', bone=VEST, lod=0, drop='d', key='magt')
    # üst: idari cep, telsiz, bant
    b.box((-.028, .158, 1.300), (.110, .024, .070), bevel=.006, mat='pouch', bone='chest', lod=1, drop='b', smooth=50, fx={'f': [('panel', .06, .08, .94, .92, .003), ('lines', 0, 0, 1, 1, 1, 3, .002)]})
    b.box((.050, .160, 1.315), (.030, .018, .060), mat='gun', bone='chest', lod=0, drop='b')
    b.box((.0, .1535, 1.362), (.085, .008, .026), rot=(-14, 0, 0), mat='team', bone='chest', lod=2, drop='b')
    b.box((-.150, .085, 1.265), (.045, .052, .125), rot=(0, 0, 38), bevel=.006, mat='pouch', bone='chest', lod=1, smooth=50)
    b.box((-.150, .085, 1.340), (.034, .036, .040), rot=(0, 0, 38), mat='gun', bone='chest', lod=0)
    b.tube([(-.158, .082, 1.355), (-.172, .070, 1.46), (-.176, .060, 1.58)], [.0045, .0035, .002], seg=(4, 3, 3), mat='pad', bone='chest', lod=0)
    # bel kemeri + cepler
    b.grid([ring((0, -.006, z), .176, .131, 14, p=2.4) for z in (.985, 1.030)], closed_j=True, mat='web', bone='hips', lod=1, smooth=80, jsel=js(14, 8, 6))
    b.box((0, .128, 1.008), (.05, .012, .036), mat='gun', bone='hips', lod=0, drop='b')
    for a, w, h, d, mt in ((152, .085, .115, .055, 'pouch'), (28, .075, .10, .05, 'pouch'), (205, .10, .13, .065, 'pack'), (335, .10, .13, .065, 'pack')):
        r = math.radians(a)
        c = np.array([math.cos(r) * .195, math.sin(r) * .150 - .006, .975])
        b.box(c, (w, d, h), rot=(0, 0, a - 90), bevel=.010, mat=mt, bone='hips', lod=1, smooth=50, fx={'f': [('panel', .05, .05, .95, .95, .003), ('panel', .0, .62, 1, 1.05, .003)]})
    # uyluk kılıfı + tabanca (sağ)
    T_ = chain(('legUR',), ('legUR', J['legUR'], UPZ, .01))
    b.box((.205, -.004, .775), (.030, .085, .150), rot=(0, -3, 0), top=(1, 1.1), bevel=.007, mat='pad', bone='legUR', lod=1, smooth=50)
    b.box((.208, -.020, .872), (.024, .034, .070), rot=(18, 0, 0), bevel=.004, mat='gun', bone='legUR', lod=1)
    for z in (.80, .73):
        t = (U[2] - z) / (U[2] - L[2])
        c = U + (L - U) * t
        b.grid([ring(c + (0, 0, s), .1035 if z > .75 else .0965, .1125 if z > .75 else .105, 10) for s in (-.012, .012)], closed_j=True, mat='web', bone='legUR', lod=0, smooth=80)
    # ---- sırt çantası
    b.box((0, -.225, 1.275), (.270, .125, .330), top=(.88, .80, 0, .008), bevel=.022, mat='pack', bone=VEST, lod=2, drop='f', smooth=55, fx={'b': [('panel', .08, .05, .92, .95, .003), ('rect', .24, 0, .28, 1, rgb('474431')), ('rect', .72, 0, .76, 1, rgb('474431')), ('lines', 0, 0, 1, 1, 1, 5, .003)]})
    b.box((0, -.300, 1.205), (.200, .050, .160), top=(.92, .75), bevel=.014, mat='pack', bone=VEST, lod=1, drop='f', smooth=55, fx={'b': [('panel', .06, .06, .94, .80, .003), ('lines', .06, .06, .94, .8, 1, 3, .003)]})
    b.box((.155, -.215, 1.215), (.050, .085, .170), bevel=.012, mat='pack', sym=True, bone=VEST, lod=1, smooth=55, fx={'r': [('panel', .06, .06, .94, .8, .003)]})
    b.cyl((-.145, -.225, 1.465), (.145, -.225, 1.465), .052, seg=(10, 6, 4), bev=.008, mat='cloth', bone=VEST, lod=1, smooth=60)
    for x in (-.085, .085):
        b.cyl((x - .012, -.225, 1.465), (x + .012, -.225, 1.465), .055, seg=(10, 6, 4), mat='web', bone=VEST, lod=0, caps='')
    b.box((0, -.2720, 1.385), (.10, .012, .052), rot=(-5, 0, 0), mat='team', bone=VEST, lod=2, drop='f')

    # ---- kollar
    A, E, Hn = J['armUR'], J['armLR'], J['handR']
    pr, rd, ds = [], [], []
    for t, r1, r2 in ((-.20, .028, .030), (-.15, .052, .058), (-.02, .067, .073), (.18, .067, .072), (.45, .060, .064), (.72, .055, .058), (.88, .053, .056)):
        pr.append(A + (E - A) * t)
        rd.append((r1, r2))
        ds.append(da1)
    pr.append(E)
    rd.append((.052, .055))
    ds.append(da1 + da2)
    for t, r1, r2 in ((.14, .052, .054), (.35, .050, .052), (.65, .044, .046), (.88, .038, .040)):
        pr.append(E + (Hn - E) * t)
        rd.append((r1, r2))
        ds.append(da2)
    limb(b, pr, rd, ds, 10, [None, [0, 2, 4, 7, 9, 11], [0, 2, 7, 11]], jsel=js(10, 7, 4), sym=True, bone=ARM)
    # kol bandı (takım)
    q = [A + (E - A) * t for t in (.30, .52)]
    limb(b, q, [(.069, .073), (.064, .068)], [da1, da1], 10, None, jsel=js(10, 7, 4), sym=True, mat='team', bone='armUR', lod=2)
    # dirseklik
    ec = E + (0, -.004, 0)
    ey = nrm(np.array([.25, -1, .1]))
    ex = nrm(np.cross(ey, da1 + da2))
    ez = np.cross(ex, ey)
    P = [[ec + ez * z + ex * w * math.sin(a) + ey * y * math.cos(a * .85) for a in np.linspace(-1.1, 1.1, 5)] for z, w, y in ((.055, .034, .050), (.02, .046, .066), (-.02, .046, .066), (-.055, .034, .050))]
    b.grid(P, mat='pad', sym=True, bone='armLR', lod=0, smooth=55, face=ey)
    # ---- eller (eldiven); h: el yönü, t: başparmak yönü (öne), p: avuç içi yönü
    h = da2
    t = nrm(np.array([-.05, 1, .15]) - h * np.dot((-.05, 1, .15), h))
    p = nrm(np.cross(t, h))
    if p[0] > 0:
        p = -p
    m.hand = (h, t, p)
    W = lambda a, c, d: Hn + h * a + t * c + p * d
    limb(b, [Hn - h * .035, Hn - h * .005, Hn + h * .012], [(.043, .045), (.041, .043), (.034, .038)], [h] * 3, 9, [None, [0, 2], [0, 2]], jsel=js(9, 6, 4), sym=True, mat='glove', bone=ARM, lod=1)
    P = []
    for a, wt, th, pc in ((.000, .028, .017, 0), (.030, .038, .018, .001), (.062, .043, .017, .002), (.088, .040, .013, .004)):
        P.append([W(a, c * wt, d * th + pc) for c, d in ((-1, -.3), (-.6, -1), (.6, -1), (1, -.3), (.9, .8), (-.9, .8))])
    b.grid(P, closed_j=True, cap0=False, cap1=True, mat='glove', sym=True, bone='handR', smooth=70, isel=[None, [0, 2, 3], [0, 3]])
    b.box(W(.074, 0, -.017), (.03, .03, .012), mat='pad', sym=True, bone='handR', lod=0) if False else None
    # parmaklar: yarı kapalı kavrama
    for k, (c0, l, rr) in enumerate(((.031, .92, .0095), (.0105, 1.0, .0100), (-.010, .95, .0095), (-.030, .80, .0085))):
        a, d = .086, .003
        pts = [W(a - .006, c0, d)]
        an = 0
        for sg, da in ((.040, 38), (.028, 62), (.024, 55)):
            an += da
            a += sg * l * math.cos(math.radians(an))
            d += sg * l * math.sin(math.radians(an))
            pts.append(W(a, c0 * (1 - .05 * k), d))
        b.tube(pts, [rr * 1.05, rr * 1.05, rr, rr * .8], seg=(5, 4, 3), mat='glove', sym=True, bone='handR', lod=1, caps=True, isel=[None, [0, 1, 3], None])
    b.tube([W(.018, .026, .004), W(.045, .050, .016), W(.070, .052, .032), W(.086, .040, .044)], [.0125, .0125, .011, .008], seg=(5, 4, 3), mat='glove', sym=True, bone='handR', lod=1, caps=True, isel=[None, [0, 1, 3], None])
    # L2 yumruk gövdesi (L0/L1'de parmakların içinde)
    b.link([W(.084, c * .032, d) for c, d in ((-1, -.006), (1, -.006), (1, .010), (-1, .010))], [W(.108, c * .030, d) for c, d in ((-1, .020), (1, .020), (1, .034), (-1, .034))], mat='glove', sym=True, bone='handR', lod=2, td=.6)

    def paint(c):
        P = c.P
        ids = {n: i for i, n in enumerate(c.m.matnames)}
        # kumaş: dokuma + kırışık
        k = np.nonzero(np.isin(c.mid, [ids[n] for n in ('cloth', 'cover', 'gaiter') if n in ids]))[0]
        Q = P[k]
        cl = np.isin(c.mid[k], [ids[n] for n in ('cloth', 'gaiter') if n in ids])
        amp = np.full(len(k), .45)
        for j, w in (('legLR', .11), ('armLR', .09), ('hips', .08), ('footR', .13), ('handR', .07), ('armUR', .08), ('legUR', .09)):
            jp = J[j].copy()
            d = np.sqrt((np.abs(Q[:, 0]) - jp[0]) ** 2 + (Q[:, 1] - jp[1]) ** 2 + (Q[:, 2] - jp[2]) ** 2)
            amp = np.maximum(amp, 1.25 * np.exp(-(d / w) ** 2))
        wv = np.stack([Q[:, 0] * 9, Q[:, 1] * 9, Q[:, 2] * 26 + np.abs(Q[:, 0]) * 14 + Q[:, 1] * 10], 1)
        r = 1 - np.abs(fbm(wv, 3, 77) * 2 - 1) * 2.2
        r2 = 1 - np.abs(fbm(wv * (1.3, 1.3, .9) + 9, 2, 79) * 2 - 1) * 2.0
        fold = (np.clip(r, 0, 1) ** 1.5 * .6 + np.clip(r2, 0, 1) * .4) * amp * cl
        c.H[k] += fold * .0062
        c.C[k] *= (.86 + .24 * np.clip(fold, 0, 1))[:, None]
        weave = noise3(Q * 900, 5) - .5
        c.C[k] *= (1 + weave * .10)[:, None]
        # dikiş: pantolon yan dikişi, kargo cebi
        # toz/çamur diz altı ve dizde
        q = fbm(P * 14, 4, 71)
        mm = smooth(.42, .05, P[:, 2]) * smooth(.35, .65, q) * .75 * c.dirt
        c.C = mix(c.C, rgb('8a7656')[None], mm)
        d = smooth(.55, .85, q) * .25 * c.dirt
        c.C = mix(c.C, rgb('8f8365')[None], d)
        c.Rg = mix(c.Rg, .95, mm)
        # yüz: ten tonu, kaş/göz çukuru gölgesi
        if 'skin' in ids:
            k = np.nonzero(c.mid == ids['skin'])[0]
            Q = P[k]
            c.C[k] = mix(c.C[k], rgb('8c4f3d')[None], smooth(.045, .0, np.hypot(Q[:, 0], (Q[:, 2] - 1.632) * 2)) * .25)
    m.paint = paint

    def rig(m):
        ar = bpy.data.armatures.new('rig')
        ob = bpy.data.objects.new('rig', ar)
        sc = bpy.context.scene.collection
        sc.objects.link(ob)
        bpy.context.view_layer.objects.active = ob
        bpy.ops.object.mode_set(mode='EDIT')
        for n in ORDER:
            e = ar.edit_bones.new(n)
            e.head = J[n]
            e.tail = J[n] + (0, 0, .08)
            e.roll = 0
            if n in PAR:
                e.parent = ar.edit_bones[PAR[n]]
        bpy.ops.object.mode_set(mode='OBJECT')
        for l in range(3):
            o = m.objs[(l, 'body')]
            for n in ORDER:
                o.vertex_groups.new(name=n)
            for off, cnt, bone, v, mi in m._weights[(l, 'body')]:
                v = v.copy()
                if mi:
                    v[:, 0] *= -1
                W = {bone: np.ones(cnt)} if isinstance(bone, str) else bone(v)
                for bn, w in W.items():
                    if mi and bn[-1] == 'R':
                        bn = bn[:-1] + 'L'
                    g = o.vertex_groups[bn]
                    for i in np.nonzero(w > .004)[0]:
                        g.add([int(off + i)], float(w[i]), 'ADD')
            o.parent = ob
            md = o.modifiers.new('rig', 'ARMATURE')
            md.object = ob
        # silah bağlama noktaları: -Z(glTF) namlu yönü = el yönü, Y = başparmak yönü
        bpy.context.view_layer.update()
        h, t, p = m.hand
        for sfx, sx in (('R', 1), ('L', -1)):
            e = bpy.data.objects.new('grip' + sfx, None)
            sc.objects.link(e)
            e.parent = ob
            e.parent_type = 'BONE'
            e.parent_bone = 'hand' + sfx
            hh, tt = h * (sx, 1, 1), t * (sx, 1, 1)
            xx = np.cross(hh, tt)
            M = Matrix([[*r] for r in np.stack([xx, hh, tt], 1)]).to_4x4()
            pos = (J['handR'] + h * .088 + p * .034) * (sx, 1, 1)
            M.translation = Vector(pos)
            bpy.context.view_layer.update()
            e.matrix_world = M
    m.rig = rig
    m.build()


if __name__ == '__main__':
    args = [a for a in sys.argv[sys.argv.index('--') + 1:] if not a.startswith('--')]
    for a in args:
        globals()[a]()
