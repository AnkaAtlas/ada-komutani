# Sabit kanatli ucaklar: fighter, bomber, cargo
from air_lib import *
from air_ordnance import aam, dumb, fins


def surfaces(b, key, secs, s0, s1, cut0, cut1, yh, split, names, z=0, S=(1, 0, 0), N=(0, 0, 1), O=(0, 0, 0), camber=0., spec=None, nc=(9, 5, 2), team=None, surf='skin', cspec=None, nose=.02, pre=None):
    """Ana yuzey + menteşeli kumanda parcalari. split: [cut0,...,cut1] ; names: parca adlari (yan eki eklenir)."""
    O, Sv, Nv = map(lambda a: np.asarray(a, float), (O, S, N)); sf = (lambda s, c: 'team' if team[0] < s < team[1] else surf) if team else surf
    kw = dict(O=O, S=S, N=N, camber=camber, nc=nc, spec=spec, surf=sf)
    if pre: b.wing(key + 'p', cutsec(secs, s0, pre[0]), y1=pre[1], caps=(False, False), **kw); s0 = pre[0]  # govde icinde kalan arka kisim atilir
    if s0 < cut0: b.wing(key + 'a', cutsec(secs, s0, cut0), caps=(False, True), **kw)
    b.wing(key + 'b', cutsec(secs, cut0, cut1), y1=yh + .03, caps=(False, False), **kw)
    if s1 > cut1:
        ss = sorted({cut1, s1, *([t for t in team if cut1 < t < s1] if team else [])}); q = cutsec(secs, cut1, s1); q = sorted(q + [x for t in ss for x in cutsec(secs, t - 1e-6, t) if cut1 < x[0] < s1])
        b.wing(key + 'c', q, caps=(True, True), **kw)
    for i, nm in enumerate(names):
        a, e = split[i] + .012, split[i + 1] - .012; m = cutsec(secs, (a + e) / 2 - .01, (a + e) / 2 + .01)[0]
        org = O + Sv * (a + e) / 2 + Nv * m[4]; org[1] = yh
        with b.part(nm + (b.sfx if b.sfx else ''), org):
            b.wing(key + nm, cutsec(secs, a, e), y0=yh, caps=(True, True), O=O, S=S, N=N, camber=camber, nc=(4, 2, 1), spec=cspec or dict(a=list(np.arange(a + .45, e - .2, .55)), b=[], hatch=0, rv=.06), nose=nose)


def hoop(b, key, keys, y0, y1, grow=.012, tr=(.25, .75), segs=(28, 12, 8), surf='skin', scale=1.0):
    if b.lod > 1: return
    K = np.array(sorted(keys), float); Q = pchip(K[:, 0], K[:, 1:], np.array([y0, y1])); q = []
    for y, r in zip((y0, y1), Q): r = r.copy(); r[2:5] += grow; q.append((y, *r))
    b.loft(key, q, segs=segs, sub=(1, 1), charts=1, tr=tr, surf=surf, scale=scale)
    if b.lod == 0:
        q2 = [(k[0], k[1], k[2], *(v - grow * 1.6 for v in k[3:6]), *k[6:]) for k in q]; b.loft(key + 'i', q2, segs=segs, sub=(1, 1), charts=1, tr=tr, surf=surf, inside=True, scale=scale)


def bay(floor, y0, y1, hw):
    """govde ustunden kokpit teknesi oyar"""
    def f(P, ys, ts):
        P = P.copy(); m = (ys[:, None] > y0) & (ys[:, None] < y1) & (abs(P[..., 0]) < hw) & (P[..., 2] > floor); P[..., 2] = np.where(m, floor, P[..., 2]); return P
    return f


def pilot(b, key, p, lean=8):
    """p: goz noktasi. koltuk + pilot; kamera bas onunde kalir."""
    if b.lod: return
    x, y, z = p; y -= .16
    b.lathe(key + 'h', [(-.15, .06), (-.12, .1), (-.03, .135), (.05, .13), (.11, .085), (.135, 0)], O=(x, y, z), ax=(0, 0, 1), segs=(10,), surf='helmet')
    b.lathe(key + 'v', [(-.05, .125), (0, .143), (.06, .125)], O=(x, y, z), ax=(0, .12, 1), segs=(12,), surf='visor', arcs=(-.02, .52))
    b.box(key + 't', (x, y - .03, z - .4), (.44, .26, .46), .08, 'suit', R=R3('x', lean)); b.box(key + 'm', (x, y + .1, z - .12), (.12, .12, .1), .03, 'dark')
    for s in (1, -1):
        b.pipe(f'{key}a{s}', [(x + s * .24, y, z - .25), (x + s * .27, y + .12, z - .52), (x + s * .22, y + .42, z - .56)], .055, segs=(6,), surf='suit', caps=False)
        b.pipe(f'{key}l{s}', [(x + s * .11, y + .02, z - .6), (x + s * .13, y + .5, z - .52), (x + s * .13, y + .85, z - .85)], [.09, .08, .06], segs=(6,), surf='suit', caps=False)
    b.box(key + 's', (x, y - .24, z - .3), (.5, .16, .95), .03, 'seat', R=R3('x', lean)); b.box(key + 'r', (x, y - .24, z + .12), (.34, .14, .24), .04, 'dark', R=R3('x', lean)); b.box(key + 'c', (x, y + .1, z - .7), (.52, .6, .14), .03, 'seat')


def burner(b, centers, r, L, y):
    if b.lod > 1: return
    with b.part('burner', (np.mean([c[0] for c in centers]), y, centers[0][1])):
        n = (18, 9)[b.lod]; th = np.linspace(0, 2 * np.pi, n + 1)
        for i, (x, z) in enumerate(centers):
            for k, pr in enumerate(([(0, .96, .55), (.12, 1.04, .42), (.4, .82, .2), (.75, .45, .07), (1, .12, 0)], [(0, .55, 1), (.12, .4, .95), (.2, .5, .8), (.34, .3, .65), (.44, .36, .45), (.7, .16, .2), (.9, 0, 0)])):
                P = np.array([[(x + r * q * math.cos(t), y - L * d, z + r * q * math.sin(t)) for t in th] for d, q, a in pr]); vc = np.array([[(1, 1, 1, a)] * (n + 1) for d, q, a in pr]).reshape(-1, 4)
                b.add(f'brn{i}{k}', P, grid_faces(len(pr), n + 1), np.zeros((len(pr) * (n + 1), 2)), None, 'emissive', center=np.repeat(np.array([[(x, y - L * d, z)] for d, q, a in pr]), n + 1, 1), vc=vc)


def blade_ant(b, key, p, h=.22, c=.2, up=1):
    if b.lod < 2: b.wing(key, [(0, 0, c, .02), (h, -c * .5, c * .55, .012)], O=p, S=(0, 0, up), N=(1, 0, 0), nc=(3, 2), caps=(False, True))


# ================================================================ FIGHTER
FUS = [(7.30, 0, 1.86, .015, .015, .015, 2, 2), (7.15, 0, 1.86, .078, .072, .078, 2, 2), (6.8, 0, 1.865, .17, .16, .17, 2, 2), (6.2, 0, 1.88, .29, .28, .29, 2, 2), (5.4, 0, 1.90, .43, .42, .42, 2.05, 2.1),
       (4.6, 0, 1.93, .55, .53, .51, 2.15, 2.3), (3.6, 0, 1.96, .65, .62, .57, 2.2, 2.5), (2.6, 0, 1.98, .74, .74, .62, 2.2, 2.8), (1.6, 0, 1.98, .88, .86, .68, 2.2, 3.2), (.4, 0, 1.96, 1.10, .82, .72, 2.3, 3.6),
       (-1.0, 0, 1.94, 1.28, .72, .74, 2.6, 4), (-2.6, 0, 1.93, 1.34, .62, .72, 3, 4), (-4.2, 0, 1.93, 1.28, .54, .62, 3, 3.6), (-5.4, 0, 1.94, 1.18, .46, .50, 3, 3), (-6.15, 0, 1.95, 1.08, .40, .42, 3, 3)]
