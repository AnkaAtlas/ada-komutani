# Hava savunma ve helikopter pisti: b_flak, b_sam, b_radar, b_helipad
from air_lib import *
from air_planes import pilot

octo = lambda r, n=8, ph=22.5: [(r * math.cos(math.radians(ph + 360 * i / n)), r * math.sin(math.radians(ph + 360 * i / n))) for i in range(n)]
sq = lambda w, d=None, c=0: [(-w / 2 + c, -(d or w) / 2), (w / 2 - c, -(d or w) / 2), (w / 2, -(d or w) / 2 + c), (w / 2, (d or w) / 2 - c), (w / 2 - c, (d or w) / 2), (-w / 2 + c, (d or w) / 2), (-w / 2, (d or w) / 2 - c), (-w / 2, -(d or w) / 2 + c)]


def bagwall(b, key, R, a0, a1, z0, layers=5, lh=.21, th=.42, segs=(34, 18, 12), scale=1.0):
    """Kum torbasi halka duvari: profil katman katman siskin, ust kenar dalgali."""
    q = b.lod; n = segs[q]; th0, th1 = math.radians(a0), math.radians(a1); A = np.linspace(th0, th1, n + 1); H = layers * lh
    side = ([(k + f, d) for k in range(layers) for f, d in ((.06, 0), (.5, .07))] if q == 0 else [(0, .04), (layers * .5, .04), (layers - .3, .04)] if q == 1 else [(0, .04), (layers - .3, .04)])
    P = []; UV = []; AB = []
    for sd in (1, -1):
        rows = [(z0 + k * lh, sd * (th / 2 + d - .02 * k), k) for k, d in side]; rows.append((z0 + H, sd * th * .26, layers - .02))
        if sd < 0: rows = rows[::-1]
        P += rows
    P = np.array(P); v = np.concatenate([[0], np.cumsum(np.hypot(np.diff(P[:, 0]), np.diff(P[:, 1])))])
    bul = lambda a, k: (.5 - .5 * np.cos(2 * np.pi * (a * R / .62 + .5 * np.floor(k)))) if q == 0 else .5
    V = np.array([[((R + r * (1 + .10 * bul(a, k))) * math.cos(a), (R + r * (1 + .10 * bul(a, k))) * math.sin(a), z + (.035 * bul(a, layers - 1) if k > layers - .4 else 0)) for a in A] for z, r, k in P])
    U = np.stack([np.repeat((A * R)[None], len(P), 0), np.repeat(v[:, None], n + 1, 1)], -1); AB = np.stack([np.repeat((A * R)[None], len(P), 0), np.repeat(P[:, 2][:, None], n + 1, 1)], -1)
    C = np.array([[(R * math.cos(a), R * math.sin(a), z0 + H * .4) for a in A]] * len(P))
    pcs = 4
    for c in range(pcs):
        i0, i1 = n * c // pcs, n * (c + 1) // pcs; s_ = np.s_[:, i0:i1 + 1]; self_uv = U[s_] - U[0, i0]
        b.add(f'{key}{c}', V[s_], grid_faces(len(P), i1 - i0 + 1), self_uv, AB[s_], 'bag', None, scale, center=C[s_].reshape(-1, 3))
    for e, a in ((0, A[0]), (-1, A[-1])):
        Q = V[:, e]; b.add(f'{key}e{e}', Q, [tuple(range(len(Q)))], np.stack([P[:, 1], P[:, 0]], 1), None, 'bagu', None, scale, ref=A3(-math.sin(a), math.cos(a), 0) * (-1 if e == 0 else 1))


def bag(b, i, p, rz):
    """tek torba"""
    if b.lod: return
    with b.xf(T(*p) @ Rot('z', rz)): b.loft('sbag', [(-.32, 0, 0, .1, .04, .04, 2.6, 2.6), (-.24, 0, 0, .19, .10, .09, 2.8, 3), (.24, 0, 0, .19, .10, .09, 2.8, 3), (.32, 0, 0, .1, .04, .04, 2.6, 2.6)], segs=(8,), sub=(1,), charts=1, surf='bagu', cap=('bagu', 'bagu'), share=True, scale=1.0)


def barrel_drum(b, i, p, surf='olive'):
    b.lathe('drm', [(0, .29), (.29, .29), (.31, .305), (.33, .29), (.59, .29), (.61, .305), (.63, .29), (.9, .29), (.88, .27), (.88, 0)] if b.lod == 0 else [(0, .29), (.9, .29), (.9, 0)], O=p, ax=(0, 0, 1), segs=(11, 8), surf=surf if b.lod == 0 else 'sw:olive', share=True) if b.lod < 2 else None


def concrete(c, tone='#a19d93', joint=3.2, seed=0, markz=None):
    """derz, catlak, lekeli beton"""
    k = c.sel('concrete'); x, y, z = c.P.T; n = c.noise(.35, 30 + seed, oct=5); c.mix(k, tone); c.col[k] *= (1 + (n[k] - .5) * .28)[:, None]; fine = c.noise(9, 31, oct=3); c.col[k] *= (1 + (fine[k] - .5) * .16)[:, None]
    up = k & (c.N[:, 2] > .7); px = 1 / c.pxm
    if joint:
        i, j = np.floor(x / joint + .5), np.floor(y / joint + .5); c.col[up] *= (1 + (hsh(i, j, seed)[up] - .5) * .09)[:, None]
        d = np.minimum(abs(frac(x / joint) - .5), abs(frac(y / joint) - .5)) * joint; l = up * np.clip((.015 + px - d) / px, 0, 1); c.dark(l, .5); c.h -= l * .02
    r = abs(c.noise(.22, 33 + seed, oct=5) - .5); cr = up * np.clip(1 - r * 160, 0, 1) * sm(c.noise(.15, 34), .5, .58); c.dark(cr, .35); c.h -= cr * .008
    s = k * sm(c.noise(.6, 35, oct=5), .52, .72); c.dark(s, .12); w = k * (abs(c.N[:, 2]) < .5); st = w * sm(c.noise(2.2, 36, (1, 1, .06), 3), .5, .72); c.dark(st, .18); c.h += (fine - .5) * .004 * k