CNP = [(4.78, 0, 2.36, .10, .06, .1, 2, 2), (4.55, 0, 2.36, .27, .21, .1, 2, 2), (4.2, 0, 2.35, .40, .42, .1, 2, 2), (3.7, 0, 2.35, .485, .64, .1, 2.05, 2), (3.0, 0, 2.35, .52, .775, .1, 2.1, 2), (2.3, 0, 2.35, .52, .74, .1, 2.1, 2), (1.7, 0, 2.35, .48, .60, .1, 2.1, 2), (1.0, 0, 2.35, .38, .43, .1, 2.1, 2)]
WNG = [(.45, 3.95, 7.95, .10), (.62, 3.45, 7.45, .20), (.85, 2.75, 6.75, .23), (1.1, 1.75, 5.75, .235), (1.35, .85, 4.85, .235), (1.6, .3, 4.3, .225), (4.3, -2.2, 1.8, .085), (4.74, -2.6, 1.4, .06)]
FIN = [(0, -3.0, 3.35, .17), (.35, -3.35, 2.98, .15), (2.35, -5.0, 1.42, .065), (2.5, -5.2, 1.18, .03)]


def fighter(b):
    q = b.lod; b.swatch('rubber', 'dark', 'galv', 'white', 'visor')
    sp = dict(a=[5.9, 4.6, 3.3, 1.9, .5, -.9, -2.3, -3.6, -4.9, -5.7], b=[.0, .11, .19, .28, .38, .5, .62, .72, .81, .89], hatch=.4, w=.009)
    b.loft('fus', FUS, segs=(32, 16, 8), sub=(2, 1, 0), charts=4, spec=sp, surf=lambda y, t: ('radome' if y > 5.9 else 'cockpit' if 2.0 < y < 4.25 and .4 < t < .6 else 'skin'), deform=bay(1.98, 2.0, 4.26, .43) if q < 2 else None, must=(4.27, 4.24, 2.02, 1.99), cap=('dark', None))
    if q < 2: b.lathe('pit', [(7.28, .018), (7.5, .014), (7.62, .006), (7.63, 0)], O=(0, 0, 1.86), segs=(6, 4), surf='steel')
    b.loft('cnp', CNP, segs=(30, 16, 8), sub=(3, 1, 0), charts=1, tr=(.25, .75), surf='glass' if q < 2 else 'sw:visor')
    for i, (y, w) in enumerate(((4.02, .045), (1.95, .06), (1.35, .05))): hoop(b, f'hoop{i}', CNP, y - w, y + w)
    # kanopi esigi, gosterge paneli, HUD
    if q == 0:
        for s in (1, -1):
            with b.side(s): b.pipe('sill', [(.41, 4.5, 2.37), (.5, 3.7, 2.4), (.535, 3, 2.42), (.535, 2.3, 2.42), (.48, 1.6, 2.44)], .028, segs=(6,), surf='skin', caps=False); b.box('cons', (.33, 2.95, 2.2), (.17, 1.2, .3), .02, 'cockpit')
        b.box('coam', (0, 4.0, 2.5), (.66, .5, .16), .05, 'dark', taper=(.6, .6)); b.box('pan', (0, 3.78, 2.32), (.62, .08, .42), .02, 'cockpit')
        for i, x in enumerate((-.19, 0, .19)): b.plate(f'mfd{i}', [(-.075, -.08), (.075, -.08), (.075, .08), (-.075, .08)], (x, 3.735, 2.36 - .05 * (i == 1)), (1, 0, 0), (0, 0, 1), .012, 'screen')
        b.box('hudb', (0, 3.95, 2.6), (.16, .26, .1), .02, 'dark')
        b.plate('hud', [(-.1, 0), (.1, 0), (.085, .2), (-.085, .2)], (0, 3.86, 2.63), (1, 0, 0), (0, -.45, 1), .006, 'glass')
        for x in (-.105, .105): b.pipe(f'hf{x}', [(x, 3.87, 2.6), (x * .86, 3.78, 2.84)], .008, segs=(4,), surf='dark', caps=False)
        pilot(b, 'plt', (0, 3.02, 2.80))
    # hava aliklari ve motor kaburgalari
    INT = [(2.45, 1.115, 1.71, .30, .40, .40, 6, 6), (1.6, 1.12, 1.715, .33, .425, .42, 5.5, 5.5), (.2, 1.10, 1.74, .41, .44, .47, 5, 5), (-1.2, 1.0, 1.78, .45, .42, .50, 4.5, 4.5), (-2.6, .84, 1.84, .44, .36, .5, 4, 4)]
    for s in (1, -1):
        with b.side(s):
            b.loft('int', INT, segs=(24, 12, 8), sub=(2, 1, 0), charts=2, rake=.62, spec=dict(a=[2.2, 1.5, .6, -.4, -1.4], b=[.12, .25, .38, .62, .75, .88], hatch=.5), scale=1.0)
            if q < 2:
                f = INT[0]; e = lambda y, g: (y, f[1], f[2], f[3] - g, f[4] - g, f[5] - g, 6, 6)
                b.loft('lip', [e(2.45, 0), e(2.49, .012), ], segs=(24, 12), sub=(1, 1), charts=2, rake=.62, surf='steel'); b.loft('duc', [(.6, .98, 1.78, .22, .3, .3, 2.4, 2.4), (1.6, 1.06, 1.73, .27, .36, .36, 4, 4), e(2.40, .035), e(2.49, .012)], segs=(24, 12), sub=(1, 1), charts=2, rake=.62, surf='duct', inside=True, cap=('black', None))
                b.box('div', (.8, 1.95, 1.72), (.07, .9, .6), .02, 'skin')
            NAC = [(-1.6, .56, 1.93, .3, .45, .5, 2, 2), (-3.0, .56, 1.95, .52, .60, .70, 2.2, 2.4), (-4.6, .57, 1.95, .54, .575, .62, 2, 2), (-5.9, .57, 1.95, .53, .54, .545, 2, 2), (-6.35, .57, 1.95, .505, .505, .505, 2, 2)]
            b.loft('nac', NAC, segs=(24, 14, 8), sub=(2, 1, 0), charts=2, spec=dict(a=[-3.2, -4.0, -4.9, -5.6, -6.1], b=[.12, .3, .42, .58, .7, .88], hatch=.4))
            b.lathe('noz', [(-7.02, .375), (-6.85, .425), (-6.6, .475), (-6.35, .50), (-6.3, .47)], O=(.57, 0, 1.95), segs=(24, 14, 8), surf='nozzle')
            b.lathe('nzi', [(-6.1, 0), (-6.1, .36), (-6.5, .40), (-6.85, .37), (-7.02, .375)] if q == 0 else [(-6.5, 0), (-6.5, .40), (-7.02, .375)], O=(.57, 0, 1.95), segs=(24, 14, 8), surf='hot' if q == 0 else 'sw:dark', inside=True)
            b.empty('exhaust' if s > 0 else 'exhaust2', (.57, -7.02, 1.95))
            # kanat (LERX dahil), klape, kanatcik
            surfaces(b, 'wng', WNG, .45, 4.74, 1.6, 4.3, -3.32, [1.6, 2.98, 4.3], ['flap', 'aileron'], O=(0, 0, 2.12), team=(4.38, 4.62), nc=(10, 6, 2), pre=(1.27, -1.5),
                     spec=dict(a=[1.35, 2.0, 2.65, 3.3, 3.95], b=[.12, .3, .5, .68], hatch=.35, w=.009))
            # kuyruk bom, yatay stabilize, dikey kuyruk
            b.loft('boom', [(-2.2, 1.18, 1.98, .06, .06, .08, 3, 3), (-3.2, 1.2, 1.98, .15, .17, .2, 3, 3), (-5.0, 1.2, 1.98, .16, .17, .2, 3, 3), (-6.6, 1.2, 1.97, .13, .13, .15, 3, 3), (-7.25, 1.2, 1.97, .05, .05, .06, 3, 3)], segs=(12, 8, 6), sub=(1, 1, 0), charts=2, spec=dict(a=[-3.5, -4.5, -5.5, -6.5], b=[.25, .75], hatch=.2))
            with b.part('elevator' + b.sfx, (1.36, -6.05, 1.95)):
                b.wing('elv', [(1.37, -4.85, 2.35, .11), (3.5, -6.35, 1.22, .05), (3.66, -6.55, 1.0, .025)], O=(0, 0, 1.95), nc=(9, 5, 2), spec=dict(a=[1.9, 2.6, 3.2], b=[.2, .7], hatch=.1))
            cn = math.radians(9); Sf = A3(math.sin(cn), 0, math.cos(cn)); Nf = A3(math.cos(cn), 0, -math.sin(cn))
            surfaces(b, 'fin', FIN, 0, 2.5, .42, 1.95, -5.72, [.42, 1.95], ['rudder'], O=(1.2, 0, 2.10), S=Sf, N=Nf, team=(1.98, 2.34), spec=dict(a=[.42, .95, 1.5, 1.95], b=[.15, .4], hatch=.35), nc=(9, 5, 2))
            # istasyonlar ve fuzeler
            for i, (x, y, z) in enumerate(((2.35, -1.75, 1.60), (3.45, -2.55, 1.66))):
                if q < 2: b.plate(f'pyl{i}', [(.75, 0), (.55, .16), (.5, .42), (-1.0, .42), (-1.15, .1), (-1.0, 0)], (x, y, z + .08), (0, 1, 0), (0, 0, 1), .07, 'skin'); b.box(f'rail{i}', (x, y - .1, z + .1), (.07, 1.9, .07), .015, 'steel')
                with b.xf(T(x, y, z)): aam(b)
            if q < 2: b.box('trail', (4.79, -2.9, 2.12), (.1, 2.5, .09), .025, 'skin', taper=(.4, .4))
            with b.xf(T(4.88, -2.55, 2.12)): aam(b)
            if q < 2:
                b.box('stn', (.62, 5.05, 1.62), (.02, .22, .035), .004, 'steel'); blade_ant(b, 'ant1', (.35, .4, 2.72), .0001 + .16, .2)
                b.box('strb', (1.52, .15, 2.12), (.02, .16, .06), .005, 'lamp')
            # ana inis takimi
            with b.part('gear', (0, 0, 1.3)):
                if q < 2:
                    wheel(b, 'mwh', (1.28, -1.75, .385), .385, .25); b.pipe('mst', [(1.02, -1.55, 1.4), (1.08, -1.72, .8), (1.10, -1.75, .39)], [.085, .075, .06], surf='galv'); b.pipe('mdr', [(1.0, -.75, 1.35), (1.07, -1.65, .75)], .035, segs=(6, 4), surf='galv')
                    b.pipe('max', [(1.08, -1.75, .385), (1.2, -1.75, .385)], .05, segs=(6, 4), surf='galv'); b.plate('mdo', [(-.65, 0), (.55, 0), (.45, -.62), (-.5, -.62)], (1.42, -1.55, 1.32), (0, 1, 0), (.18, 0, 1), .03, 'skin', rim='white')
    with b.part('gear', (0, 0, 1.3)):
        if q < 2:
            for s in (1, -1):
                with b.side(s): wheel(b, 'nwh', (.13, 3.55, .29), .29, .15, segs=(12, 8)); b.plate('ndo', [(-.55, 0), (.6, 0), (.5, -.4), (-.45, -.4)], (.3, 3.75, 1.42), (0, 1, 0), (.1, 0, 1), .025, 'skin', rim='white')
            b.pipe('nst', [(0, 3.75, 1.5), (0, 3.6, .9), (0, 3.55, .29)], [.075, .065, .05], surf='galv'); b.pipe('nax', [(-.13, 3.55, .29), (.13, 3.55, .29)], .04, segs=(6, 4), surf='galv'); b.pipe('ndr', [(0, 2.9, 1.45), (0, 3.6, .85)], .035, segs=(6, 4), surf='galv')
            b.lathe('lnd', [(0, 0), (.0, .07), (.05, .075), (.06, 0)], O=(0, 3.68, 1.0), ax=(0, 1, 0), segs=(10, 6), surf=['dark', 'dark', 'lamp'])
    if q < 2:  # karin tanki, IRST, top yuvasi
        b.loft('tnk', [(1.9, 0, .86, .02, .02, .02, 2, 2), (1.5, 0, .86, .16, .16, .16, 2, 2), (.7, 0, .86, .27, .27, .27, 2, 2), (-1.6, 0, .86, .27, .27, .27, 2, 2), (-2.6, 0, .86, .14, .14, .14, 2, 2), (-3.0, 0, .86, .02, .02, .02, 2, 2)], segs=(16, 9), sub=(1, 1), charts=2, spec=dict(a=[.9, -.4, -1.6], b=[.25, .75], hatch=.2))
        b.plate('tpy', [(.8, 0), (.6, .22), (-1.1, .22), (-1.4, 0)], (0, -.2, 1.09), (0, 1, 0), (0, 0, 1), .08, 'skin')
        b.lathe('irst', [(-.02, .1), (.05, .1), (.12, .08), (.17, .04), (.18, 0)], O=(.18, 4.98, 2.36), ax=(0, .15, 1), segs=(12, 6), surf=['skin', 'lens', 'lens', 'lens'])
        blade_ant(b, 'ant2', (0, -.6, 2.63), .22, .26); blade_ant(b, 'ant3', (0, 2.2, 1.38), .16, .22, up=-1); b.box('spn', (0, -.9, 2.66), (.42, 1.5, .1), .04, 'skin', taper=(.6, .4))
        b.lathe('gun', [(-.1, .05), (.12, .05), (.12, .03), (0, .03), (0, 0)], O=(-.68, 3.05, 2.18), segs=(10, 6), surf=['steel', 'steel', 'black', 'black'])
    burner(b, [(.57, 1.95), (-.57, 1.95)], .36, 3.2, -6.95)
    b.empty('muzzle', (-.68, 3.2, 2.18)); b.empty('cockpit', (0, 3.06, 2.83))


def p_fighter(c, ao):
    c.base(); c.camo(['#7d868d', '#59626b'], under='#a0a8ac', scale=.33, soft=.05, st=(1, .55, 1), seed=2); P = c.P; x, y, z = P.T; ax = abs(x)
    c.panels(line=.45, rivet=.45, var=.05)
    # yurunur alan cizgileri, yazilar
    for s in (1, -1):
        v = (s, 0, 0); c.text('314', (s * .5, 5.15, 1.98), v, (0, 0, 1), .4, col='#2b3136', depth=.4); c.text('KURTARMA', (s * .6, 4.35, 2.12), v, (0, 0, 1), .1, col='#c69a1c', depth=.4)
        c.decal(tri(.2, .025), (s * .6, 3.75, 2.18), v, (0, 0, 1), (.24, .24), col='#b3281e', depth=.4); c.text('FIRLATMA KOLTUĞU', (s * .6, 3.45, 2.12), v, (0, 0, 1), .055, col='#b3281e', depth=.4)
        c.text('HAVA ALIĞI', (s * 1.42, 1.85, 1.98), v, (0, 0, 1), .11, col='#b3281e', depth=.3); c.text('TEHLİKE', (s * 1.42, 1.85, 1.83), v, (0, 0, 1), .11, col='#b3281e', depth=.3)
        c.decal(lambda a, h: ((abs(a) < .05) & (abs(h) < .5)).astype(float), (s * 1.42, 1.35, 1.75), v, (0, 0, 1), (.1, 1), col='#b3281e', depth=.3)
        cn = math.radians(9); n = (s * math.cos(cn), 0, -math.sin(cn)); up = (s * math.sin(cn), 0, math.cos(cn))
        for g in (1, -1):
            nn = tuple(g * v for v in n); c.text('26-0314', (s * 1.33, -4.75, 3.05), nn, up, .32, col='#2b3136', depth=.35)
            c.text('KUZEY FİLO', (s * 1.36, -4.95, 3.48), nn, up, .16, col='#2b3136', depth=.35)
        c.text('BASMA', (s * 3.7, -3.6, 2.15), (0, 0, 1), (0, 1, 0), .13, col='#2b3136', depth=.2); c.text('BASMA', (s * 2.3, -3.62, 2.15), (0, 0, 1), (0, 1, 0), .13, col='#2b3136', depth=.2)
        c.text('JET ÇIKIŞI', (s * 1.0, -5.75, 1.95), v, (0, 0, 1), .08, col='#b3281e', depth=.4)
    walk = c.sel('skin') & (c.N[:, 2] > .6) & (z > 2.0) & (z < 2.35)
    d = np.minimum(abs(ax - 1.72), abs(ax - 2.75)) ; k = walk & (y < -.6) & (y > -2.9) & (d < .012) & (frac(y * 4) < .6); c.mix(k, '#2b3136', .7)
    c.finish(ao, grime=.4, wear=.35)
    # nozul yapraklari, is, isil renk
    k = c.sel('nozzle'); f = frac(c.b * 24); g = k & ((f < .07) | (f > .93)); c.dark(g, .7); c.h[g] -= .008
    f2 = frac(c.b * 24 + .5); c.col[k] *= (1 - .18 * (frac(c.b * 12) < .5) * 1.0)[k][:, None]; heat = sm(-y, 6.4, 7.0) * k; c.mix(heat, '#3b3140', .55); c.mix(sm(-y, 6.85, 7.0) * k, '#8a6a45', .4)
    n = c.noise(2.2, 5, (1, .22, 1)); s = sm(-y, 4.7, 6.4) * sm(1.15 - np.hypot(ax - .57, z - 1.95), 0, .8) * (.45 + .8 * n) * c.sel('skin'); c.dark(s, .62); c.rough += .15 * s
    s = np.exp(-((x + .72) ** 2 + (z - 2.18) ** 2) / .035) * sm(y, .9, 3.0) * (y < 3.3) * (.5 + n) * c.sel('skin'); c.dark(s, .8)
    k = c.sel('duct'); c.dark(k * sm(2.45 - y, .1, 1.6), .85); k = c.sel('hot'); c.mix(k * (y < -6.7), '#4b4038', .5)
    # yag sizintisi (karin)
    st = sm(c.noise(3.2, 8, (1.6, .12, 1.6)), .56, .74) * sm(-c.N[:, 2], .4, .9) * sm(-y, -1, 1.5) * c.sel('skin'); c.mix(st, '#3a3227', .45); c.rough -= .18 * st
    le = c.keys('wng') & (c.b < .012) | c.keys('fin') & (c.b < .015); c.mix(le, '#a4a8a8', .45)
    k = c.sel('screen'); q = (frac(x * 60) < .12) | (frac(z * 60) < .12); c.mix(k & q, '#39c98a', .8)