def cloth(c):
    k = c.sel('bag', 'bagu', 'tarp', 'tank'); n = c.noise(26, 40, oct=2); c.col[k] *= (1 + (n[k] - .5) * .16)[:, None]
    m = c.sel('bag'); u = c.a / .62 + .5 * np.floor(c.b + 1e-4); f = frac(u); g = frac(c.b); i = np.floor(u); j = np.floor(c.b + 1e-4); t = hsh(i, j, 3); c.col[m] *= (.86 + .28 * t[m])[:, None]; c.mix(m * (t > .8), '#7f7a5c', .4)
    e = np.minimum(np.minimum(f, 1 - f) * .62, np.minimum(g, 1 - g) * .21); c.dark(m * (1 - sm(e, 0, .035)), .55); c.h += m * sm(e, 0, .08) * .03
    m = c.sel('bagu'); c.col[m] *= (.9 + .2 * c.noise(1.1, 41)[m])[:, None]


def hazard(c, keys, p=.35):
    k = np.any([c.keys(q) for q in keys], 0); f = frac((c.P[:, 0] + c.P[:, 1] * .7 + c.P[:, 2]) / p) < .5; c.mix(k & f, '#17181a', .95); c.mix(k & ~f, '#d6a316', .95)


def apron(b, w=19.4, h=.18): b.slab('apr', sq(w, w, 1.2), 0, h, .06, side=.6)