# ================================================================ BOMBER (yakin hava destek)
BFU = [(7.55, 0, 1.86, .05, .05, .05, 2, 2), (7.35, 0, 1.87, .27, .25, .28, 2, 2), (6.9, 0, 1.90, .44, .42, .46, 2.1, 2.2), (6.1, 0, 1.95, .59, .58, .60, 2.2, 2.4), (5.0, 0, 2.0, .68, .70, .68, 2.3, 2.6), (3.6, 0, 2.02, .73, .80, .72, 2.3, 2.9), (2.0, 0, 2.03, .75, .84, .73, 2.4, 3),
       (0, 0, 2.05, .75, .78, .73, 2.5, 3), (-2, 0, 2.08, .72, .68, .70, 2.6, 3), (-4.0, 0, 2.14, .60, .55, .58, 2.5, 2.8), (-6.0, 0, 2.24, .42, .38, .40, 2.3, 2.4), (-7.3, 0, 2.34, .22, .22, .22, 2.1, 2.1), (-7.75, 0, 2.38, .08, .08, .08, 2, 2)]
BCN = [(5.95, 0, 2.48, .16, .06, .1, 2.2, 2), (5.6, 0, 2.48, .34, .30, .1, 2.6, 2), (5.1, 0, 2.48, .47, .66, .1, 2.6, 2), (4.5, 0, 2.48, .53, .84, .1, 2.4, 2), (3.8, 0, 2.48, .54, .84, .1, 2.3, 2), (3.1, 0, 2.48, .50, .66, .1, 2.2, 2), (2.4, 0, 2.48, .4, .42, .1, 2.2, 2)]