# ================================================================ FLAK
def flak(b):
    q = b.lod; b.swatch('olive', 'dark', 'steel', 'rubber', 'galv', at=(0, 0, .5)); apron(b); b.slab('pad', octo(5.0), .18, .42, .06, side=.7)
    bagwall(b, 'bw', 5.7, -62, 242, .18, layers=6, scale=1.0)
    for i in range(9): a = math.radians(-60 + 300 * ((i * .618) % 1)); bag(b, i, (5.7 * math.cos(a) + .03, 5.7 * math.sin(a), .18 + 6 * .21 + .12), math.degrees(a) + 12 * math.sin(i * 5))
    for i in range(3): bag(b, i, (2.4 + .5 * (i % 3), -6.4 - .35 * (i // 3), .28 + .19 * (i // 3)), 80 + 9 * i)
    if q < 2:  # cephane sandiklari, varil
        for i, (x, y, z, r) in enumerate(((3.9, -2.6, .42, 20), (3.95, -2.55, .86, 26), (3.1, -3.5, .42, 40), (-4.0, -2.2, .42, -15))): b.box(f'crt{i}', (x, y, z + .21), (1.25, .55, .42), 0, 'wood' if i != 2 else 'olive', R=R3('z', r))
        for i, p in enumerate(((-3.4, -3.3, .42), (8.2, -7.6, .18))): barrel_drum(b, i, p)
        b.box('jnr', (-7.6, -7.2, .78), (1.5, 2.3, 1.1), .06, 'olive', spec=dict(a=[.4, .8], b=[.5, 1.4], hatch=.4)); b.box('jnt', (-7.6, -7.6, 1.42), (.5, .5, .18), 0, 'dark'); b.pipe('cbl', [(-7.0, -6.2, .22), (-5.6, -6.9, .21), (-2.6, -6.6, .21), (-.8, -5.4, .24), (-.4, -1.4, .47)], .035, segs=(6, 3), surf='rubber', caps=False)
        for i in range(6 if q == 0 else 0): b.lathe('shl', [(0, .04), (.32, .04), (.36, .025), (.55, 0)], O=(3.3 + .12 * i, -1.35, .46), ax=(0, 1, 0), segs=(6,), surf=['brass', 'brass', 'steel'], share=True)
    with b.xf(T(0, 0, .42) @ np.diag([1.2, 1.2, 1.2, 1]) @ T(0, 0, -.42)): gun(b, q)


def gun(b, q):
    b.lathe('ped', [(.42, 1.35), (.55, 1.35), (.62, 1.0), (1.05, .85), (1.12, 1.05), (1.18, 1.05)], ax=(0, 0, 1), segs=(24, 12, 6), surf='steel')
    if q < 2:
        for i in range(4):
            with b.xf(Rot('z', 45 + 90 * i)): b.box('leg', (1.6, 0, .58), (1.5, .34, .26), .04, 'olive', share=True); b.lathe('jck', [(.42, .26), (.47, .26), (.5, .07), (.95, .07), (.96, 0)], O=(2.2, 0, 0), ax=(0, 0, 1), segs=(8, 6), surf='steel', share=True)
    ZT = 2.75
    with b.part('turret', (0, 0, 1.18)):
        b.lathe('plt', [(1.18, 0), (1.18, 1.75), (1.22, 1.8), (1.32, 1.8), (1.34, 1.77), (1.34, 0)], ax=(0, 0, 1), segs=(24, 14, 6), surf=['dark', 'olive', 'olive', 'olive', 'dark'])
        for s in (1, -1):
            with b.side(s):
                ck = [(-1.25, 0), (1.05, 0), (.75, .9), (.42, 1.65), (.1, 1.85), (-.35, 1.8), (-.75, 1.1), (-1.25, .7)]
                if q < 2: b.plate('chk', ck, (.62, 0, 1.33), (0, 1, 0), (0, 0, 1), .16, 'olive', spec=dict(a=[-.4, .3], b=[.7], hatch=.5)); b.lathe('trn', [(-.1, .3), (.12, .3), (.16, .22), (.2, .22), (.2, 0)], O=(.62, 0, ZT), ax=(1, 0, 0), segs=(12, 8), surf='steel')
                else: b.box('chkL', (.62, 0, 2.1), (.2, 1.8, 1.6), 0, 'sw:olive', minlod=2)
                b.box('mag', (1.12, -.25, 2.2), (.62, 1.05, .95), .08, 'olive', minlod=2, spec=dict(a=[.35, .8, 1.8], b=[.5], hatch=.5)); b.box('mgl', (1.12, -.25, 2.72), (.5, .85, .1), 0, 'olive')
                # kalkan: ulus seridi
                b.plate('shd', [(0, 0), (.95, 0), (.95, .75), (.6, 1.25), (0, 1.25)], (.78, .92, 1.36), (1, 0, 0), (0, -.32, 1), .05, 'olive', minlod=1)
                if q < 2: b.plate('tm', [(.05, .82), (.86, .82), (.72, 1.0), (.05, 1.0)], (.78, .955, 1.365), (1, 0, 0), (0, -.32, 1), .03, 'team')
        if q < 2:
            b.box('eng', (0, -1.25, 1.75), (1.3, .8, .8), .08, 'olive', spec=dict(a=[.4, .9, 1.6], b=[.4], hatch=.6)); b.box('egr', (0, -1.66, 1.8), (.9, .04, .5), 0, 'dark'); b.box('sit', (-1.42, .35, 1.6), (.42, .42, .1), .03, 'seat'); b.box('sib', (-1.42, .14, 1.9), (.42, .08, .55), .03, 'seat')
            b.pipe('stp', [(-1.42, .35, 1.34), (-1.42, .35, 1.56)], .05, segs=(6, 4), surf='steel'); b.pipe('hwl', [(-1.42, .75, 1.9), (-1.42, .95, 1.75)], .02, segs=(5, 3), surf='dark'); b.lathe('hwh', [(0, .16), (.03, .16), (.03, .12), (0, .12)], O=(-1.42, .74, 1.9), ax=(0, .8, -.5), segs=(12, 6), surf='dark')
            b.pipe('sgp', [(-.95, .1, 2.8), (-.95, .1, 3.45)], .05, segs=(7, 4), surf='steel'); b.box('sgt', (-.95, .16, 3.55), (.36, .5, .28), .05, 'olive'); b.box('sgl', (-.95, .43, 3.55), (.26, .06, .18), 0, 'lens'); b.lathe('srd', [(0, .05), (.05, .3), (.12, .34), (.13, .33), (.06, .05)], O=(.95, .2, 3.35), ax=(0, 1, .1), segs=(16, 8), surf='galv'); b.pipe('srp', [(.95, .15, 2.7), (.95, .15, 3.35)], .045, segs=(6, 4), surf='steel')
        with b.part('barrel', (0, 0, ZT), 'turret'):
            b.box('brk', (0, -.1, ZT), (.98, 1.5, .5), .07, 'olive', minlod=2, spec=dict(a=[.5, 1.5, 2.0], b=[.4, 1.0], hatch=.5))
            if q < 2: b.box('bru', (0, .15, ZT + .3), (.5, .8, .14), .04, 'steel')
            for s in (1, -1):
                with b.side(s):
                    b.lathe('gb', [(.6, .14), (1.0, .14), (1.05, .095), (1.9, .085), (1.95, .062), (3.9, .048), (3.92, .075), (4.2, .085), (4.35, .085), (4.35, .035), (4.15, .032), (4.15, 0)], O=(.3, 0, ZT), segs=(12, 7, 4), surf=['olive', 'steel', 'steel', 'steel', 'steel', 'dark', 'dark', 'dark', 'dark', 'black', 'black'], share=True)
                    if q < 2: b.lathe('spr', [(1.1, .1), (1.14, .115), (1.8, .1), (1.84, .085)], O=(.3, 0, ZT), segs=(10, 6), surf='dark', share=True); b.pipe('rcl', [(.3, .6, ZT + .2), (.3, 1.7, ZT + .17)], .045, segs=(6, 4), surf='steel')
                    b.empty('muzzle' if s > 0 else 'muzzle2', (.3, 4.4, ZT), 'barrel')


def p_flak(c, ao):
    c.base(); concrete(c, joint=3.0, seed=1); cloth(c); c.camo(['#565b41', '#444a35', '#776d50'], scale=.5, soft=.03, seed=3, surfs=('olive',)); c.panels(line=.45, rivet=.6); x, y, z = c.P.T
    c.mix(c.keys('drm') & c.sel('olive'), '#6a3a22', .5)
    c.text('35 mm', (0, -1.66, 2.02), (0, -1, 0), (0, 0, 1), .1, col='#d6cfae', depth=.2)
    for s in (1, -1): c.text('YÜKSEK PATLAYICI', (s * 1.43, -.25, 2.35), (s, 0, 0), (0, 0, 1), .085, col='#d2a419', depth=.1); c.text('UÇAKSAVAR 2', (s * .7, .0, 1.75), (s, 0, 0), (0, 0, 1), .14, col='#d6cfae', depth=.12)
    k = c.sel('wood'); f = frac(z / .14); c.dark(k & (f < .1), .6); c.col[k] *= (1 + (c.noise(14, 3, (.1, 1, 1))[k] - .5) * .5)[:, None]
    c.finish(ao, grime=.55, wear=.9); d = sm(z, 1.4, .3) * sm(c.noise(1.1, 9), .3, .75) * c.sel('olive', 'steel', 'bag'); c.mix(d, '#9a8a66', .35)
    r = np.hypot(x, y); k = c.sel('concrete') & (c.N[:, 2] > .7); c.dark(k * sm(c.noise(1.6, 12, oct=5), .5, .75) * (r < 4.6), .3); c.dark(k * np.clip(1 - abs(np.hypot(x, y) - 2.9) / .12, 0, 1), .25); sand = k * sm(r, 7, 10) * sm(c.noise(.5, 14, oct=5), .42, .62); c.mix(sand, '#b6a27a', .55)


# ================================================================ SAM
def sam(b):
    q = b.lod; b.swatch('olive', 'dark', 'steel', 'rubber', 'galv', 'orange', at=(0, 0, .8)); apron(b); b.slab('pad', octo(4.6, 8), .18, .36, .05, side=.7)
    # lanser saseleri
    b.box('chs', (0, -.2, .86), (1.5, 6.2, .42), .06, 'olive', minlod=2, spec=dict(a=[.8, 1.6], b=[1.2, 2.6, 4.0, 5.2], hatch=.5))
    if q < 2:
        for s in (1, -1):
            with b.side(s):
                for i, y in enumerate((-2.7, 2.3)): b.box(f'out{i}', (1.45, y, .86), (1.7, .28, .22), .03, 'olive'); b.lathe(f'jk{i}', [(.36, .32), (.42, .32), (.46, .08), (1.12, .08), (1.14, 0)], O=(2.15, y, 0), ax=(0, 0, 1), segs=(12, 6), surf='steel', share=True)
                for i, y in enumerate((-1.75, -.75)): wheel(b, 'whl', (1.05, y, .78), .42, .3, segs=(14, 8), share=True)
        b.pipe('tow', [(0, 2.9, .86), (0, 4.0, .75), (0, 4.4, .75)], [.09, .07, .07], segs=(8, 4), surf='olive'); b.box('pwr', (0, -2.75, 1.4), (1.3, 1.0, .66), .06, 'olive', spec=dict(a=[.6, 1.2], b=[.5], hatch=.5)); b.pipe('exh', [(.4, -2.75, 1.7), (.4, -2.75, 2.05), (.4, -2.95, 2.12)], .05, segs=(7, 4), surf='dark')
    ZT = 2.35; TY = -.9
    with b.part('turret', (0, 0, 1.08)):
        b.lathe('trr', [(1.07, .0), (1.07, .95), (1.2, 1.0), (1.32, .95), (1.34, 0)], ax=(0, 0, 1), segs=(24, 12, 6), surf=['dark', 'steel', 'olive', 'olive', 'dark'])
        for s in (1, -1):
            with b.side(s): b.plate('arm', [(-1.35, 0), (.5, 0), (.25, .35), (-.55, 1.25), (-.95, 1.3), (-1.3, 1.0)], (.92, 0, 1.32), (0, 1, 0), (0, 0, 1), .14, 'olive', spec=dict(a=[-.5], b=[.6], hatch=.5)); b.lathe('trn', [(-.1, .2), (.12, .2), (.14, .12), (.14, 0)], O=(.94, TY, ZT), ax=(1, 0, 0), segs=(14, 7), surf='steel') if q < 2 else None
        if q < 2: b.box('hbx', (-.35, .55, 1.55), (.5, .6, .42), .04, 'olive')
        with b.part('barrel', (0, TY, ZT), 'turret', pitch=15):  # istemci yalniz turret/barrel dondurur
            b.box('frm', (0, TY + .75, ZT - .02), (1.7, 3.9, .16), .03, 'steel', minlod=2)
            if q < 2: b.box('frx', (0, TY - .9, ZT + .3), (1.66, .16, .7), .03, 'steel')
            for i, (x, z) in enumerate(((-.44, .5), (.44, .5), (-.44, 1.34), (.44, 1.34))):
                yc = TY + 1.0; c = (x, yc, ZT + z); L = 5.0
                b.box(f'can{i}', c, (.76, L, .76), .06, 'olive', minlod=2, spec=dict(a=[.76, 1.52, 2.28], b=[.35, 1.6, 3.1, 4.6], hatch=.1, w=.012))
                if q < 2:
                    b.box(f'cap{i}', (x, yc + L / 2 + .04, ZT + z), (.66, .1, .66), .04, 'orange', share=False); b.box(f'cab{i}', (x, yc - L / 2 - .05, ZT + z), (.6, .12, .6), .04, 'dark')
                    for k, y in enumerate((-1.6, 0, 1.7)): b.box(f'rib', (x, yc + y, ZT + z), (.81, .09, .81), 0, 'steel', share=True)
                if q < 2 and i in (0, 1): b.plate(f'tm{i}', [(-.28, -.09), (.28, -.09), (.28, .09), (-.28, .09)], ((.835 if x > 0 else -.835), yc + 1.95, ZT + z), (0, 1 if x > 0 else -1, 0), (0, 0, 1), .02, 'team')
            b.empty('muzzle', (0, TY + 3.65, ZT + .92), 'barrel')
        # hidrolik (yukari bakan, sabit)
        if q < 2:
            for s in (1, -1): b.pipe(f'hyd{s}', [(s * .55, .35, 1.35), (s * .55, .72, 2.7)], .075, segs=(8, 4), surf='steel')
    # kontrol kabini
    c = A3(-6.6, -4.6, 1.75); b.box('cab', c, (2.5, 5.2, 2.5), .06, 'olive', minlod=2, spec=dict(a=[2.5, 5.0, 7.5], b=[1.25, 2.6, 3.9], hatch=.25, w=.014))
    if q < 2:
        for i, y in enumerate((-2.2, 2.2)): b.box(f'csk{i}', c + A3(0, y, -1.42), (2.3, .3, .34), .03, 'dark')
        for i, z in enumerate((-.0, )): b.plate('ctm', [(-2.4, -.13), (2.4, -.13), (2.4, .13), (-2.4, .13)], c + A3(1.262, 0, .92), (0, 1, 0), (0, 0, 1), .02, 'team'); b.plate('ctn', [(-2.4, -.13), (2.4, -.13), (2.4, .13), (-2.4, .13)], c + A3(-1.262, 0, .92), (0, -1, 0), (0, 0, 1), .02, 'team')
        b.box('dor', c + A3(1.27, -1.4, -.2), (.05, .9, 1.9), .015, 'olive'); b.pipe('dhn', [c + A3(1.31, -1.08, -.25), c + A3(1.31, -1.08, 0)], .02, segs=(5, 3), surf='steel'); b.box('ac', c + A3(.3, 2.8, .4), (1.2, .45, .8), .04, 'galv'); b.lathe('acf', [(0, .3), (.03, .3), (.03, 0)], O=c + A3(.3, 3.02, .4), segs=(14, 8), surf='dark')
        for i in range(3): b.box(f'stp{i}', c + A3(1.55 + .25 * (2 - i), -1.4, -1.5 + .2 * i), (.3, .9, .06), .01, 'galv')
        b.pipe('ms1', [c + A3(-.9, -2.2, 1.2), c + A3(-.9, -2.2, 3.0)], .045, segs=(7, 4), surf='galv'); b.lathe('msd', [(0, .04), (.06, .28), (.14, .34), (.15, .33), (.07, .03)], O=c + A3(-.9, -2.1, 2.8), ax=(0, 1, .35), segs=(16, 8), surf='galv'); b.lathe('sat', [(0, .24), (.3, .24), (.42, .16), (.46, 0)], O=c + A3(.6, -1.6, 1.25), ax=(0, 0, 1), segs=(14, 7), surf='white')
        b.box('gen', (6.6, -6.6, .95), (2.0, 3.0, 1.45), .07, 'olive', spec=dict(a=[1.0, 2.0, 3.4, 5], b=[1.0, 2.0], hatch=.4)); b.box('gng', (5.58, -6.9, 1.0), (.04, 1.5, .8), .01, 'dark'); b.pipe('gnx', [(6.9, -5.8, 1.6), (6.9, -5.8, 2.0), (6.9, -5.6, 2.1)], .06, segs=(7, 4), surf='dark')
        b.pipe('cb1', [(-5.3, -4.0, .24), (-3.6, -4.4, .22), (-1.6, -3.6, .22), (-.4, -3.0, .4), (-.3, -3.2, .9)], .045, segs=(6, 3), surf='rubber', caps=False); b.pipe('cb2', [(5.5, -6.0, .3), (2.5, -6.4, .22), (-2.0, -5.6, .22), (-5.3, -5.4, .3)], .04, segs=(6, 3), surf='rubber', caps=False)
        for i, (x, y, r) in enumerate(((6.7, 1.5, 0), (6.75, -1.0, 4))): b.box(f'spr{i}', (x, y, .62), (.8, 2.2, .8), .06, 'olive', R=R3('z', r), spec=dict(a=[.8, 1.6], b=[.7, 1.5], hatch=.1)); b.box(f'spb{i}', (x, y, .2), (.9, 1.8, .06), .01, 'wood')
        # beton koruma bloklari
        for i in range(5):
            with b.xf(T(-7.6 + 2.05 * i, 8.6, .18)): b.box('blk', (0, 0, .5), (1.95, .55, 1.0), .08, 'concrete', taper=(1, 1), share=False, scale=.7)
        for i in range(3): barrel_drum(b, i, (7.6, 4.2 + .7 * i, .18))


def p_sam(c, ao):
    c.base(); concrete(c, joint=3.2, seed=4); cloth(c); c.camo(['#5f6549', '#49503a', '#857a5a'], scale=.4, soft=.03, seed=7, surfs=('olive',)); c.panels(line=.45, rivet=.6); x, y, z = c.P.T
    for s in (1, -1):
        v = (s, 0, 0)
        for zz in (2.85, 3.69): c.text('GÜDÜMLÜ MERMİ', (s * .82, 1.0, zz + .08), v, (0, 0, 1), .15, col='#d8d2b4', depth=.08); c.text('SERİ 04', (s * .82, -1.4, zz + .08), v, (0, 0, 1), .11, col='#d2a419', depth=.08); c.decal(rect(.1, .7), (s * .82, 3.05, zz), v, (0, 0, 1), (.2, .8), col='#d2a419', depth=.08)
    c.text('BATARYA KOMUTA', (-5.35, -4.0, 2.1), (1, 0, 0), (0, 0, 1), .28, col='#d8d2b4', depth=.1); c.decal(lambda u, v_: tri(.5, .05)(u, v_), (-5.35, -6.2, 1.9), (1, 0, 0), (0, 0, 1), (.6, .6), col='#d2a419', depth=.1); c.text('YÜKSEK GERİLİM', (-5.35, -5.98, 2.45), (1, 0, 0), (0, 0, 1), .09, col='#d2a419', depth=.12)
    k = c.keys('blk') & (c.N[:, 1] > .5); f = frac((x + z) / .5) < .5; c.mix(k & f & (z > .75), '#d6a316', .8); c.mix(k & ~f & (z > .75), '#17181a', .8); k = c.sel('wood'); c.dark(k & (frac(x / .15) < .1), .6)
    p = c.sel('concrete') & (c.N[:, 2] > .7); r = np.hypot(x, y); c.mix(p * (abs(r - 4.0) < .06), '#d6a316', .8); c.dark(c.keys('acf') & (frac(np.hypot(x + 6.3, z - 2.15) / .05) < .5), .6)
    c.finish(ao, grime=.5, wear=.7); d = sm(z, 1.5, .3) * sm(c.noise(1.1, 9), .3, .75) * c.sel('olive', 'steel'); c.mix(d, '#9a8a66', .35); c.dark(p * sm(c.noise(1.4, 12, oct=5), .5, .78) * (r < 6), .28)
    s = np.exp(-((x / 1.6) ** 2 + ((y + 5.2) / 2.2) ** 2)) * p * (.5 + c.noise(1.5, 13)); c.dark(s, .75); sand = p * sm(r, 7, 10.5) * sm(c.noise(.5, 14, oct=5), .42, .62); c.mix(sand, '#b6a27a', .55)


# ================================================================ RADAR
def radar(b):
    q = b.lod; b.swatch('olive', 'dark', 'steel', 'rubber', 'galv', 'red', 'white', at=(0, 0, 1)); apron(b)
    b.slab('fnd', sq(8.6, 8.6, .3), .18, .4, .05, side=.6)
    bc = A3(0, -.3, 1.9); b.box('bld', bc, (6.4, 7.0, 3.0), .08, 'concrete', minlod=2, scale=.9); b.slab('rof', [(x, y - .3) for x, y in sq(6.9, 7.5, .1)], 3.4, 3.62, .04, side=.7)
    if q < 2:
        b.box('dor', (0, 3.22, 1.45), (1.1, .1, 2.1), .02, 'olive', R=np.eye(3)); b.box('dfr', (0, 3.2, 2.6), (1.7, .5, .12), .02, 'concrete'); b.box('dst', (0, 3.6, .47), (1.8, .9, .14), .02, 'concrete')
        for s in (1, -1): b.box(f'win{s}', (s * 2.0, 3.21, 2.2), (1.2, .08, .6), .02, 'window'); b.box(f'wif{s}', (s * 2.0, 3.24, 1.86), (1.35, .14, .07), .01, 'concrete')
        for i, y in enumerate((-2.0, .2)): b.box(f'ac{i}', (3.42, y, 2.3), (.5, 1.0, .75), .04, 'galv'); b.lathe(f'af{i}', [(0, .28), (.02, .28), (.02, 0)], O=(3.67, y, 2.3), ax=(1, 0, 0), segs=(14, 7), surf='dark', share=True)
        b.box('cbt', (-3.45, -1.6, 1.3), (.5, 1.6, 1.8), .04, 'galv', spec=dict(a=[], b=[.8], hatch=.5)); b.box('duc', (-3.3, .8, 2.9), (.2, .3, 1.2), .02, 'galv')
        b.plate('tmf', [(-3.1, -.12), (3.1, -.12), (3.1, .12), (-3.1, .12)], (0, 3.21, 3.12), (-1, 0, 0), (0, 0, 1), .03, 'team')
        for i, p in enumerate(((5.6, -5.4, .18), (6.25, -5.1, .18))): barrel_drum(b, i, p)
        b.box('gen', (-6.2, -5.8, .85), (1.7, 2.6, 1.3), .06, 'olive', spec=dict(a=[1, 2, 3.2], b=[.9, 1.8], hatch=.4)); b.pipe('cbl', [(-5.4, -5.2, .24), (-4.4, -4.6, .22), (-3.6, -2.6, .3)], .04, segs=(6, 3), surf='rubber', caps=False)
    # kafes kule
    z0, z1 = 3.62, 8.3; w = lambda z: 1.9 - (z - z0) / (z1 - z0) * .75; zs = np.linspace(z0, z1, 4); co = [(1, 1), (-1, 1), (-1, -1), (1, -1)]
    for i, (sx, sy) in enumerate(co):
        nx, ny = co[(i + 1) % 4]
        if q == 2: b.pipe('lg', [(sx * w(z0), sy * w(z0), z0), (sx * w(z1), sy * w(z1), z1)], .10, segs=(8, 5, 3), surf='sw:red', minlod=2, caps=False)
        for k in range(3):
            a, e = zs[k], zs[k + 1]; m = 'galv'
            if q < 2: b.pipe(f'lg{k}', [(sx * w(a), sy * w(a), a), (sx * w(e), sy * w(e), e)], .10, segs=(8, 5), surf=m, caps=False, share=True)
            if q < 2: b.pipe(f'hz{k}', [(sx * w(e), sy * w(e), e), (nx * w(e), ny * w(e), e)], .05, segs=(5, 3), surf=m, caps=False, share=True)
            if q < 2: b.pipe(f'dg{k}', [(sx * w(a), sy * w(a), a), (nx * w(e), ny * w(e), e)], .045, segs=(5, 3), surf=m, caps=False, share=True)
            if q == 0: b.pipe(f'dh{k}', [(nx * w(a), ny * w(a), a), (sx * w(e), sy * w(e), e)], .045, segs=(5,), surf=m, caps=False, share=True)
    if q == 2: b.box('core', (0, 0, 5.95), (.9, .9, 4.7), 0, 'sw:dark', minlod=2)
    if q < 2:
        b.pipe('wgd', [(.5, -.2, 3.6), (.5, -.2, 8.3)], .12, segs=(8, 4), surf='dark', caps=False)
        for s in (-.22, .22): b.pipe(f'ld{s}', [(s, 1.95, 3.62), (s, 1.24, 9.2)], .025, segs=(5, 3), surf='galv', caps=False)
        for i in range(15 if q == 0 else 0): z = 3.9 + i * .33; y = 1.95 - (z - 3.62) / 5.58 * .71; b.pipe('rg', [(-.22, y, z), (.22, y, z)], .018, segs=(4,), surf='galv', caps=False, share=True)
    b.slab('plf', octo(2.35, 8), 8.3, 8.46, .03, surf='galv', side=.8, scale=.9)
    P8 = octo(2.25, 8); b.add('plb', [(x, y, 8.3) for x, y in P8], [tuple(range(8))], P8, None, 'galv', None, .5, ref=A3(0, 0, -1)) if q < 2 else None
    if q < 2:
        for i in range(8):
            x, y = P8[i]; X, Y = P8[(i + 1) % 8]; b.pipe('rp', [(x, y, 8.46), (x, y, 9.35)], .025, segs=(5, 3), surf='galv', caps=False, share=True)
            for k, z in enumerate((8.92, 9.35)): b.pipe('rr', [(x, y, z), (X, Y, z)], .022, segs=(4, 3), surf='yellow', caps=False, share=True)
    b.lathe('pds', [(8.46, .75), (8.6, .75), (8.7, .5), (9.25, .5), (9.32, .62), (9.42, .62), (9.42, 0)], ax=(0, 0, 1), segs=(20, 10, 6), surf=['olive', 'olive', 'olive', 'steel', 'steel', 'dark'])
    with b.part('radar', (0, 0, 9.42)):
        b.box('yok', (0, -.1, 9.75), (1.1, 1.0, .62), .08, 'olive', minlod=2, spec=dict(a=[.5], b=[.5], hatch=.6)); W, Hh = 3.7, 1.42; zc = 11.42
        nu, nv = ((17, 9), (9, 5), (5, 3))[q]; us, vs = np.linspace(-1, 1, nu), np.linspace(-1, 1, nv); par = lambda u, v: .95 * u * u + .30 * v * v - .35
        def pt(u, v, o=0): h = Hh * math.sqrt(max(0, 1 - .42 * u ** 4)); return (W * u, par(u, v) + o + .10 * v, zc + v * h)
        F = np.array([[pt(u, v) for u in us] for v in vs]); G = np.array([[pt(u, v, -.05) for u in us] for v in vs]); uv = np.array([[(W * u, Hh * v) for u in us] for v in vs])
        b.add('dsf', F, grid_faces(nv, nu), uv, uv, 'galv', None, .9, ref=A3(0, 1, 0)); b.add('dsb', G, grid_faces(nv, nu), uv, uv, 'galv', None, .7, ref=A3(0, -1, 0))
        if q < 2:
            edge = [pt(u, 1, -.025) for u in us] + [pt(1, v, -.025) for v in vs[::-1][1:]] + [pt(u, -1, -.025) for u in us[::-1][1:]] + [pt(-1, v, -.025) for v in vs[1:]]; b.pipe('rim', edge, .045, segs=(6, 4), surf='white', caps=False)
            for i, v in enumerate((-.5, .5)): b.pipe(f'tr{i}', [np.array(pt(u, v, -.12)) for u in us], .045, segs=(6, 3), surf='galv', caps=False)
            for i, u in enumerate((-.75, -.5, -.25, 0, .25, .5, .75)): b.pipe(f'tv', [np.array(pt(u, v, -.12)) for v in vs[::2]], .035, segs=(5, 3), surf='galv', caps=False, share=True) if q == 0 else None
            for s in (1, -1):
                b.pipe('st', [(s * .4, -.35, 9.9), (s * 1.9, pt(.5, 0, -.12)[1], zc)], .06, segs=(6, 3), surf='galv', caps=False, share=True); b.pipe('su', [(s * .35, -.4, 9.95), (s * .6, pt(.16, .5, -.12)[1], zc + .7)], .06, segs=(6, 3), surf='galv', caps=False, share=True)
                b.pipe('sf', [(s * .35, .3, 9.85), (s * .12, 1.75, 11.0)], .05, segs=(6, 3), surf='olive', caps=False, share=True)
            b.box('fed', (0, 1.85, 11.15), (.62, .3, .5), .05, 'olive'); b.box('fel', (0, 1.68, 11.18), (.5, .06, .36), .02, 'white'); b.box('iff', (0, pt(0, 1, 0)[1] - .05, zc + Hh + .1), (3.2, .16, .16), .03, 'white')
            b.box('cwt', (0, -1.05, 9.95), (.9, .8, .55), .06, 'dark')
            for s in (1, -1): b.plate(f'tms{s}', [(-.42, -.6), (.42, -.6), (.42, .6), (-.42, .6)], (s * 3.05, pt(.82, 0)[1] - .11, zc), (-1, s * -.42, 0), (0, 0, 1), .03, 'team')


def p_radar(c, ao):
    c.base(); concrete(c, joint=3.2, seed=6); cloth(c); c.camo(['#5f6549', '#49503a'], scale=.5, seed=2, surfs=('olive',)); c.panels(line=.4, rivet=.5); x, y, z = c.P.T
    k = c.keys('ds'); px = 1 / c.pxm; m = np.maximum(abs(frac(c.a / .115) - .5), abs(frac(c.b / .115) - .5)); c.mix(k, '#b9bfc0'); c.dark(k & (m < .36), .5); c.metal[k] = .3; c.rough[k] = .6; seam = np.minimum(abs(frac(c.a / .92) - .5) * .92, abs(frac(c.b / .7) - .5) * .7) < .035; c.mix(k & seam, '#c9cecd'); c.h -= .008 * (k & (m < .36) & ~seam)
    r = c.keys('iff') | c.keys('rim'); c.mix(r & (frac(x / 1.2) < .5), '#a5261d', .92); k = c.keys('lg') | c.keys('hz') | c.keys('dg') | c.keys('dh')
    c.mix(k & (frac((z - 3.62) / 3.12) < .5), '#a5342a', .88); c.mix(k & (frac((z - 3.62) / 3.12) >= .5), '#d9d9d2', .8); k = c.keys('plft'); q = (frac(x / .14) < .3) | (frac(y / .14) < .3); c.dark(k & ~q, .6)
    w = c.keys('bld') & (c.N[:, 2] < .5); c.mix(w * (z < 1.0), '#5d6350', .85); c.mix(w * (abs(z - 1.02) < .03), '#d8d2b4', .8)
    c.text('RADAR 1', (0, 3.22, 3.02 - .32), (0, 1, 0), (0, 0, 1), .26, col='#2b2f2a', depth=.1, keys=['bld']); c.text('YETKİSİZ GİRİLMEZ', (0, 3.28, 1.95), (0, 1, 0), (0, 0, 1), .085, col='#d2a419', depth=.1)
    c.text('MİKRODALGA', (3.22, 2.0, 2.5), (1, 0, 0), (0, 0, 1), .26, col='#a5261d', depth=.1); c.decal(tri(.6, .06), (3.22, 2.0, 1.85), (1, 0, 0), (0, 0, 1), (.7, .7), col='#a5261d', depth=.1); hazard(c, ['dst'])
    c.finish(ao, grime=.5, wear=.4); p = c.sel('concrete') & (c.N[:, 2] > .7) & (z < 1); rr = np.hypot(x, y); sand = p * sm(rr, 6, 10.5) * sm(c.noise(.5, 14, oct=5), .42, .62); c.mix(sand, '#b6a27a', .55)
    st = c.sel('galv', 'steel') * sm(c.noise(3, 15, (1, 1, .3)), .6, .75); c.mix(st, '#7a4a2a', .45); c.rough += st * .2


# ================================================================ HELIPAD
def helipad(b):
    q = b.lod; b.swatch('galv', 'tank', 'dark', at=(0, 0, .1)); H = .4; b.slab('pad', sq(39.4, 39.4, 1.5), 0, H, .1, side=.8)
    if q < 2:
        E = [(-18.6 + 6.2 * i) for i in range(7)]; pts = [(x, s * 18.9) for x in E for s in (1, -1)] + [(s * 18.9, y) for y in E[1:-1] for s in (1, -1)]
        for i, (x, y) in enumerate(pts):
            b.lathe('lbs', [(H, .19), (H + .04, .17), (H + .05, .13)], O=(x, y, 0), ax=(0, 0, 1), segs=(12, 6), surf='galv', share=True, scale=3)
            with b.xf(T(x, y, H + .05)): b.lathe('lgt', [(0, .12), (.07, .11), (.12, .06), (.13, 0)], ax=(0, 0, 1), segs=(10, 5), surf='emissive', share=True)
        # yakit kesesi (alcak), pompa, hortum
        with b.xf(T(14.6, 15.4, 0)):
            b.loft('blr', [(-2.2, 0, H + .22, 1.2, .04, .2, 6, 4), (-2.0, 0, H + .22, 1.5, .18, .2, 4, 4), (-1.2, 0, H + .22, 1.6, .27, .2, 3, 4), (1.2, 0, H + .22, 1.6, .27, .2, 3, 4), (2.0, 0, H + .22, 1.5, .18, .2, 4, 4), (2.2, 0, H + .22, 1.2, .04, .2, 6, 4)], segs=(24, 12), sub=(2, 1), charts=1, tr=(.15, .85), surf='tank', scale=2)
            for s in (1, -1): b.box(f'bma{s}', (s * 2.2, 0, H + .1), (.22, 5.4, .2), .05, 'bagu', scale=1.5); b.box(f'bmb{s}', (0, s * 2.7, H + .1), (4.6, .22, .2), .05, 'bagu', scale=1.5)
            b.lathe('vlv', [(H + .48, .12), (H + .52, .12), (H + .54, .05), (H + .56, 0)], ax=(0, 0, 1), segs=(10, 6), surf='steel', scale=2)
            b.box('pmp', (-3.3, .6, H + .24), (.7, 1.0, .44), .04, 'orange', scale=2); b.box('pmt', (-3.3, .2, H + .5), (.3, .3, .1), .02, 'dark', scale=2); b.pipe('hs1', [(-1.4, .3, H + .1), (-2.3, .5, H + .12), (-3.0, .6, H + .2)], .06, segs=(7, 4), surf='rubber', caps=False)
            t = np.linspace(0, 5 * math.pi, 40 if q == 0 else 16); b.pipe('hs2', [(-3.6, .4, H + .15), (-4.2, .2, H + .06)] + [(-5.2 + (.95 - .035 * a) * math.cos(a), -.3 + (.95 - .035 * a) * math.sin(a), H + .05) for a in t], .05, segs=(6, 3), surf='rubber', caps=False)
            for i, x in enumerate((-3.0, -2.6)): b.lathe('ext', [(H, .1), (H + .4, .1), (H + .47, .04), (H + .54, .03), (H + .55, 0)], O=(x, -1.4, 0), ax=(0, 0, 1), segs=(10, 6), surf='red', share=True, scale=2)
        for i, (x, y) in enumerate(((-16.6, 16.6), (-16.6, -16.6), (16.6, -16.6))): b.lathe('tdw', [(H, .2), (H + .015, .2), (H + .015, 0)], O=(x, y, 0), ax=(0, 0, 1), segs=(12, 6), surf='steel', share=True, scale=2)
        for i, (x, y, a) in enumerate(((-18.4, 18.4, 0), (18.4, -18.4, 180), (-18.4, -18.4, 90))):
            with b.xf(T(x, y, H) @ Rot('z', a)): b.plate('tmc', [(-.3, .3), (-.3, -4.2), (1.0, -4.2), (1.0, -1.0), (4.2, -1.0), (4.2, .3)], (0, 0, 0), (1, 0, 0), (0, 1, 0), .012, 'team', share=True)


def p_helipad(c, ao):
    c.base(); concrete(c, '#8f8d87', joint=4.9, seed=8); cloth(c); x, y, z = c.P.T; r = np.hypot(x, y); p = c.keys('padt'); w = p.astype(float); ck = sm(c.noise(2.6, 50, oct=5), .30, .42); px = 1 / c.pxm; S = lambda d: np.clip(d / px + .5, 0, 1)
    c.mix(w * (r < 14.2), '#5e605f', .75); c.h[p & (r < 14.2)] += .004
    ring = lambda a, b_: S(np.minimum(r - a, b_ - r)); c.mix(w * ring(13.6, 14.3) * ck, '#dcdad0', .93); H_ = np.maximum(S(np.minimum(.75 - abs(abs(x) - 3.1), 4.9 - abs(y))), S(np.minimum(.65 - abs(y), 3.2 - abs(x)))); c.mix(w * H_ * ck, '#e2e0d6', .95)
    e = np.maximum(abs(x), abs(y)); hz = np.minimum(e - 17.6, 18.2 - e); f = frac((x + y) / 1.4) < .5; c.mix(w * S(hz) * f * ck, '#d6a316', .9); c.mix(w * S(hz) * ~f * ck, '#1b1c1d', .85); c.mix(w * S(np.minimum(e - 16.9, 17.05 - e)) * ck, '#dcdad0', .85)
    c.text('AZAMİ 12 TON', (0, -10.4, .4), (0, 0, 1), (0, 1, 0), .95, col='#e2e0d6', depth=.2); c.text('KUZEY PİST', (0, 9.6, .4), (0, 0, 1), (0, 1, 0), .95, col='#e2e0d6', depth=.2); c.text('YAKIT', (8.6, 16.05, .4), (0, 0, 1), (0, 1, 0), .8, col='#d6a316', depth=.2)
    c.finish(ao, grime=.35, gs=.6)
    s = w * sm(c.noise(.5, 60, oct=5), .5, .75); c.dark(s, .18); o = w * sm(c.noise(.9, 61, oct=5), .55, .78) * (r < 9); c.dark(o, .4); c.rough -= .3 * o
    for s in (1, -1): t = w * np.exp(-((x - s * 1.35 + .15 * np.sin(y * .7)) / .16) ** 2) * (abs(y) < 7) * sm(c.noise(1.0, 62, (.5, .12, 1)), .42, .7); c.dark(t, .55)
    sand = w * sm(e, 13, 19.5) * sm(c.noise(.28, 14, oct=5), .46, .64); c.mix(sand, '#b6a27a', .5)


MODELS = {
    'b_flak': dict(build=flak, paint=p_flak, ao_dist=1.2),
    'b_sam': dict(build=sam, paint=p_sam, ao_dist=1.5),
    'b_radar': dict(build=radar, paint=p_radar, ao_dist=2),
    'b_helipad': dict(build=helipad, paint=p_helipad, ao_dist=.8, emissive=(1, .72, .3), emis_k=3, emis_blend=False),
}