def bomber(b):
    q = b.lod; b.swatch('rubber', 'dark', 'galv', 'visor', at=(0, 1, 1.9))
    b.loft('fus', BFU, segs=(28, 16, 8), sub=(2, 1, 0), charts=4, spec=dict(a=[6.95, 6.2, 5.3, 4.4, 3.3, 2.3, 1.3, .3, -.7, -1.7, -2.7, -3.7, -4.7, -5.7, -6.7], b=[0, .08, .17, .25, .34, .42, .5, .58, .66, .75, .83, .92], hatch=.45),
           surf=lambda y, t: 'cockpit' if 3.2 < y < 5.45 and .4 < t < .6 else 'skin', deform=bay(2.1, 3.2, 5.46, .45) if q < 2 else None, must=(5.47, 5.44, 3.22, 3.19))
    b.loft('cnp', BCN, segs=(28, 14, 8), sub=(2, 1, 0), charts=1, tr=(.25, .75), surf='glass' if q < 2 else 'sw:visor')
    for i, (y, w) in enumerate(((5.05, .05), (3.95, .035), (3.0, .06))): hoop(b, f'hoop{i}', BCN, y - w, y + w)
    if q == 0:
        for s in (1, -1):
            with b.side(s):
                b.pipe('sill', [(.35, 5.6, 2.5), (.49, 5.1, 2.53), (.55, 4.5, 2.56), (.56, 3.8, 2.56), (.5, 3.0, 2.56)], .03, segs=(6,), surf='skin', caps=False); b.pipe('wsf', [(.17, 5.82, 2.6), (.25, 5.35, 3.0), (.3, 5.05, 3.17)], .022, segs=(5,), surf='skin', caps=False)
                b.box('cons', (.35, 4.1, 2.32), (.17, 1.3, .3), .02, 'cockpit')
        b.box('coam', (0, 5.2, 2.62), (.72, .5, .16), .05, 'dark', taper=(.6, .6)); b.box('pan', (0, 4.96, 2.45), (.68, .08, .44), .02, 'cockpit')
        for i, x in enumerate((-.2, .02, .22)): b.plate(f'mfd{i}', [(-.08, -.08), (.08, -.08), (.08, .08), (-.08, .08)], (x, 4.915, 2.48), (1, 0, 0), (0, 0, 1), .012, 'screen')
        b.box('hudb', (0, 5.12, 2.73), (.18, .28, .1), .02, 'dark'); b.plate('hud', [(-.1, 0), (.1, 0), (.085, .2), (-.085, .2)], (0, 5.05, 2.76), (1, 0, 0), (0, -.45, 1), .006, 'glass')
        pilot(b, 'plt', (0, 4.2, 2.96))
    # burun topu
    b.lathe('gsh', [(6.5, 0), (6.5, .2), (7.45, .16), (7.62, .13), (7.62, 0)], O=(0, 0, 1.55), segs=(14, 8, 5), surf=['skin', 'skin', 'steel', 'black'])
    if q == 0:
        for i in range(7):
            a = 2 * math.pi * i / 7; b.lathe('gbr', [(0, .02), (.42, .02), (.42, .011), (.3, .011), (.3, 0)], O=(.075 * math.cos(a), 7.58, 1.55 + .075 * math.sin(a)), segs=(7,), surf=['steel', 'steel', 'black', 'black'], share=True, scale=1.2)
        b.lathe('grg', [(-.02, .1), (-.02, .108), (.03, .108), (.03, .1)], O=(0, 7.86, 1.55), segs=(12,), surf='dark')
    elif q == 1: b.lathe('gbx', [(0, .09), (.42, .09), (.42, 0)], O=(0, 7.58, 1.55), segs=(8, 7), surf='sw:dark')
    b.empty('muzzle', (0, 8.05, 1.55)); b.empty('cockpit', (0, 4.24, 2.99))
    WC = [(.5, 1.85, 3.15, .50), (.8, 1.75, 3.05, .43), (2.75, 1.7, 3.0, .40)]
    d = math.radians(6); So = A3(math.cos(d), 0, math.sin(d)); No = A3(-math.sin(d), 0, math.cos(d)); WO = [(0, 1.7, 3.0, .40), (5.15, .78, 2.08, .24), (5.45, .60, 1.85, .14)]
    for s in (1, -1):
        with b.side(s):
            surfaces(b, 'wci', WC, .5, 2.75, .85, 2.74, -.62, [.85, 2.74], ['flap'], O=(0, 0, 1.62), camber=.02, spec=dict(a=[1.5, 2.2], b=[.1, .3, .5], hatch=.3))
            surfaces(b, 'wou', WO, 0, 5.45, .02, 4.75, -.62, [2.35, 4.75], ['aileron'], O=(2.75, 0, 1.62), S=So, N=No, camber=.02, team=(4.82, 5.12), spec=dict(a=[.8, 1.6, 2.4, 3.2, 4.0, 4.75], b=[.1, .3, .5], hatch=.35))
            # klapenin dis parcasi sabit kanat olarak
            b.wing('wof', cutsec(WO, .03, 2.34), y0=-.62, O=(2.75, 0, 1.62), S=So, N=No, camber=.02, nc=(4, 2, 1), spec=dict(a=[.8, 1.6], b=[], hatch=0))
            wp = A3(2.75, 0, 1.62) + So * 5.45
            b.wing('wlt', [(0, .60, 1.85, .14), (.25, .40, 1.6, .12), (.7, -.1, 1.05, .03)], O=wp, S=unit((.55, 0, 1)), N=unit((-1, 0, .55)), nc=(8, 4, 2), caps=(False, True), spec=dict(a=[.3], b=[.6], hatch=0))
            # tekerlek yuvasi
            b.loft('pod', [(2.75, 2.62, 1.38, .04, .04, .04, 2, 2), (2.4, 2.62, 1.36, .19, .17, .2, 2.2, 2.2), (1.4, 2.62, 1.34, .29, .24, .30, 2.4, 2.4), (-.4, 2.62, 1.36, .28, .22, .27, 2.4, 2.4), (-1.9, 2.62, 1.48, .12, .12, .12, 2, 2), (-2.25, 2.62, 1.52, .03, .03, .03, 2, 2)], segs=(14, 8, 6), sub=(2, 1, 0), charts=2, spec=dict(a=[2.2, 1.2, .2, -.8], b=[.12, .38, .62, .88], hatch=.3))
            with b.part('gear', (0, 0, 1.2)):
                if q < 2: wheel(b, 'mwh', (2.62, .55, .47), .47, .32); b.pipe('mst', [(2.88, .75, 1.35), (2.88, .6, .85), (2.88, .55, .47)], [.085, .075, .06], surf='galv'); b.pipe('mst2', [(2.62, .55, .47), (2.9, .55, .47)], .05, segs=(7, 4), surf='galv'); b.pipe('mdr', [(2.88, 1.6, 1.25), (2.88, .68, .8)], .035, segs=(6, 4), surf='galv')
            # motorlar
            N0 = (1.42, 0, 3.12)
            b.loft('nac', [(-1.0, 1.42, 3.12, .60, .60, .60, 2, 2), (-1.25, 1.42, 3.12, .69, .69, .69, 2, 2), (-2.2, 1.42, 3.12, .73, .73, .73, 2, 2), (-3.4, 1.42, 3.11, .68, .68, .68, 2, 2), (-4.4, 1.42, 3.10, .56, .56, .56, 2, 2), (-4.75, 1.42, 3.1, .51, .51, .51, 2, 2)], segs=(22, 14, 8), sub=(2, 1, 0), charts=2, spec=dict(a=[-1.35, -2.1, -2.9, -3.7, -4.45], b=[.1, .25, .4, .6, .75, .9], hatch=.35), surf=lambda y, t: 'steel' if y > -1.12 else 'skin')
            b.lathe('nin', [(-1.0, .60), (-1.15, .555), (-1.75, .545), (-1.75, .0)], O=N0, segs=(26, 14, 8), surf=['steel', 'duct', 'dark'], inside=True)
            if q == 0:
                b.lathe('spn', [(-1.74, .17), (-1.6, .13), (-1.45, .05), (-1.42, 0)], O=N0, segs=(14,), surf='galv')
                for i in range(15):
                    a = 2 * math.pi * i / 15; e = A3(math.cos(a), 0, math.sin(a)); t = A3(-math.sin(a), 0, math.cos(a)); P = np.array([[e * r + t * w * m + A3(0, -1.70 + g * w * .7, 0) + A3(*N0) for m, g in ((-1, -1), (1, 1))] for r, w in ((.13, .035), (.34, .055), (.54, .06))])
                    b.add('fan', P, grid_faces(3, 2), [(0, 0), (.1, 0), (0, .2), (.1, .2), (0, .4), (.1, .4)], None, 'steel', ref=A3(0, 1, 0), share=True)
            b.lathe('nex', [(-4.75, .51), (-4.72, .47), (-4.6, .36)], O=N0, segs=(22, 12, 7), surf='hot', inside=True)
            b.lathe('nec', [(-5.4, .29), (-5.1, .36), (-4.6, .40)], O=N0, segs=(22, 12, 7), surf='nozzle')
            b.lathe('nei', [(-4.9, 0), (-4.9, .3), (-5.4, .29)], O=N0, segs=(22, 12, 7), surf='hot', inside=True)
            if q == 0: b.lathe('nct', [(-5.75, 0), (-5.6, .07), (-5.2, .15), (-4.9, .18)], O=N0, segs=(14,), surf='nozzle')
            b.empty('exhaust' if s > 0 else 'exhaust2', (1.42, -5.4, 3.12))
            b.wing('npy', [(0, -1.7, 2.9, .24), (.75, -1.6, 2.9, .24)], O=(.35, 0, 2.60), S=unit((.8, 0, .42)), N=unit((-.42, 0, .8)), nc=(6, 3, 1), caps=(False, False), spec=dict(a=[], b=[.5], hatch=.3))
            # kuyruk
            surfaces(b, 'hst', [(.1, -5.55, 1.75, .19), (2.72, -5.75, 1.55, .15)], .1, 2.72, .42, 2.71, -6.72, [.42, 2.71], ['elevator'], O=(0, 0, 2.45), spec=dict(a=[.9, 1.6, 2.2], b=[.15, .4], hatch=.25))
            surfaces(b, 'fin', [(-.42, -5.75, 1.45, .06), (-.25, -5.5, 1.85, .14), (.1, -5.3, 2.15, .16), (1.95, -5.95, 1.62, .10), (2.12, -6.15, 1.35, .04)], -.42, 2.12, -.05, 1.5, -6.95, [-.05, 1.5], ['rudder'], O=(2.78, 0, 2.45), S=(0, 0, 1), N=(1, 0, 0), team=(1.52, 1.9), spec=dict(a=[.5, 1.05, 1.5], b=[.15, .45], hatch=.3))
            # silah istasyonlari: 3 bomba, 1 havadan yere fuze, 1 hava-hava
            for i, x in enumerate((1.45, 3.75, 4.75, 5.75, 6.75)):
                zw = 1.62 + max(0, x - 2.75) * math.tan(d); y = .55 - max(0, x - 2.75) * .12; zz = zw - .60
                if q < 2: b.plate(f'pyl{i}', [(.95, .12), (.8, .32), (.75, .55), (-.85, .55), (-1.0, .2), (-.85, .1)], (x, y, zz + .02), (0, 1, 0), (0, 0, 1), .085, 'skin')
                with b.xf(T(x, y, zz)):
                    if i in (0, 1, 3):
                        with b.xf(T(0, 0, -.02)): dumb(b)
                    elif i == 2: aam(b, 'agm', L=2.4, r=.14, scale=.7)
                    else: aam(b, L=2.8)
            if q < 2: blade_ant(b, 'ant1', (.1, -2.2, 2.75), .25, .3); b.box('chf', (.62, -4.2, 1.75), (.14, .7, .2), .02, 'dark')
    with b.part('gear', (0, 0, 1.2)):
        if q < 2: wheel(b, 'nwh', (.0, 5.55, .36), .36, .2); b.pipe('nst', [(.2, 5.6, 1.45), (.2, 5.58, .9), (.2, 5.55, .36)], [.07, .06, .05], surf='galv'); b.pipe('nax', [(-.02, 5.55, .36), (.22, 5.55, .36)], .04, segs=(6, 4), surf='galv'); b.pipe('ndr', [(.2, 4.8, 1.4), (.2, 5.55, .85)], .033, segs=(6, 4), surf='galv'); b.plate('ndo', [(-.7, 0), (.6, 0), (.5, -.35), (-.6, -.35)], (-.32, 5.4, 1.36), (0, 1, 0), (-.15, 0, 1), .025, 'skin', rim='galv')
    if q < 2:
        blade_ant(b, 'ant2', (0, 1.6, 2.84), .24, .3); blade_ant(b, 'ant3', (0, 3.0, 1.33), .18, .25, up=-1); b.pipe('pit', [(.0, 7.2, 1.98), (0, 7.75, 2.02)], .012, segs=(5, 3), surf='steel'); b.lathe('tlt', [(-.02, .05), (.04, .04), (.06, 0)], O=(0, -7.72, 2.38), ax=(0, -1, 0), segs=(8, 5), surf='lamp')
        with b.xf(T(-.85, 5.2, 1.3)): b.lathe('tgp', [(-1.0, .03), (-.9, .1), (.55, .12), (.62, .12), (.75, .09), (.8, 0)], segs=(14, 7), surf=['dark', 'skin', 'steel', 'lens', 'lens'], spec=dict(a=[0], b=[], hatch=0)); b.box('tgb', (.12, 0, .15), (.12, .7, .16), .02, 'skin')
    burner(b, [(1.42, 3.12), (-1.42, 3.12)], .27, 1.3, -5.35)


def p_bomber(c, ao):
    c.base(); c.camo(['#59624a', '#3d4637', '#6b6a58'], under='#8b918c', scale=.26, soft=.03, st=(1, .7, 1), seed=5, under_z=-.45); x, y, z = c.P.T; ax = abs(x)
    c.panels(line=.55, rivet=.65, var=.06)
    k = c.keys('agm'); c.mix(k & c.sel('white'), '#4b5140'); c.mix(k & c.sel('white') & (abs(c.a - .55) < .03), '#c69a1c')
    for s in (1, -1):
        v = (s, 0, 0); c.text('071', (s * .62, 6.05, 2.12), v, (0, 0, 1), .38, col='#c3c7b2', depth=.4); c.text('KURTARMA', (s * .7, 5.2, 2.38), v, (0, 0, 1), .08, col='#d2a419', depth=.4); c.decal(tri(.22, .028), (s * .7, 4.55, 2.4), v, (0, 0, 1), (.26, .26), col='#b3281e', depth=.4)
        for g in (1, -1): c.text('26-0071', (s * 2.78, -6.2, 3.35), (g, 0, 0), (0, 0, 1), .3, col='#c3c7b2', depth=.2); c.text('ŞAHİN FİLO', (s * 2.78, -6.25, 3.72), (g, 0, 0), (0, 0, 1), .15, col='#c3c7b2', depth=.2)
        c.text('TEHLİKE  FAN', (s * 2.15, -1.6, 3.2), v, (0, 0, 1), .11, col='#c33225', depth=.4); c.text('BASMA', (s * 4.4, -.85, 1.85), (0, 0, 1), (0, 1, 0), .14, col='#d2a419', depth=.35); c.text('BASMA', (s * 1.8, -.88, 1.7), (0, 0, 1), (0, 1, 0), .14, col='#d2a419', depth=.35)
        c.text('YAKIT', (s * .75, 1.8, 2.15), v, (0, 0, 1), .1, col='#d2a419', depth=.3); c.text('BESLE BENİ', (s * .5, 6.95, 1.75), v, (0, 0, 1), .1, col='#d9d5c4', depth=.4) if s > 0 else None
    # burun: kopekbaligi agzi
    r = c.keys('fus') & (y > 6.35); mouth = lambda t: 1.72 + .16 * sm(t, 6.4, 7.1)
    zc = 1.74 + (6.9 - y) * .10; hgt = .17 * sm(y, 6.3, 6.9); d = z - zc; m = r & (abs(d) < hgt); c.mix(m, '#7d1f19'); tooth = r & (abs(d) < hgt) & (abs(d) > hgt - .11 * (1 - abs(frac(y / .13) - .5) * 2)); c.mix(tooth, '#e4e1d6'); c.mix(r & (abs(abs(d) - hgt) < .014) & (hgt > .02), '#15171a')
    for s in (1, -1): c.decal(disc(.085), (s * .5, 6.62, 2.13), (s, .25, 0), (0, 0, 1), (.2, .2), col='#e4e1d6', depth=.35); c.decal(disc(.045), (s * .5, 6.64, 2.12), (s, .25, 0), (0, 0, 1), (.2, .2), col='#15171a', depth=.35)
    c.finish(ao, grime=.45, wear=.6); n = c.noise(2, 5, (1, .2, 1))
    s = np.exp(-(x ** 2 + (z - 1.5) ** 2) / .16) * sm(y, 3.5, 7.0) * (.5 + n) * c.sel('skin'); c.dark(s, .7)
    e = np.hypot(ax - 1.42, z - 3.1); s = c.keys('nac') * sm(-y, 3.7, 4.8) * (.5 + n); c.dark(s, .7); s = c.keys('fin') * np.exp(-((z - 3.1) / .7) ** 2) * (ax < 2.8) * .5 * (.4 + n); c.dark(s, .5)
    k = c.sel('nozzle', 'hot'); c.mix(k * sm(-y, 5.1, 5.4), '#6e5846', .5); k = c.sel('dark') & c.keys('nin'); c.dark(k, .5)
    st = sm(c.noise(3.2, 8, (1.6, .12, 1.6)), .56, .72) * c.sel('skin') * (sm(-c.N[:, 2], .3, .9) + .6 * c.keys('nac') * (z < 3)); c.mix(np.clip(st, 0, 1), '#2b251d', .5); c.rough -= .18 * st
    le = (c.keys('wci') | c.keys('wou') | c.keys('fin') | c.keys('hst')) & (c.b < .014); c.mix(le, '#8f9291', .5); k = c.sel('screen'); q = (frac(x * 60) < .12) | (frac(z * 60) < .12); c.mix(k & q, '#39c98a', .8)


# ================================================================ CARGO
CFU = [(15.0, 0, 2.55, .06, .06, .06, 2, 2), (14.75, 0, 2.58, .55, .5, .6, 2, 2), (14.2, 0, 2.68, 1.05, 1.0, 1.15, 2, 2.1), (13.2, 0, 2.85, 1.55, 1.65, 1.6, 2, 2.2), (12.2, 0, 2.98, 1.85, 2.0, 1.85, 2.1, 2.3), (10.8, 0, 3.05, 2.05, 2.1, 2.0, 2.1, 2.5), (8, 0, 3.08, 2.12, 2.12, 2.08, 2.1, 2.6), (0, 0, 3.08, 2.12, 2.12, 2.08, 2.1, 2.6), (-4.8, 0, 3.08, 2.12, 2.12, 2.08, 2.1, 2.6),
       (-7.0, 0, 3.25, 2.05, 1.95, 1.82, 2.1, 2.5), (-9.5, 0, 3.72, 1.72, 1.5, 1.45, 2.1, 2.3), (-12, 0, 4.2, 1.2, 1.05, 1.0, 2, 2.1), (-14.2, 0, 4.55, .55, .55, .5, 2, 2), (-14.9, 0, 4.65, .12, .12, .12, 2, 2)]


def prop(b, i, c, R=2.0, nb=6):
    with b.part(f'prop_{i}', c):
        q = b.lod
        b.lathe('sp', [(-.12, .3), (.1, .3), (.35, .24), (.55, .13), (.65, 0)], O=c, segs=(14, 8, 5), surf='steel', share=True)
        if q == 2:
            return
        for j in range(nb):
            a = 2 * math.pi * j / nb; e = A3(math.cos(a), 0, math.sin(a)); t = A3(-math.sin(a), 0, math.cos(a)); n = 7 if q == 0 else 3; F = []; Bk = []
            for k in range(n):
                f = k / (n - 1); r = .25 + (R - .25) * f; w = (.09 + .11 * math.sin(math.pi * min(1, f * 1.15) * .85)) * (1 if f < .95 else .72); p = math.radians(64 - 40 * f); u = t * math.cos(p) + A3(0, 1, 0) * math.sin(p); nn = np.cross(e, u) * -1; m = e * r - t * .16 * f * f + np.asarray(c)
                h = .03 * (1 - f) + .008; F.append([m + u * w, m + nn * h + u * w * .2, m - u * w]); Bk.append([m + u * w, m - nn * h * .3, m - u * w])
            uv = np.stack([np.tile([-.2, 0, .2], (n, 1)), np.tile(np.linspace(0, R - .25, n)[:, None], (1, 3))], -1); F, Bk = np.array(F), np.array(Bk); r0 = np.cross(e, F[0, 0] - F[0, 2]); r0 = r0 * np.sign(np.dot(F[n // 2, 1] - (F[n // 2, 0] + F[n // 2, 2]) / 2, r0) or 1)
            b.add('bf', F, grid_faces(n, 3), uv, uv, 'dark', None, .8, ref=r0, share=True); b.add('bb', Bk, grid_faces(n, 3), uv, uv, 'dark', None, .5, ref=-r0, share=True)


def cargo(b):
    q = b.lod; b.swatch('rubber', 'dark', 'galv', at=(0, 1, 5.05)); ry = (-10.2, -5.0); rt = .115
    ramp = lambda y, t: ry[0] < y < ry[1] and (t < rt or t > 1 - rt); segs = (36, 18, 10)
    sp = dict(a=[14.2, 13.2, 12.0, 10.5, 9, 7.5, 6, 4.5, 3, 1.5, 0, -1.5, -3, -4.5, -6, -7.5, -9, -10.5, -12, -13.3], b=[0, .08, .16, .25, .33, .41, .5, .59, .67, .75, .84, .92], hatch=.3, w=.02, rv=.16, ro=.06)
    b.loft('fus', CFU, segs=segs, sub=(2, 1, 0), charts=4, spec=sp, must=ry, surf=lambda y, t: None if ramp(y, t) and q < 2 else 'skin')
    if q < 2:
        inner = [(k[0], k[1], k[2], k[3] - .12, k[4] - .12, k[5] - .14, k[6], k[7]) for k in CFU if -13 < k[0] < 9]
        with b.part('ramp', (0, ry[1], 1.06)):
            RK = np.array(sorted(CFU)); r = [tuple([y, *v]) for y, v in zip(np.linspace(*ry, 5), pchip(RK[:, 0], RK[:, 1:], np.linspace(*ry, 5)))]
            b.loft('rmp', r, segs=segs, sub=(1, 1), charts=1, tr=(-rt, rt), spec=dict(a=[-6, -7, -8, -9], b=[0], hatch=0, w=.02, rv=.16, ro=.06)); r2 = [(k[0], k[1], k[2] + .07, *k[3:]) for k in r]; b.loft('rmi', r2, segs=segs, sub=(1, 1), charts=1, tr=(-rt, rt), surf='dark', inside=True)
        b.loft('hold', inner, segs=(20, 12), sub=(1, 1), charts=2, surf='cockpit', inside=True, cap=(None, 'cockpit'), scale=.35)
    WC = [(0, 2.6, 4.9, .82), (6.0, 2.6, 4.9, .75), (17.3, .75, 2.75, .30), (17.95, .35, 2.0, .10)]; d = math.radians(1.5); S = A3(math.cos(d), 0, math.sin(d)); N = A3(-math.sin(d), 0, math.cos(d))
    b.loft('wbx', [(3.4, 0, 5.05, .3, .1, .3, 2.5, 2), (2.6, 0, 5.05, 1.3, .42, .4, 2.6, 2), (.5, 0, 5.05, 1.6, .55, .4, 2.6, 2), (-2.2, 0, 5.05, 1.2, .35, .4, 2.6, 2), (-3.4, 0, 5.0, .3, .1, .3, 2.5, 2)], segs=(24, 12, 8), sub=(2, 1, 0), charts=1, tr=(.25, .75), spec=dict(a=[2, .8, -.6, -1.8], b=[.5], hatch=.3, w=.02, rv=.16, ro=.06))
    for s in (1, -1):
        with b.side(s):
            yh = -1.15; W2 = [(0, 2.6, 4.75, .82), (6.0, 2.6, 4.75, .75), (17.3, .85, 2.95, .30), (17.95, .35, 2.2, .10)]
            surfaces(b, 'wng', W2, 0, 17.95, 2.3, 17.0, yh, [2.3, 10.6, 17.0], ['flap', 'aileron'], O=(0, 0, 5.12), S=S, N=N, camber=.025, team=(17.05, 17.32), nose=.05,
                     spec=dict(a=[1.5, 3, 4.5, 6, 7.5, 9, 10.6, 12, 13.5, 15, 16.2], b=[.1, .3, .55], hatch=.3, w=.02, rv=.16, ro=.06), cspec=dict(a=[4, 6, 8, 12.5, 14.5], b=[], hatch=0, w=.02, rv=.16, ro=.05))
            for i, x in enumerate((5.4, 10.6)):
                z = 4.86 + x * math.tan(d); y = 4.65 - .75 * i; c = (x, y, z); L = y - 4.65
                b.loft(f'nac{i}', [(4.6 + L, x, z, .34, .34, .34, 2, 2), (4.2 + L, x, z - .03, .50, .47, .60, 2, 2), (3.2 + L, x, z - .02, .56, .53, .72, 2.1, 2.2), (1.6 + L, x, z, .55, .5, .66, 2.2, 2.2), (-.4 + L, x, z, .42, .34, .46, 2.1, 2.1), (-2.2 + L, x, z - .02, .12, .1, .14, 2, 2)], segs=(20, 12, 7), sub=(2, 1, 0), charts=2, spec=dict(a=[4.0 + L, 3.0 + L, 2 + L, .8 + L], b=[.1, .25, .5, .75, .9], hatch=.3, w=.018, rv=.14, ro=.05), cap=(None, 'dark'))
                if q < 2: b.loft(f'scp{i}', [(3.6 + L, x, z - .62, .2, .12, .16, 3, 3), (4.32 + L, x, z - .60, .24, .12, .17, 3, 3)], segs=(12, 8), sub=(1, 1), charts=1, surf='skin', cap=(None, 'black')); b.pipe(f'exh{i}', [(x + .5, 1.9 + L, z - .1), (x + .62, 1.2 + L, z - .14)], .15, segs=(10, 6), surf='nozzle')
                with b.xf(np.eye(4)): prop(b, {(1, 0): 3, (1, 1): 4, (-1, 0): 2, (-1, 1): 1}[(s, i)], c)
            if q < 2:  # dis yakit tanki
                b.loft('tnk', [(3.4, 8.0, 4.25, .03, .03, .03, 2, 2), (2.7, 8.0, 4.25, .32, .32, .32, 2, 2), (1.2, 8.0, 4.25, .42, .42, .42, 2, 2), (-1.2, 8.0, 4.25, .4, .4, .4, 2, 2), (-3.0, 8.0, 4.25, .04, .04, .04, 2, 2)], segs=(14, 8), sub=(1, 1), charts=2, spec=dict(a=[2, 0, -1.5], b=[], hatch=.0, w=.02, rv=.16, ro=.06)); b.plate('tpy', [(1.5, 0), (1.2, .75), (-1.6, .75), (-1.8, 0)], (8.0, .3, 4.6), (0, 1, 0), (0, 0, 1), .14, 'skin')
            # yan govde yuvasi + ana tekerler
            b.loft('spo', [(4.6, 2.05, 1.75, .06, .1, .1, 2, 2), (3.8, 2.15, 1.7, .35, .5, .45, 2.4, 2.6), (2.0, 2.2, 1.65, .5, .72, .62, 2.6, 3), (-2.4, 2.2, 1.65, .5, .72, .62, 2.6, 3), (-4.0, 2.1, 1.75, .3, .45, .4, 2.4, 2.6), (-4.8, 2.0, 1.8, .06, .1, .1, 2, 2)], segs=(16, 10, 6), sub=(2, 1, 0), charts=2, spec=dict(a=[3, 1.8, .5, -.8, -2.1, -3.2], b=[.25, .5], hatch=.3, w=.018, rv=.15, ro=.05))
            with b.part('gear', (0, 0, 1.3)):
                if q < 2:
                    for y in (.95, -.65): wheel(b, 'mwh', (2.2, y, .66), .66, .5, segs=(18, 10), share=True); b.pipe(f'mst{y}', [(1.85, y, 1.4), (1.85, y, .66)], .09, segs=(7, 4), surf='galv')
                    wheel(b, 'nwh', (.24, 11.0, .5), .5, .3, segs=(16, 9))
            d2 = math.radians(4); surfaces(b, 'hst', [(0, -10.9, 3.5, .42), (7.1, -12.4, 1.95, .2), (7.4, -12.7, 1.5, .08)], 0, 7.4, 1.4, 7.0, -13.4, [1.4, 7.0], ['elevator'], O=(0, 0, 4.72), spec=dict(a=[1.4, 2.8, 4.2, 5.6], b=[.12, .4], hatch=.2, w=.018, rv=.15, ro=.05), nose=.04, cspec=dict(a=[3, 5], b=[], hatch=0, w=.018, rv=.15, ro=.05))
            if q < 2: b.box('drs', (2.08, 9.9, 2.35), (.03, .95, 1.9), .01, 'skin'); blade_ant(b, 'ant', (.4, 6, 5.15), .4, .4)
    surfaces(b, 'fin', [(0, -8.2, 6.2, .5), (.5, -9.4, 5.0, .48), (1.0, -10.0, 4.42, .45), (5.3, -12.35, 2.35, .24), (5.6, -12.7, 1.8, .08)], 0, 5.6, 1.0, 5.0, -13.35, [1.0, 5.0], ['rudder'], O=(0, 0, 4.85), S=(0, 0, 1), N=(1, 0, 0), team=(5.02, 5.31), spec=dict(a=[1, 2, 3, 4, 5], b=[.12, .4], hatch=.2, w=.018, rv=.15, ro=.05), nose=.04, cspec=dict(a=[2, 3, 4], b=[], hatch=0, w=.018, rv=.15, ro=.05))
    with b.part('gear', (0, 0, 1.3)):
        if q < 2: b.pipe('nst', [(0, 11.2, 1.6), (0, 11.0, .5)], .09, surf='galv'); b.pipe('nax', [(-.24, 11, .5), (.24, 11, .5)], .06, segs=(6, 4), surf='galv')
    if q < 2: b.lathe('rad', [(-.1, .4), (.12, .38), (.3, .25), (.36, 0)], O=(0, 6.5, 5.1), ax=(0, 0, 1), segs=(16, 8), surf='radome')
    b.empty('cockpit', (0, 12.6, 4.35)); b.empty('exhaust', (0, -14.9, 4.65))


def p_cargo(c, ao):
    c.base(); c.camo(['#737a78', '#5d6563'], under='#8f9796', scale=.12, soft=.06, seed=9, st=(1, .6, 1)); x, y, z = c.P.T; ax = abs(x); N = c.N
    c.panels(line=.45, rivet=.35, var=.05); f = c.keys('fus')
    c.mix(f * (y > 13.75), '#33373a', .9)
    # kokpit camlari: iki sira
    def win(m, d): c.mix(m, '#0c1217'); c.rough[m] = .07; c.metal[m] = .25; c.h[m] -= d
    a = np.degrees(np.arctan2(ax, y - 11.2)); row = f & (z > 3.98) & (z < 4.52) & (y > 11.9) & (y < 13.6); fr = frac((a + 1) / 13.0); win(row & (fr > .08) & (fr < .92) & (a < 66) & (z > 4.04) & (z < 4.46), .003)
    row = f & (z > 3.45) & (z < 3.84) & (y > 12.3) & (a < 52); fr = frac((a + 1) / 13.0); win(row & (fr > .1) & (fr < .9) & (z > 3.5) & (z < 3.8), .003)
    for s in (1, -1):
        v = (s, 0, 0)
        for yy in (7.6, 5.2, -3.4): c.decal(disc(.2), (s * 2.1, yy, 3.6), v, (0, 0, 1), (.5, .5), col='#0c1217', alpha=1, rough=.08, depth=.4); c.decal(disc(.25, .2), (s * 2.1, yy, 3.6), v, (0, 0, 1), (.6, .6), col='#3c4242', depth=.4)
        c.decal(frame(1.0, 1.95, .05), (s * 2.1, 9.9, 2.35), v, (0, 0, 1), (1.1, 2), col='#c69a1c', depth=.5); c.text('HAVA KUVVETLERİ', (s * 2.1, 2.2, 4.0), v, (0, 0, 1), .52, col='#23292b', depth=.6); c.text('İKMAL', (s * 2.1, 9.9, 2.9), v, (0, 0, 1), .2, col='#23292b', depth=.6)
        c.text('26-0540', (s * .2, -12.0, 7.4), v, (0, 0, 1), .5, col='#23292b', depth=.5); c.decal(lambda p, q: ((abs(p) < .06)).astype(float), (s * 2.0, 5.0, 3.0), v, (0, 0, 1), (.12, 3.4), col='#b3281e', depth=.9)
        c.text('PERVANE', (s * 2.1, 4.35, 2.9), v, (0, 0, 1), .2, col='#b3281e', depth=.6); c.text('54', (s * 1.6, 12.9, 2.6), (s, .3, 0), (0, 0, 1), .6, col='#c9ccc8', depth=.7)
    k = c.keys('bf') | c.keys('bb'); c.mix(k & (c.b > 1.6), '#d2a419', .95); c.mix(k & (c.b > 1.52) & (c.b < 1.58), '#d9d9d2', .9)
    c.finish(ao, grime=.4, wear=.3, gs=.5); n = c.noise(1, 5, (1, .2, 1)); s = np.zeros(len(x))
    for xx in (5.4, 10.6): s += np.exp(-((ax - xx - .55) / .35) ** 2) * sm(-y, -2.2, 0) * (.4 + n)
    c.dark(np.clip(s, 0, 1) * (c.keys('wng') | c.keys('nac')) * (N[:, 2] < .5), .6)
    st = sm(c.noise(1.6, 8, (1.6, .1, 1.6)), .55, .72) * sm(-N[:, 2], .1, .8) * c.sel('skin'); c.mix(st, '#352f27', .4); le = (c.keys('wng') | c.keys('hst') | c.keys('fin')) & (c.b < .015); c.mix(le, '#24282a', .6)


MODELS = {
    'fighter': dict(build=fighter, paint=p_fighter, ao_dist=1.0),
    'bomber': dict(build=bomber, paint=p_bomber, ao_dist=1.0),
    'cargo': dict(build=cargo, paint=p_cargo, ao_dist=2.2),
}
