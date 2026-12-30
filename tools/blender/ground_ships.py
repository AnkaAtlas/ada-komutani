# Hücumbot, çıkarma gemisi, muhrip.  blender -b --factory-startup -P ground_ships.py -- patrol landing destroyer [--fast]
import sys, os, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from ground_lib import *

WHITE = rgb('e6e8e6')
YEL = rgb('c9a63a')


def hull_sections(tab, nu=5, na=4, pu=.75, flare=1.5):
    """tab satırı: (y_güverte, y_suhattı, y_omurga, yarı_güverte, yarı_suhattı, z_güverte, z_omurga). Omurgadan güverteye yarım kesit."""
    P = []
    for yd, yw, yk, bd, bw, zd, zk in tab:
        r = []
        for i in range(nu):
            t = i / nu * math.pi / 2
            sx, cz = math.sin(t) ** pu, math.cos(t) ** .8
            r.append((bw * sx, yk + (yw - yk) * (1 - cz), zk * cz))
        for i in range(na + 1):
            k = i / na
            r.append((bw + (bd - bw) * k ** flare, yw + (yd - yw) * k, zd * k))
        P.append(r)
    return np.array(P)


def interp_tab(tab, n):
    tab = np.array(tab, float)
    s = np.linspace(0, 1, len(tab))
    q = np.linspace(0, 1, n)
    return np.stack([np.interp(q, s, tab[:, i]) for i in range(tab.shape[1])], 1)


def edge_path(tab, y0, y1, inset=.1, n=None):
    """güverte kenarı yolu y0..y1 (sancak)"""
    t = np.array(tab, float)
    ys = [y for y in t[:, 0] if y0 < y < y1]
    ys = [y0] + ys + [y1]
    return [(np.interp(y, t[:, 0], t[:, 3]) - inset, y, np.interp(y, t[:, 0], t[:, 5])) for y in ys]


def ship_hull(b, tab, uniq_from, nu, na, isel, jsel, deck_td=1.0, transom=True, flare=1.5, pu=.75, hull_smooth=35, deck=True, splits=(), hull_td=1.0, dsplit=()):
    P = hull_sections(tab, nu, na, pu, flare)
    n = len(tab)
    segs = [0] + list(splits) + [uniq_from, n - 1]
    for a, c in zip(segs[:-1], segs[1:]):
        if c <= a:
            continue
        sel = [None if q is None else [i - a for i in q if a <= i <= c] for q in isel]
        up = [None if q is None else [j - nu for j in q if j >= nu] for q in jsel]
        dn = [None if q is None else [j for j in q if j <= nu] for q in jsel]
        b.grid(P[a:c + 1, nu:], isel=sel, jsel=up, mat='hull', sym='u' if a == uniq_from else True, face=(1, 0, 0), smooth=hull_smooth, td=hull_td)
        b.grid(P[a:c + 1, :nu + 1], isel=sel, jsel=dn, mat='hull', sym=True, face=(1, 0, 0), smooth=60, td=.4)
    # kıç aynası
    if transom:
        r = P[0]
        ring = [tuple(q) for q in r] + [(-x, y, z) for x, y, z in r[::-1]]
        G = [[q for q in r], [(0 * x, y, z) for x, y, z in r]]
        b.grid(G, jsel=jsel, mat='hull', sym='u', face=(0, -1, 0))
    if deck:
        t = np.array(tab)
        D = [[(0, y, z), (bd, y, z)] for y, bd, z in zip(t[:, 0], t[:, 3], t[:, 5])]
        b.grid(D, isel=isel, isplit=dsplit, mat='deck', sym=True, face=(0, 0, 1), td=deck_td)
    return P


def mg_naval(p, g, c, cal=.03, L=1.6, s=1.0):
    pass


def rhib(b, c, s=1.0, L=6.0, yaw=0, lod=1):
    """şişme bot"""
    c = np.asarray(c, float)
    M = mat4((0, 0, yaw), c, s)
    b.xf = M
    b.tube([(-.95, -L / 2, .55), (-1.0, -L * .1, .55), (-.92, L * .22, .6), (-.55, L * .40, .72), (0, L * .47, .8), (.55, L * .40, .72), (.92, L * .22, .6), (1.0, -L * .1, .55), (.95, -L / 2, .55)], .27, seg=(8, 5, 3), mat='rubber', lod=lod, caps=True, isel=[None, None, [0, 2, 4, 6, 8]])
    b.hull([(0, -L * .48, 0), (0, L * .25, .05), (0, L * .42, .5), (-.75, -L * .48, .42), (.75, -L * .48, .42), (-.7, L * .2, .45), (.7, L * .2, .45)], mat='orange', lod=lod)
    b.box((0, -.6, .85), (.6, .7, .8), mat='sup', lod=lod, bevel=.05)
    b.box((0, -.25, 1.32), (.6, .06, .3), rot=(20, 0, 0), mat='glass', lod=0)
    b.box((0, -1.5, .7), (.9, .5, .3), mat='dark', lod=0, bevel=.04)
    b.box((0, -L / 2 - .1, .75), (.5, .4, .8), mat='dark', lod=lod, bevel=.08)
    b.xf = None


def liferaft(b, c, axis=(0, 1, 0), L=1.4, r=.36, sym=False, lod=1):
    c, a = np.asarray(c, float), nrm(axis)
    b.lathe(c - a * L / 2, a, [(0, 0), (0, r * .8), (.08, r), (L / 2 - .03, r), (L / 2 - .03, r * 1.06), (L / 2 + .03, r * 1.06), (L / 2 + .03, r), (L - .08, r), (L, r * .8), (L, 0)], seg=(12, 7, 4), sym=sym, lod=lod, mat='white', key='raft', keep1=[0, 1, 2, 7, 8, 9], keep2=[0, 2, 7, 9], smooth=50)


def door(b, p, n, w=.85, h=1.9, sym=False, lod=0):
    """p: alt orta nokta, n dış yön (yatay)"""
    n = nrm(np.array([n[0], n[1], 0.0]) + 0) if len(n) == 2 or n[2] == 0 else nrm(n)
    u, v = basis(n)
    p = np.asarray(p, float) + v * .2
    q = [p - u * w / 2, p + u * w / 2, p + u * w / 2 + v * h, p - u * w / 2 + v * h]
    b.plate(q, h=.05, mat='sup', lod=lod, taper=.03, sym=sym, key='door', td=2.2, fx={'u': [('panel', .06, .03, .94, .97, .02), ('door', .08, .04, .92, .96)]})


def naval_mats(m, camo_cols=None, scale=.18):
    m.mats['hull'] = base('858e93', .62, 0, .9, .07, .8)
    m.mats['sup'] = base('949c9f', .6, 0, .9, .06, 1.0)
    m.mats['paint'] = m.mats['sup']
    m.mats['deck'] = base('50575a', .92, 0, .3, .12, 1.4)
    m.mats['orange'] = base('c4561c', .6, 0, .3, .08)
    m.mats['dark'] = base('34383a', .6, .2, .7)
    m.mats['grey'] = base('858d90', .6)
    if camo_cols:
        m.mats['hull'] = camo(camo_cols, scale, .62, seed=31, sharp=.006, stretch=(1, .55, .8), thr=(.52, .57))
        m.mats['sup'] = m.mats['hull']


def plating(c, py, pz, matn=('hull',), w=.012, dark=.24):
    """borda kaynak dikişleri: y ve z ızgarası"""
    ids = [i for i, n in enumerate(c.m.matnames) if n in matn]
    k = np.nonzero(np.isin(c.mid, ids))[0]
    P = c.P[k]
    ww = np.maximum(w, .7 / c.ppm[k])
    row = np.floor(P[:, 2] / pz)
    a = 0
    ver = np.abs(c.N[k, 2]) < .7
    for q, per in ((P[:, 1] + (row % 2) * py * .5, py), (P[:, 2], pz)):
        d = np.abs(q / per - np.round(q / per)) * per
        a = np.maximum(a, np.clip(1 - d / ww, 0, 1))
    a = a * ver
    c.C[k] *= (1 - dark * a)[:, None]
    c.H[k] += a * .006
    # paneller arası hafif ton farkı
    tn = _h(np.floor((P[:, 1] + (row % 2) * py * .5) / py + .5), row, np.sign(P[:, 0]))
    c.C[k] *= (1 + (tn - .5) * .07 * ver)[:, None]
    # borda göçükleri (panel dalgası)
    c.H[k] += ver * np.sin(P[:, 1] / 1.6 * np.pi) ** 2 * .006 * (py > 3)


def _h(a, b, c):
    from ground_lib import _hash
    return _hash(a.astype(np.int64) & 0xffff, b.astype(np.int64) & 0xffff, c.astype(np.int64) & 0xffff, 7)


# ------------------------------------------------------------------ hücumbot
def patrol():
    m = Model('patrol', bevel_r=.02, ao_dist=1.2, seed=7)
    naval_mats(m, ['8f999c', '5f7078', '3d4a52'], .33)
    b = m.part('body')
    b.defaults = dict(mat='sup')
    #        yd    yw    yk    bd    bw    zd    zk
    key = [(-9.4, -9.4, -9.3, 2.45, 2.30, 1.45, -.62),
           (-6.0, -6.0, -6.0, 2.62, 2.42, 1.45, -.75),
           (-1.5, -1.5, -1.5, 2.68, 2.42, 1.52, -.88),
           (2.0, 1.9, 1.7, 2.60, 2.20, 1.68, -.95),
           (4.6, 4.3, 3.9, 2.32, 1.65, 1.86, -.95),
           (6.7, 6.1, 5.5, 1.80, .98, 2.04, -.88),
           (8.3, 7.4, 6.6, 1.05, .40, 2.20, -.65),
           (9.5, 8.4, 7.3, .0, .0, 2.36, -.35)]
    ship_hull(b, key, 3, 3, 3, [None, None, [0, 2, 4, 6, 7]], [None, [0, 1, 3, 4, 6], [0, 3, 6]], pu=1.25, flare=1.3, hull_smooth=28)
    # çene (sprey) çıtası + usturmaça
    e = edge_path(key, -9.4, 9.45, -.02)
    b.tube([(x, y, z - .10) for x, y, z in e], .075, seg=(6, 4, 3), mat='rubber', lod=1, sym=True, caps=True)
    # küpeşte (ön)
    fe = edge_path(key, 3.2, 9.35, .06)
    A = [(x, y, z) for x, y, z in fe]
    T = [(x + .05, y + .05, z + .38) for x, y, z in fe]
    b.grid([A, T], mat='hull', sym=True, lod=1, face=(1, 0, 0))
    b.grid([[(x - .05, y, z) for x, y, z in A], [(x - .05, y, z) for x, y, z in T]], mat='hull', sym=True, lod=1, face=(-1, 0, 0))
    b.tube(T, .035, seg=(5, 3, 3), mat='hull', sym=True, lod=0)
    b.tube([(0, 9.44, 2.2), (0, 9.46, 2.74)], .075, seg=(6, 4, 3), mat='hull', lod=1, caps=True)
    # üst yapı: eğimli kamara
    H = [(1.95, 3.3, 1.60), (1.98, -3.6, 1.45), (1.62, 2.1, 2.75), (1.70, -3.4, 2.85), (1.2, 3.9, 1.70)]
    n_ = np.cross(np.array(H[0]) - H[1], np.array(H[3]) - H[1])  # yan yüz düzlemsel olsun
    cx = H[1][0] - (n_[1] * (2.1 - H[1][1]) + n_[2] * (2.75 - H[1][2])) / n_[0]
    H[2] = (cx, 2.1, 2.75)
    b.hull([(sx * x, y, z) for sx in (-1, 1) for x, y, z in H], bevel=.03, lod=2, drop='d', fx={'u': [('lines', 0, 0, 1, 1, 3, 4, .012)]})
    # köprü
    G = [(1.58, 1.75, 2.72), (1.62, -1.7, 2.72), (1.40, 1.0, 3.68), (1.45, -1.6, 3.72)]
    b.hull([(sx * x, y, z) for sx in (-1, 1) for x, y, z in G], bevel=.03, lod=2, drop='d')
    b.hull([(sx * x, y, z) for sx in (-1, 1) for x, y, z in ((1.52, 1.22, 3.70), (1.55, -1.75, 3.72), (1.45, 1.15, 3.80), (1.48, -1.7, 3.82))], lod=1, bevel=.015)
    ws = [(1.58, 1.75, 2.72), (-1.58, 1.75, 2.72), (-1.40, 1.0, 3.68), (1.40, 1.0, 3.68)]
    for i in range(3):
        b.plate(ws, (.04 + i * .313, .36, .04 + i * .313 + .285, .88), .015, mat='glass', lod=2)
    for x in (-.8, .15):
        b.bar((x, 1.52, 3.05), (x + .35, 1.25, 3.4), .014, mat='dark')
    sd = [(1.62, -1.7, 2.72), (1.58, 1.75, 2.72), (1.40, 1.0, 3.68), (1.45, -1.6, 3.72)]
    for s0, s1 in ((.70, .93), (.42, .66), (.10, .2)):
        b.plate(sd, (s0, .38, s1, .88), .015, mat='glass', lod=2 if s0 > .3 else 0, sym=True)
    door(b, (0, -3.43, 1.5), (0, -1), .75, 1.25)
    b.box((0, -1.9, 2.9), (1.6, .5, .3), lod=1, bevel=.03, fx={'b': [('grille', .05, .1, .95, .9, 5, 'h')]})
    # yan kamara: lomboz, havalandırma
    cs = [(1.98, -3.6, 1.45), (1.95, 3.3, 1.60), (cx, 2.1, 2.75), (1.70, -3.4, 2.85)]
    for s in (.30, .39, .48):
        q = np.array(cs[0]) * (1 - s) * .5 + np.array(cs[1]) * s * .5 + np.array(cs[2]) * s * .5 + np.array(cs[3]) * (1 - s) * .5
        n = nrm(np.cross(np.array(cs[1]) - cs[0], np.array(cs[3]) - cs[0]))
        b.lathe(q, n, [(0, .17), (.03, .16), (.03, .12)], seg=(12, 7, 4), sym=True, lod=0, mat='dark')
        b.cyl(q, q + n * .012, .125, seg=(12, 7, 4), sym=True, lod=0, mat='glass', caps='1')
    b.plate(cs, (.08, .3, .24, .75), .02, lod=0, sym=True, fx={'u': [('grille', .05, .06, .95, .94, 7, 'h')]})
    # takım rengi: köprü yan bandı + ön güverte
    b.plate(cs, (.56, .28, .74, .72), .02, mat='team', lod=2, sym=True)
    b.box((0, -.6, 3.83), (1.2, .8, .02), mat='team', lod=2, drop='d')
    # korkuluk (kıç) ve tutamaklar
    re = edge_path(key, -9.3, -3.4, .1)
    b.rail(re, .85, 1.5, .02, 1, sym=True)
    b.rail([(-2.35, -9.3, 1.45), (2.35, -9.3, 1.45)], .85, 1.2, .02, 1)
    # güverte donanımı
    b.box((0, 5.6, 1.98), (.8, .8, .10), lod=1, bevel=.02, fx={'u': [('panel', .08, .08, .92, .92, .015)]}, mat='deck')
    b.cyl((0, 7.4, 2.05), (0, 7.4, 2.45), .13, .1, seg=(10, 6, 4), lod=0, mat='dark')
    b.box((0, 7.0, 2.15), (.4, .4, .3), lod=0, mat='dark', bevel=.03)
    for y in (-8.9, -4.2, 6.9):
        x = np.interp(y, [r[0] for r in key], [r[3] for r in key]) - .3
        z = np.interp(y, [r[0] for r in key], [r[5] for r in key])
        for d in (-.13, .13):
            b.cyl((x, y + d, z), (x, y + d, z + .2), .05, seg=(8, 5, 3), sym=True, lod=0, mat='dark')
        b.box((x, y, z + .17), (.06, .5, .05), sym=True, lod=0, mat='dark')
    # makine dairesi kapağı, egzozlar
    b.box((0, -5.6, 1.62), (1.7, 2.6, .36), lod=1, bevel=.04, mat='sup', drop='d', fx={'u': [('grille', .08, .06, .45, .46, 8, 'h'), ('grille', .55, .06, .92, .46, 8, 'h'), ('panel', .08, .54, .92, .94, .012)]})
    for sx in (-1, 1):
        b.cyl((sx * 1.2, -9.35, .55), (sx * 1.2, -9.62, .52), .2, .2, seg=(12, 7, 4), lod=1, mat='dark', caps='')
        b.cyl((sx * 1.2, -9.40, .55), (sx * 1.2, -9.42, .55), .19, seg=(10, 6, 4), lod=1, mat='black', caps='1')
    b.empty('exhaust', (0, -9.7, .55))
    # pervane, şaft, dümen
    for sx in (-1, 1):
        b.cyl((sx * 1.1, -6.5, -.62), (sx * 1.1, -8.7, -.95), .05, seg=(7, 4, 3), lod=1, mat='steel', caps='')
        b.lathe((sx * 1.1, -8.95, -.98), (0, 1, 0), [(0, 0), (.1, .07), (.3, .09), (.3, 0)], seg=(8, 5, 3), lod=1, mat='brass')
        for k in range(4):
            a = k * math.pi / 2
            d, t = np.array([math.cos(a), 0, math.sin(a)]), np.array([-math.sin(a), 0, math.cos(a)])
            c = np.array([sx * 1.1, -8.8, -.98])
            Y = np.array([0, 1.0, 0])
            r0 = [c + d * .07 - t * .05 - Y * .05, c + d * .07 + t * .05 + Y * .05, c + d * .36 + t * .13 + Y * .05, c + d * .36 - t * .13 - Y * .07]
            nn = np.cross(d, nrm(t * .1 + Y * .1)) * .012
            b.link([q + nn for q in r0], [q - nn for q in r0], lod=0, mat='brass', key='blade')
        b.hull([(sx * 1.1 + dx, y, z) for dx in (-.03, .03) for y, z in ((-9.2, -.55), (-9.5, -.55), (-9.25, -1.3), (-9.5, -1.3))], lod=1, mat='hull')
    # torpido kovanları (kıç, hafif dışa açılı)
    for sx in (-1, 1):
        d = nrm(np.array([sx * .10, 1, .03]))
        c = np.array([sx * 1.72, -8.3, 1.98])
        b.lathe(c, d, [(-.15, 0), (-.1, .2), (0, .28), (.4, .28), (.4, .31), (.5, .31), (.5, .28), (3.1, .28), (3.1, .31), (3.2, .31), (3.2, .29), (3.9, .29), (3.9, .33), (4.02, .33), (4.08, .26), (4.1, 0)],
                seg=(14, 8, 5), lod=2, mat='sup', keep1=[0, 2, 7, 10, 11, 12, 13, 15], keep2=[0, 2, 13, 15])
        for t in (.6, 2.6):
            q = c + d * t
            b.box(q + (0, 0, -.38), (.5, .22, .3), lod=1, mat='dark', bevel=.02)
        b.box(c + d * 1.4 + (0, 0, .3), (.16, .5, .1), lod=0, mat='dark')
    q = np.array([1.72, -8.3, 1.98]) + nrm(np.array([.10, 1, .03])) * 4.3
    b.empty('muzzle2', q)
    # direk
    for sx in (-1, 1):
        b.tube([(sx * .55, -1.05, 3.8), (sx * .3, -1.35, 5.0), (sx * .16, -1.5, 5.6)], .06, seg=(6, 4, 3), lod=1, mat='sup')
        b.bar((sx * .45, -1.18, 4.3), (-sx * .34, -1.31, 4.8), .025, mat='sup')
    b.tube([(0, -1.7, 3.78), (0, -1.55, 5.6)], .05, seg=(6, 4, 3), lod=1, mat='sup')
    b.box((0, -1.45, 5.02), (1.5, .3, .06), lod=1, mat='sup', bevel=.01)
    b.cyl((0, -1.5, 5.55), (0, -1.5, 7.0), .035, .012, seg=(6, 4, 3), lod=2, mat='dark')
    b.cyl((0, -1.5, 5.62), (0, -1.5, 5.75), .22, seg=(10, 6, 4), lod=1, mat='sup')
    for x in (-.65, .65):
        b.cyl((x, -1.45, 5.05), (x, -1.45, 5.3), .05, seg=(6, 4, 3), lod=0, mat='white')
        b.tube([(x * 1.0, -1.45, 5.3), (x * 1.02, -1.5, 6.4)], .012, seg=(4, 3, 3), lod=0, mat='dark')
    b.cyl((-.75, -.9, 3.82), (-.75, -.9, 4.0), .12, seg=(8, 5, 4), lod=1, mat='sup')
    b.lathe((-.75, -.9, 4.0), (0, 0, 1), [(0, .2), (.18, .26), (.38, .2), (.48, 0)], seg=(12, 7, 5), lod=1, mat='white', smooth=70)
    b.lathe((.8, .7, 3.82), (0, 0, 1), [(0, .06), (.16, .06), (.16, .13)], seg=(8, 5, 3), lod=0, mat='dark')
    b.cyl((.8, .62, 4.08), (.8, .86, 4.08), .13, seg=(10, 6, 4), lod=0, mat='lamp', caps='1')
    b.cyl((.8, .62, 4.08), (.8, .85, 4.08), .14, seg=(10, 6, 4), lod=0, mat='dark', caps='0')
    # radar
    r = m.part('radar', (0, -.6, 4.32))
    b.cyl((0, -.6, 3.8), (0, -.6, 4.24), .12, .08, seg=(9, 6, 4), lod=1, mat='sup')
    r.cyl((0, -.6, 4.24), (0, -.6, 4.36), .11, seg=(9, 6, 4), lod=1, mat='dark')
    r.box((0, -.6, 4.46), (1.7, .16, .22), lod=2, bevel=.04, mat='white', fx={'f': [('lines', 0, 0, 1, 1, 6, 1)], 'b': [('lines', 0, 0, 1, 1, 6, 1)]})
    # can simidi, halat kutusu, can salı
    for sx in (-1, 1):
        th = np.linspace(0, 2 * math.pi, 13)
        b.tube([(sx * 1.88, -2.75 + math.cos(a) * .27, 2.22 + math.sin(a) * .27) for a in th], .06, seg=(6, 4, 3), lod=0, mat='orange', isel=[None, [0, 3, 6, 9, 12], [0, 6, 12]])
        liferaft(b, (sx * 1.15, -2.7, 3.15), (0, 1, 0), 1.1, .27, lod=1)
    # bayrak direği
    b.tube([(0, -9.35, 1.45), (0, -9.5, 3.2)], .02, seg=(5, 3, 3), lod=1, mat='dark')
    b.link([(-.01, -9.5, 2.55), (-.01, -10.4, 2.5), (-.01, -10.4, 3.08), (-.01, -9.5, 3.13)], [(.01, -9.5, 2.55), (.01, -10.4, 2.5), (.01, -10.4, 3.08), (.01, -9.5, 3.13)], mat='team', lod=1)
    # taret: 25 mm
    O = np.array([0, 4.9 - .3, 1.86])
    b.lathe(O - (0, 0, .08), (0, 0, 1), [(0, .95), (.2, .9), (.2, .5)], seg=(18, 10, 7), lod=1, mat='sup')
    t = m.part('turret', O + (0, 0, .12))
    t.defaults = dict(mat='sup')
    T = [(.42, .55, 1.98), (.62, .1, 1.98), (.62, -.75, 1.98), (.34, .32, 2.75), (.46, .0, 2.86), (.46, -.65, 2.80), (.5, .62, 2.25), (.68, .05, 2.3), (.68, -.78, 2.3)]
    t.hull([(sx * x, y + O[1], z) for sx in (-1, 1) for x, y, z in T], bevel=.02, lod=2, fx={'r': [('panel', .2, .2, .8, .8, .012)], 'l': [('panel', .2, .2, .8, .8, .012)]})
    t.box(O + (.36, .2, 1.05), (.22, .3, .22), lod=1, bevel=.02, fx={'f': [('rect', .12, .12, .88, .88, rgb('0d1a22'), .06)]}, mat='dark')
    t.box(O + (-.75, -.2, .55), (.24, .6, .4), lod=1, bevel=.02)
    g = m.part('barrel', O + (0, .45, .58), parent='turret')
    c = O + (0, .45, .58)
    g.box(c + (0, .08, 0), (.34, .3, .34), lod=1, bevel=.03, mat='dark')
    g.lathe(c + (0, .2, 0), (0, 1, 0), [(0, .1), (.25, .09), (.28, .055), (1.0, .05), (1.02, .04), (1.95, .034), (1.95, .055), (2.15, .055), (2.15, .02), (2.05, .015), (2.05, 0)], seg=(10, 7, 4), lod=2, mat='gun', keep1=[0, 2, 3, 5, 6, 7, 8, 10], keep2=[0, 3, 7])
    g.empty('muzzle', c + (0, 2.4, 0))
    b.empty('cockpit', (0, 1.0, 3.35))
    b.empty('seat', (0, .3, 2.8))
    # borda numarası
    for sx in (-1, 1):
        m.decal('P-321', (sx * 1.9, 5.1, 1.12), (sx, .28, -.35), .62, WHITE, up=(0, .06, 1), depth=1.0, cos=.45, parts=['body'])
    m.decal('BORA', (0, -9.4, 1.05), (0, -1, 0), .26, WHITE, depth=.2)

    def paint(c):
        plating(c, 2.0, .75, ('hull',), .008, .2)
        sea_grime(c, boot_h=.14, rust=.35)
    m.paint = paint
    m.build()


# ------------------------------------------------------------------ çıkarma gemisi
def landing():
    m = Model('landing', bevel_r=.025, ao_dist=1.6, seed=8)
    naval_mats(m)
    m.mats['hull'] = base('6f7a7c', .68, 0, 1, .09, .8)
    m.mats['sup'] = base('7b8587', .66, 0, 1, .08, 1.0)
    m.mats['paint'] = m.mats['sup']
    m.mats['well'] = base('5c6262', .85, .1, 1.0, .16, 1.4)
    b = m.part('body')
    b.defaults = dict(mat='hull')
    Wo, Wi, zw, zf = 3.75, 2.55, 2.75, .62
    # yan tanklar: dış borda; enine kesit (x,z) y boyunca
    ys = [-12.2, -11.5, -4, 4, 8.5, 11.0, 12.1]
    P = []
    for y in ys:
        k = max(0, (y - 5) / 7.1)
        zb = -1.25 + 1.45 * k ** 1.6  # ön dip yükselir
        if y < -11.4:
            zb = -.75
        zt = zw + .55 * max(0, (y - 6) / 6.1) ** 1.3
        xo = Wo - .12 * k
        P.append([(0, y, zb), (Wi, y, zb), (xo - .25, y, zb + .18), (xo, y, min(zb + .55, .75)), (xo, y, zt - .05), (xo - .05, y, zt)])
    b.grid(P[:4], mat='hull', sym=True, face=(1, 0, -.5), smooth=25, isel=[None, None, [0, 3]])
    b.grid(P[3:], mat='hull', sym='u', face=(1, 0, -.5), smooth=25, isel=[None, None, [0, 2, 3]])
    P = np.array(P)
    # üst güverte (yan) + iç duvar + zemin
    iy = [i for i, y in enumerate(ys) if y >= -11.5]
    y_in = -6.0
    top = [[(xo - .05, y, z), (Wi, y, z)] for (xo, y, z) in [(P[i][3][0], ys[i], P[i][5][2]) for i in range(len(ys))]]
    b.grid(top, mat='deck', sym=True, face=(0, 0, 1), isel=[None, None, [0, 3, 5, 6]])
    wall = [[(Wi, y, z), (Wi, y, zf)] for y, z in [(y_in, zw)] + [(ys[i], P[i][5][2]) for i in range(len(ys)) if ys[i] > y_in]]
    b.grid(wall, mat='well', sym=True, face=(-1, 0, 0), isel=[None, None, [0, 2, 4, 5]], fx={0: [('lines', 0, 0, 1, 1, 12, 1, .02)]})
    b.box((0, (y_in + 11.75) / 2, zf - .05), (Wi * 2, 11.75 - y_in, .1), mat='well', drop='dblr', lod=2)
    # burun alt kapama
    b.link([(-Wi, 12.1, zf), (Wi, 12.1, zf), (Wi, 11.75, zf), (-Wi, 11.75, zf)], [(-Wi, 12.1, P[-1][0][2]), (Wi, 12.1, P[-1][0][2]), (Wi, 11.75, P[-1][0][2]), (-Wi, 11.75, P[-1][0][2])], mat='hull', lod=2)
    for sx in (-1, 1):  # yan tank ön yüzü
        xo = P[-1][3][0]
        zb, zt = P[-1][0][2], P[-1][5][2]
        b.link([(sx * Wi, 12.1, zb), (sx * (xo - .25), 12.1, zb + .18), (sx * xo, 12.1, .75), (sx * (xo - .02), 12.1, zt), (sx * Wi, 12.1, zt)], [(sx * Wi, 12.0, zb), (sx * (xo - .25), 12.0, zb + .18), (sx * xo, 12.0, .75), (sx * (xo - .02), 12.0, zt), (sx * Wi, 12.0, zt)], mat='hull', lod=2, drop=('hi',))
        b.cyl((sx * 2.72, 12.1, 1.6), (sx * 2.72, 12.32, 1.6), .16, seg=(10, 6, 4), mat='dark', lod=0)
    # kıç ayna
    q = P[0]
    b.grid([[tuple(v) for v in q], [(0, v[1], v[2]) for v in q]], mat='hull', sym='u', face=(0, -1, 0))
    # iç duvar kaburgaları, bağlama halkaları
    for y in np.arange(-5, 11.5, 1.65):
        zt = np.interp(y, ys, P[:, 5, 2])
        b.box((Wi - .05, y, (zf + zt) / 2), (.1, .14, zt - zf - .05), mat='well', sym=True, lod=0, drop='r', key='rib' if y < 5 else None)
    # güverte tutunma çıtaları
    for i, y in enumerate(np.arange(-5.5, 11.6, .62)):
        b.box((0, y, zf + .012), (4.4, .07, .03), mat='well', lod=0, drop='d', key='cleat')
    # ortadaki şerit işaretleri taban boyasında
    # yan güverte donanımı
    for y in (-3.5, 2.0, 7.5):
        z = np.interp(y, ys, P[:, 5, 2])
        for d in (-.16, .16):
            b.cyl((3.45, y + d, z), (3.45, y + d, z + .26), .075, seg=(8, 5, 3), sym=True, lod=0, mat='dark', key='bol')
    pathR = [(3.62, y, np.interp(y, ys, P[:, 5, 2])) for y in (-6.4, -4, 4, 8.5, 11.0, 12.0)]
    b.rail(pathR, .95, 1.9, .026, 1, sym=True)
    b.tube([(3.80, y, 1.75 + .4 * max(0, (y - 6) / 6)) for y in (-12.1, -4, 4, 8.5, 11.4)], .10, seg=(6, 4, 3), sym=True, mat='rubber', lod=1, caps=True)
    # lastik usturmaçalar
    for y in (-9.0, -4.8, -.6, 3.6):
        b.lathe((3.83, y, 1.15), (1, 0, 0), [(0, .24), (0, .40), (.05, .46), (.17, .46), (.22, .40), (.22, .24), (.0, .22)], seg=(14, 8, 5), sym=True, mat='rubber', lod=1 if y in (-9.0, -.6) else 0, key='tyre', keep1=[1, 2, 3, 4, 5])
        b.bar((3.86, y - .1, 1.55), (3.7, y - .15, 2.7), .018, sym=True, mat='dark')
    # havalandırma mantarları yan güvertede
    for y in (-1.0, 5.2):
        z = np.interp(y, ys, P[:, 5, 2])
        b.lathe((3.0, y, z), (0, 0, 1), [(0, .11), (.4, .11), (.4, .24), (.5, .24), (.58, 0)], seg=(10, 6, 4), sym=True, lod=0, mat='sup', key='vent')
    b.box((3.0, 2.4, 2.98), (.7, 1.6, .46), sym=True, lod=1, bevel=.04, mat='sup', drop='d', fx={'u': [('panel', .06, .05, .94, .95, .015), ('lines', .06, .05, .94, .95, 1, 3)]})
    # kıç üst yapı
    b.box((0, -9.1, 3.3), (6.9, 5.8, 1.6), top=(.93, .95), lod=2, bevel=.05, mat='sup', drop='d', fx={'u': [('lines', 0, 0, 1, 1, 4, 3, .015)]})
    b.box((0, -6.1, 1.65), (5.1, .12, 2.1), lod=2, mat='well', drop='bd', fx={'f': [('door', .42, .02, .58, .92), ('grille', .08, .3, .3, .75, 8, 'h'), ('grille', .7, .3, .92, .75, 8, 'h')]})
    # kaptan köşkü
    H = [(2.05, -7.9, 4.08), (2.05, -11.2, 4.08), (1.92, -8.25, 5.75), (1.92, -11.1, 5.75), (2.05, -7.75, 4.9), (2.05, -11.2, 4.9)]
    b.hull([(sx * x, y, z) for sx in (-1, 1) for x, y, z in H], bevel=.04, lod=2, mat='sup', drop='d', fx={'u': [('lines', 0, 0, 1, 1, 3, 2, .015)]})
    b.box((0, -9.62, 5.80), (4.3, 3.3, .1), lod=1, mat='sup', bevel=.02)
    ws = [(2.05, -7.75, 4.9), (-2.05, -7.75, 4.9), (-1.92, -8.25, 5.75), (1.92, -8.25, 5.75)]
    for i in range(5):
        b.plate(ws, (.03 + i * .19, .12, .03 + i * .19 + .165, .86), .02, mat='glass', lod=2)
    sd = [(2.05, -11.2, 4.9), (2.05, -7.75, 4.9), (1.92, -8.25, 5.75), (1.92, -11.1, 5.75)]
    for s0, s1 in ((.76, .97), (.52, .73), (.2, .4)):
        b.plate(sd, (s0, .12, s1, .86), .02, mat='glass', lod=2 if s0 > .5 else 1, sym=True)
    door(b, (0, -11.2, 4.08), (0, -1), .8, 1.35)
    door(b, (3.33, -10.2, 2.65), (1, 0, .07), .8, 1.2, sym=True)
    # köprü üstü güverte korkuluğu
    b.rail([(3.1, -6.45, 4.1), (3.1, -11.7, 4.1), (0, -11.7, 4.1)], .95, 1.6, .026, 1, sym=True)
    b.rail([(3.1, -6.45, 4.1), (1.2, -6.45, 4.1)], .95, 1.6, .026, 1, sym=True)
    # baca/egzoz
    for sx in (-1, 1):
        b.box((sx * 2.55, -10.3, 4.6), (.7, 1.1, 1.1), top=(.8, .8, 0, -.1), lod=1, bevel=.05, mat='sup', fx={'r': [('grille', .12, .2, .88, .7, 6, 'h')], 'l': [('grille', .12, .2, .88, .7, 6, 'h')]})
        b.cyl((sx * 2.55, -10.4, 5.1), (sx * 2.55, -10.5, 5.45), .15, seg=(10, 6, 4), lod=1, mat='dark', caps='')
        b.cyl((sx * 2.55, -10.45, 5.3), (sx * 2.55, -10.47, 5.36), .145, seg=(8, 5, 4), lod=0, mat='black', caps='1')
    b.empty('exhaust', (2.55, -10.5, 5.5))
    # direk + radar
    b.box((0, -10.4, 6.1), (.5, .5, .55), top=(.6, .6), lod=1, mat='sup', bevel=.03, drop='d')
    b.cyl((0, -10.4, 6.3), (0, -10.4, 7.0), .055, .03, seg=(7, 5, 3), lod=2, mat='sup')
    b.box((0, -10.4, 6.62), (1.5, .07, .06), lod=1, mat='sup')
    for x in (-.7, .7):
        b.tube([(x, -10.4, 6.64), (x, -10.45, 7.0)], .014, seg=(4, 3, 3), lod=0, mat='dark')
    b.cyl((0, -9.3, 5.84), (0, -9.3, 6.12), .1, seg=(8, 5, 4), lod=1, mat='sup')
    r = m.part('radar', (0, -9.3, 6.15))
    r.cyl((0, -9.3, 6.12), (0, -9.3, 6.22), .1, seg=(8, 5, 4), lod=1, mat='dark')
    r.box((0, -9.3, 6.31), (1.8, .16, .2), lod=2, bevel=.04, mat='white')
    b.lathe((-1.2, -9.0, 5.85), (0, 0, 1), [(0, .2), (.15, .27), (.38, .2), (.48, 0)], seg=(12, 7, 5), lod=1, mat='white', smooth=70)
    for sx in (-1, 1):
        b.lathe((sx * 1.55, -8.35, 5.85), (0, 0, 1), [(0, .06), (.14, .06), (.14, .12)], seg=(8, 5, 3), lod=0, mat='dark')
        b.cyl((sx * 1.55, -8.42, 6.1), (sx * 1.55, -8.18, 6.1), .13, seg=(10, 6, 4), lod=0, mat='lamp', caps='1')
        b.cyl((sx * 1.55, -8.42, 6.1), (sx * 1.55, -8.19, 6.1), .14, seg=(10, 6, 4), lod=0, mat='dark', caps='0')
        liferaft(b, (sx * 2.7, -8.0, 4.5), (0, 1, 0), 1.3, .32, lod=1)
        th = np.linspace(0, 2 * math.pi, 13)
        b.tube([(sx * 2.09, -9.3 + math.cos(a) * .3, 4.5 + math.sin(a) * .3) for a in th], .065, seg=(6, 4, 3), lod=0, mat='orange', isel=[None, [0, 3, 6, 9, 12], [0, 6, 12]])
    # demir ve ırgat (kıç)
    b.box((0, -11.95, 2.95), (1.4, .4, .5), lod=1, mat='dark', bevel=.04)
    b.cyl((-.5, -12.0, 3.25), (.5, -12.0, 3.25), .22, seg=(12, 7, 4), lod=1, mat='dark')
    b.box((0, -11.7, zw + .02), (7.2, 1.0, .06), lod=2, mat='deck', drop='d')
    # pervane + dümen
    for sx in (-1, 1):
        b.cyl((sx * 1.6, -10.4, -.85), (sx * 1.6, -11.6, -.95), .07, seg=(7, 4, 3), lod=1, mat='steel', caps='')
        for k in range(4):
            a = k * math.pi / 2
            d, t = np.array([math.cos(a), 0, math.sin(a)]), np.array([-math.sin(a), 0, math.cos(a)])
            c = np.array([sx * 1.6, -11.7, -.95])
            Y = np.array([0, 1.0, 0])
            r0 = [c + d * .07 - t * .06 - Y * .06, c + d * .07 + t * .06 + Y * .06, c + d * .5 + t * .2 + Y * .07, c + d * .5 - t * .2 - Y * .1]
            nn = np.cross(d, nrm(t * .1 + Y * .1)) * .015
            b.link([q + nn for q in r0], [q - nn for q in r0], lod=0, mat='brass', key='blade')
        b.hull([(sx * 1.6 + dx, y, z) for dx in (-.04, .04) for y, z in ((-11.95, -.6), (-12.45, -.6), (-12.0, -1.5), (-12.45, -1.5))], lod=1, mat='hull')
    # takım rengi
    b.box((3.32, -8.2, 3.3), (.04, 1.6, .8), rot=(0, -8.7, 0), sym=True, mat='team', lod=2)
    b.box((0, -9.6, 5.86), (1.6, 1.0, .02), mat='team', lod=2, drop='d')
    b.tube([(0, -12.1, 3.0), (0, -12.2, 5.0)], .025, seg=(5, 3, 3), lod=1, mat='dark')
    b.link([(-.012, -12.2, 4.2), (-.012, -13.3, 4.15), (-.012, -13.3, 4.85), (-.012, -12.2, 4.9)], [(.012, -12.2, 4.2), (.012, -13.3, 4.15), (.012, -13.3, 4.85), (.012, -12.2, 4.9)], mat='team', lod=1)
    # rampa (kapalı: hafif öne eğik)
    hy, hz = 12.0, .56
    R = m.part('ramp', (0, hy, hz))
    L, an = 3.5, math.radians(12)
    ex, up, fw = np.array([1.0, 0, 0]), np.array([0, math.sin(an), math.cos(an)]), np.array([0, math.cos(an), -math.sin(an)])
    o = np.array([0, hy, hz])

    def rp(x, u, f):
        return o + ex * x + up * u + fw * f
    R.hexa([rp(-2.5, 0, 0), rp(2.5, 0, 0), rp(-2.5, 0, .16), rp(2.5, 0, .16), rp(-2.45, L, 0), rp(2.45, L, 0), rp(-2.45, L, .12), rp(2.45, L, .12)], bevel=.02, lod=2, mat={'f': 'hull', 'b': 'well', '*': 'hull'},
           fx={'f': [('lines', 0, 0, 1, 1, 5, 2, .02), ('bolts', .02, .02, .98, .98, .025, .35)]})
    for i in range(9):
        a, e = rp(-2.2, .35 + i * .36, -.03), rp(2.2, .35 + i * .36, .0)
        R.hexa([rp(-2.2, .32 + i * .36, -.03), rp(2.2, .32 + i * .36, -.03), rp(-2.2, .32 + i * .36, .01), rp(2.2, .32 + i * .36, .01), rp(-2.2, .40 + i * .36, -.03), rp(2.2, .40 + i * .36, -.03), rp(-2.2, .40 + i * .36, .01), rp(2.2, .40 + i * .36, .01)], lod=0, mat='well', key='rc', drop='f')
    for x in (-1.9, -.65, .65, 1.9):
        R.link([rp(x - .09, .1, .15), rp(x + .09, .1, .15), rp(x + .09, .3, .3), rp(x - .09, .3, .3)], [rp(x - .09, L - .1, .11), rp(x + .09, L - .1, .11), rp(x + .09, L - .3, .24), rp(x - .09, L - .3, .24)], lod=1, mat='hull', key='stf')
    for x in (-2.2, -.9, .9, 2.2):
        R.cyl(rp(x - .2, 0, .05), rp(x + .2, 0, .05), .11, seg=(8, 6, 4), lod=1, mat='dark', key='hinge')
    for sx in (-1, 1):  # rampa vinci zinciri/makarası gövdede
        b.box((sx * 2.75, 11.3, 3.45), (.35, .7, .5), lod=1, mat='sup', bevel=.04)
        b.cyl((sx * 2.55, 11.5, 3.6), (sx * 2.95, 11.5, 3.6), .2, seg=(10, 6, 4), lod=0, mat='dark')
    # taret: açık 12.7 mm, kalkanlı
    O = np.array([0, -7.0, 4.10])
    b.cyl(O - (0, 0, .02), O + (0, 0, .22), .62, .56, seg=(16, 9, 6), lod=1, mat='sup')
    O = O + (0, 0, .22)
    t = m.part('turret', O)
    t.defaults = dict(mat='sup')
    t.cyl(O, O + (0, 0, .1), .5, seg=(14, 8, 6), lod=1, mat='dark')
    t.box(O + (0, -.1, .4), (.24, .3, .65), lod=1, bevel=.02, top=(.7, .7))
    for sx in (-1, 1):
        t.link([O + (sx * .10, .32, .3), O + (sx * .62, .06, .3), O + (sx * .62, .02, 1.08), O + (sx * .10, .26, 1.18)], [O + (sx * .10, .28, .3), O + (sx * .60, .02, .3), O + (sx * .60, -.02, 1.08), O + (sx * .10, .22, 1.18)], lod=2, bevel=.008, fx={'*': [('bolts', .08, .06, .92, .94, .012, .16)]})
    from ground_vehicles import mg
    g = m.part('barrel', O + (0, .1, .85), parent='turret')
    mg(g, O + (0, .1, .85), s=1.15, lod=1)
    g.empty('muzzle', O + (0, 1.4, .87))
    b.empty('cockpit', (0, -7.9, 5.4))
    b.empty('seat', (0, -9.0, 4.2))
    b.empty('cargo', (0, 3.0, zf))
    for sx in (-1, 1):
        m.decal('Ç-117', (sx * 3.7, 8.3, 2.42), (sx, 0, 0), .62, WHITE, depth=.5, parts=['body'])
    m.decal('Ç-117', (0, -12.2, 1.6), (0, -1, 0), .4, WHITE, depth=.3)

    def paint(c):
        plating(c, 2.4, 1.0, ('hull',), .012, .25)
        sea_grime(c, boot_h=.2, rust=.6)
        ids = [i for i, n in enumerate(c.m.matnames) if n == 'well']
        k = np.nonzero(np.isin(c.mid, ids))[0]
        P = c.P[k]
        f = fbm(P * (1.5, .5, 1.5), 4, 66)
        c.C[k] = mix(c.C[k], rgb('6b4a32')[None], smooth(.5, .72, f) * .6)
        c.C[k] = mix(c.C[k], rgb('7d6e55')[None], smooth(.45, .75, fbm(P * 1.1, 3, 68)) * np.clip(c.N[k, 2], 0, 1) * .5)
        ln = (np.abs(np.abs(P[:, 0]) - 2.15) < .05) & (c.N[k, 2] > .8) & (c.part[k] == 0)
        c.C[k[ln]] = mix(c.C[k[ln]], YEL[None], .7 * smooth(.3, .5, fbm(P[ln] * 6, 3, 67)))
        # tehlike şeridi: rampa üst kenarı
        ri = m.partidx('ramp')
        k = np.nonzero((c.part == ri) & (c.N[:, 1] > .6) & (c.P[:, 2] > 3.5))[0]
        st = ((c.P[k, 0] + c.P[k, 2]) * 2.2) % 1 < .5
        c.C[k] = mix(c.C[k], np.where(st[:, None], YEL, rgb('1d1d1c')), .85)
    m.paint = paint
    m.build()


# ------------------------------------------------------------------ muhrip
def destroyer():
    m = Model('destroyer', bevel_r=.07, ao_dist=4.0, seed=9, pad=2)
    naval_mats(m)
    m.mats['wbar'] = base('2b3033', .5)
    b = m.part('body')
    b.defaults = dict(mat='sup')
    #        yd     yw     yk     bd    bw    zd    zk
    key = [(-49.0, -48.6, -46.5, 5.60, 5.10, 4.30, -.9),
           (-44.0, -44.0, -43.0, 5.95, 5.60, 4.30, -2.2),
           (-36.0, -36.0, -36.0, 6.30, 6.05, 4.35, -3.6),
           (-24.0, -24.0, -24.0, 6.48, 6.30, 4.45, -4.2),
           (-10.0, -10.0, -10.0, 6.50, 6.32, 4.60, -4.3),
           (4.0, 4.0, 4.0, 6.50, 6.20, 4.90, -4.3),
           (16.0, 15.6, 15.5, 6.35, 5.50, 5.45, -4.3),
           (26.0, 25.0, 25.0, 5.90, 4.20, 6.05, -4.3),
           (34.0, 32.4, 32.0, 5.05, 2.80, 6.65, -4.3),
           (40.5, 38.0, 37.0, 3.85, 1.55, 7.20, -4.2),
           (45.3, 42.0, 40.5, 2.25, .62, 7.65, -3.6),
           (49.0, 45.2, 43.0, .0, .0, 8.05, -2.6)]
    yk_ = [r[0] for r in key]
    dz = lambda y: float(np.interp(y, yk_, [r[5] for r in key]))
    hb = lambda y: float(np.interp(y, yk_, [r[3] for r in key]))
    ship_hull(b, key, 7, 5, 4, [None, None, [0, 2, 5, 7, 9, 11]], [None, [0, 2, 4, 5, 7, 9], [0, 3, 5, 9]], splits=(3, 5), pu=.7, flare=1.6, hull_smooth=40, hull_td=1.15, dsplit=(3, 7))
    # sonar soğanı
    b.lathe((0, 45.0, -3.7), (0, -1, 0), [(0, 0), (.5, .75), (1.8, 1.25), (4.0, 1.2), (7.0, .6), (9.0, .1)], seg=(12, 8, 5), mat='hull', lod=1, smooth=80, td=.6)
    # yalpa omurgası, şaft, pervane, dümen
    b.hull([(6.0 + dx, y, z) for dx, z in ((-.6, -2.5), (.25, -3.2), (-.6, -2.65)) for y in (-14, 12)], mat='hull', sym=True, lod=1, td=.4)
    for sx in (-1, 1):
        b.cyl((sx * 2.8, -28, -3.6), (sx * 2.8, -42.4, -4.0), .28, seg=(8, 5, 3), lod=1, mat='hull', caps='', td=.4)
        b.hull([(sx * 2.8 + dx, y, z) for dx in (-.1, .1) for y, z in ((-40, -2.6), (-41.2, -2.6), (-40.6, -4.0), (-41.4, -4.0))], mat='hull', lod=1, td=.4)
        b.lathe((sx * 2.8, -43.4, -4.0), (0, 1, 0), [(0, 0), (.4, .35), (1.0, .42), (1.0, 0)], seg=(10, 6, 4), lod=1, mat='brass', td=.6)
        for k in range(5):
            a = k * 2 * math.pi / 5
            d, t = np.array([math.cos(a), 0, math.sin(a)]), np.array([-math.sin(a), 0, math.cos(a)])
            c = np.array([sx * 2.8, -42.9, -4.0])
            Y = np.array([0, 1.0, 0])
            r0 = [c + d * .35 - t * .25 - Y * .25, c + d * .35 + t * .25 + Y * .25, c + d * 1.2 + t * .65 + Y * .3, c + d * 1.85 + t * .15, c + d * 1.3 - t * .5 - Y * .3]
            nn = np.cross(d, nrm(t + Y)) * .05
            b.link([q + nn for q in r0], [q - nn for q in r0], lod=0, mat='brass', key='blade', td=.6)
        b.hull([(sx * 2.8 + dx, y, z) for dx in (-.18, .18) for y, z in ((-44.6, -1.5), (-46.8, -1.5), (-44.8, -4.6), (-46.4, -4.6))], mat='hull', lod=1, td=.4)
    # baş küpeştesi / dalgakıran
    fe = [q for q in edge_path(key, 37, 48.9, .02)]
    A = [(max(x, .06), y, z) for x, y, z in fe]
    T = [(max(x + .12, .1), y + .12, z + .95) for x, y, z in fe]
    b.grid([A, T], mat='hull', sym='u', lod=1, face=(1, 0, 0))
    b.grid([[(max(x - .14, .0), y - .05, z) for x, y, z in A], [(max(x - .14, 0), y - .05, z) for x, y, z in T]], mat='hull', sym=True, lod=1, face=(-1, 0, 0))
    b.tube([(0, 48.95, 7.8), (0, 49.05, 9.0)], .16, seg=(6, 4, 3), mat='hull', lod=1, caps=True)
    b.link([(0, 41.5, dz(41.5)), (3.0, 39.8, dz(39.8)), (3.0, 39.6, dz(39.8)), (0, 41.3, dz(41.5))], [(0, 41.9, dz(41.5) + .8), (3.0, 40.1, dz(39.8) + .7), (3.0, 39.95, dz(39.8) + .7), (0, 41.75, dz(41.5) + .8)], sym=True, lod=1, mat='hull')
    # demir, ırgat, baba
    for sx in (-1, 1):
        b.cyl((sx * 1.0, 43.4, dz(43.4)), (sx * 1.0, 43.4, dz(43.4) + .7), .36, .28, seg=(10, 6, 4), lod=1, mat='dark', bev=.06, key='cap')
        b.tube([(sx * 1.0, 43.6, dz(43.6) + .12), (sx * .9, 45.4, dz(45.4) + .12), (sx * .7, 46.6, dz(46.6) + .08)], .09, seg=(5, 3, 3), lod=0, mat='dark')
        y, x = 44.6, 1.75
        b.box((sx * 2.05, 44.2, 5.3), (.25, .8, 1.3), lod=1, mat='dark', bevel=.08, rot=(0, sx * 28, sx * 26))
    for y in (-46.5, -30.5, -8, 12.5, 31, 38):
        x, z = hb(y) - .75, dz(y)
        for d in (-.35, .35):
            b.cyl((x, y + d, z), (x, y + d, z + .5), .16, seg=(7, 5, 3), sym=True, lod=0, mat='dark', key='bol')
    # --- baş topu
    gy = 33.2
    gz = dz(gy)
    b.lathe((0, gy, gz - .1), (0, 0, 1), [(0, 2.35), (.45, 2.2), (.45, 1.2)], seg=(20, 12, 7), lod=1)
    t = m.part('turret', (0, gy, gz + .35))
    z0 = gz + .40
    G = [(1.35, 2.0, z0), (1.75, .9, z0), (1.75, -2.2, z0), (.75, 1.55, z0 + 1.75), (1.05, .55, z0 + 2.25), (1.15, -1.9, z0 + 2.15), (1.45, 2.15, z0 + .5), (1.95, .8, z0 + .65), (1.95, -2.3, z0 + .65)]
    t.hull([(sx * x, gy + y, z) for sx in (-1, 1) for x, y, z in G], bevel=.05, lod=2, mat='sup', fx={'u': [('lines', 0, 0, 1, 1, 2, 2, .02)], 'r': [('panel', .15, .15, .5, .8, .03)], 'l': [('panel', .15, .15, .5, .8, .03)], 'b': [('door', .3, .06, .7, .9)]})
    t.box((.62, gy + .6, z0 + 2.3), (.4, .5, .3), lod=0, mat='dark', bevel=.04)
    g = m.part('barrel', (0, gy + 1.3, z0 + 1.05), parent='turret')
    c = np.array([0, gy + 1.3, z0 + 1.05])
    g.box(c + (0, .45, 0), (.85, .7, .95), lod=1, mat='dark', bevel=.12, top=(.8, .8))
    g.lathe(c + (0, .7, 0), (0, 1, 0), [(0, .30), (.6, .27), (.65, .2), (2.8, .16), (2.8, .19), (3.1, .19), (3.1, .15), (6.1, .115), (6.1, .15), (6.5, .15), (6.5, .07), (6.2, .064), (6.2, 0)], seg=(12, 8, 5), lod=2, mat='sup', keep1=[0, 2, 3, 6, 7, 8, 9, 10, 12], keep2=[0, 3, 9], td=1.6)
    g.empty('muzzle', c + (0, 7.3, 0))
    # --- VLS
    vy0, vy1 = 22.6, 29.6
    vz = dz(29) + .75
    b.hull([(sx * x, y, z) for sx in (-1, 1) for x, y, z in ((3.5, vy1 + .3, dz(29) - .3), (3.5, vy0, dz(22) - .4), (3.2, vy1, vz), (3.2, vy0, vz))], lod=2, bevel=.05, mat='sup')
    for i in range(8):
        for j in range(4):
            x, y = (j - 1.5) * 1.42, vy1 - .75 - i * .80
            b.box((x, y, vz + .05), (1.18, .66, .12), lod=1 if True else 0, mat='sup', drop='d', key='vls', bevel=.03, td=2.5, fx={'u': [('panel', .05, .08, .95, .92, .02), ('lines', .05, .08, .95, .92, 2, 1, .015), ('rect', .44, .3, .56, .7, rgb('3a3f41'), .6)]})
    b.empty('muzzle2', (0, 26.2, vz + .6))
    # --- ön üst yapı
    base_z = lambda y: dz(y) - .25
    H1 = [(6.05, 20.0, base_z(20)), (6.35, 14, base_z(14)), (6.45, -1.5, base_z(-1.5)), (2.4, 22.2, base_z(22)), (5.0, 16.8, 10.6), (5.1, -.6, 10.6), (2.0, 18.9, 10.6)]
    b.hull([(sx * x, y, z) for sx in (-1, 1) for x, y, z in H1], lod=2, bevel=.08, drop='d', fx={'u': []})
    H2 = [(4.7, 15.4, 10.55), (4.8, 3.0, 10.55), (1.9, 17.3, 10.55), (4.35, 14.0, 13.5), (4.4, 3.6, 13.5), (1.75, 15.7, 13.5), (4.9, 15.2, 12.0), (4.95, 3.1, 12.0), (2.0, 17.2, 12.0)]
    b.hull([(sx * x, y, z) for sx in (-1, 1) for x, y, z in H2], lod=2, bevel=.06, drop='d')
    b.hull([(sx * x, y, z) for sx in (-1, 1) for x, y, z in ((4.6, 14.3, 13.45), (4.6, 3.4, 13.45), (1.85, 16.1, 13.45), (4.5, 14.2, 13.7), (4.5, 3.5, 13.7), (1.8, 15.9, 13.7))], lod=1, bevel=.03)
    # köprü camları
    front = [(2.0, 17.2, 12.0), (-2.0, 17.2, 12.0), (-1.75, 15.7, 13.5), (1.75, 15.7, 13.5)]
    diag = [(4.9, 15.2, 12.0), (2.0, 17.2, 12.0), (1.75, 15.7, 13.5), (4.35, 14.0, 13.5)]
    side = [(4.95, 3.1, 12.0), (4.9, 15.2, 12.0), (4.35, 14.0, 13.5), (4.4, 3.6, 13.5)]
    for i in range(4):
        b.plate(front, (.03 + i * .243, .2, .03 + i * .243 + .21, .8), .03, mat='glass', lod=2 if i % 1 == 0 else 1)
    for i in range(3):
        b.plate(diag, (.04 + i * .32, .2, .04 + i * .32 + .28, .8), .03, mat='glass', lod=2, sym=True)
    for i in range(3):
        b.plate(side, (.72 + i * .092, .2, .72 + i * .092 + .078, .8), .03, mat='glass', lod=2, sym=True)
    # köprü kanatları
    b.box((5.45, 13.3, 10.75), (1.5, 2.8, .25), sym=True, lod=1, bevel=.03, mat='sup')
    b.rail([(5.0, 14.7, 10.88), (6.15, 14.7, 10.88), (6.15, 11.9, 10.88), (5.0, 11.9, 10.88)], 1.1, 1.4, .035, 1, sym=True)
    b.tube([(5.75, 14.2, 10.88), (5.75, 14.2, 12.0)], .05, seg=(6, 4, 3), sym=True, lod=0, mat='dark')
    b.cyl((5.75, 13.95, 12.2), (5.75, 14.45, 12.2), .24, seg=(10, 6, 4), sym=True, lod=0, mat='dark')
    # sabit faz dizinli radar yüzleri
    for q in ([(2.4, 22.2, base_z(22)), (-2.4, 22.2, base_z(22)), (-2.0, 18.9, 10.6), (2.0, 18.9, 10.6)],):
        pass
    dg = [(6.05, 20.0, base_z(20)), (2.4, 22.2, base_z(22)), (2.0, 18.9, 10.6), (5.0, 16.8, 10.6)]
    aft = [(6.45, -1.5, base_z(-1.5)), (6.35, 14, base_z(14)), (5.0, 16.8, 10.6), (5.1, -.6, 10.6)]

    def octo(q, s, t, r):
        q = np.array(q, float)
        P = lambda a, c_: (q[0] * (1 - a) + q[1] * a) * (1 - c_) + (q[3] * (1 - a) + q[2] * a) * c_
        c_ = P(s, t)
        n = nrm(np.cross(q[1] - q[0], q[3] - q[0]))
        u, v = basis(n)
        ring = [c_ + (u * math.cos(k * math.pi / 4 + math.pi / 8) + v * math.sin(k * math.pi / 4 + math.pi / 8)) * r for k in range(8)]
        b.link([p_ - n * .02 for p_ in ring], [c_ + (p_ - c_) * .94 + n * .14 for p_ in ring], drop=('lo',), lod=1, mat='wbar', sym=True, td=1.5, fx={'hi': [('lines', 0, 0, 1, 1, 8, 8, .02)]}, names={8: 'lo', 9: 'hi'})
    octo(dg, .5, .55, 1.55)
    # yan ayrıntılar: kapı, ızgara, lomboz
    side1 = [(6.45, -1.5, base_z(-1.5)), (6.35, 14, base_z(14)), (5.0, 14, 10.6), (5.1, -.6, 10.6)]

    def on(q, s, z):
        q = np.array(q, float)
        lo, hi = q[0] * (1 - s) + q[1] * s, q[3] * (1 - s) + q[2] * s
        k = (z - lo[2]) / (hi[2] - lo[2])
        return lo + (hi - lo) * k
    n1 = nrm(np.cross(np.array(side1[1]) - side1[0], np.array(side1[3]) - side1[0]))
    for s in (.12, .5, .88):
        door(b, on(side1, s, dz(s * 15) + .05), n1, 1.0, 2.0, sym=True, lod=1 if s == .5 else 0)
    for s, w_, z, h_ in ((.28, 1.8, 7.6, 1.3), (.70, 2.2, 7.6, 1.3), (.3, 1.2, 9.2, .7)):
        c_ = on(side1, s, z)
        u, v = basis(n1)
        b.plate([c_ - u * w_ / 2, c_ + u * w_ / 2, c_ + u * w_ / 2 + v * h_, c_ - u * w_ / 2 + v * h_], h=.08, lod=0, sym=True, td=1.6, fx={'u': [('grille', .05, .06, .95, .94, 8, 'h')]})
    for s in np.linspace(.08, .92, 8):
        c_ = on(side1, s, 9.0)
        b.cyl(c_, c_ + n1 * .05, .2, seg=(8, 5, 3), sym=True, lod=0, mat='glass', caps='1')
    # yürüme galerisi çizgisi (çıkıntı)
    # --- direk
    M1 = [(1.9, 11.5, 13.6), (1.9, 7.5, 13.6), (.75, 9.6, 20.2), (.75, 8.2, 20.2)]
    b.hull([(sx * x, y, z) for sx in (-1, 1) for x, y, z in M1], lod=2, bevel=.05, drop='d', fx={'*': [('lines', 0, 0, 1, 1, 1, 4, .03)]})
    for z, w_ in ((16.2, 5.6), (18.4, 4.4)):
        b.box((0, 9.0, z), (w_, .5, .18), lod=1, bevel=.03)
        for sx in (-1, 1):
            b.cyl((sx * w_ * .48, 9.0, z), (sx * w_ * .48, 9.0, z + .75), .14, seg=(7, 5, 3), lod=0, mat='white', key='esm')
            b.cyl((sx * w_ * .33, 9.0, z), (sx * w_ * .33, 9.0, z - .6), .16, .1, seg=(7, 5, 3), lod=0, mat='dark', key='esm2')
    b.box((0, 9.9, 17.2), (2.2, 1.6, .16), lod=1, bevel=.03)
    b.box((0, 10.4, 17.75), (1.2, .5, .7), lod=1, bevel=.08, mat='white')
    b.cyl((0, 8.9, 20.1), (0, 8.9, 20.75), .55, .45, seg=(12, 8, 5), lod=1)
    b.cyl((0, 7.9, 20.0), (0, 7.9, 26.0), .13, .04, seg=(6, 4, 3), lod=2, mat='sup')
    b.lathe((0, 7.9, 22.6), (0, 0, 1), [(0, .13), (.1, .5), (.5, .5), (.6, .13)], seg=(10, 6, 4), lod=1, mat='white')
    b.box((0, 7.9, 24.2), (2.6, .1, .1), lod=0)
    # döner hava arama radarı
    r = m.part('radar', (0, 8.9, 20.8))
    r.cyl((0, 8.9, 20.75), (0, 8.9, 21.2), .3, seg=(10, 6, 4), lod=1, mat='dark')
    r.hull([(sx * x, 8.9 + y, z) for sx in (-1, 1) for x, y, z in ((2.7, .15, 21.2), (2.7, -.12, 21.2), (2.5, -.1, 22.5), (2.5, -.35, 22.5))], lod=2, bevel=.05, mat='sup', fx={'f': [('lines', 0, 0, 1, 1, 10, 5, .03)], 'b': [('lines', 0, 0, 1, 1, 5, 2, .03)]})
    # aydınlatma radarları (SAM)
    for y, z in ((12.6, 13.7), (-20.0, 10.8)):
        b.cyl((0, y, z), (0, y, z + .8), .5, .4, seg=(10, 6, 4), lod=1)
        s_ = 1 if y > 0 else -1
        b.lathe((0, y - .3 * s_, z + 1.4), (0, s_, .12), [(0, .3), (.25, 1.05), (.35, 1.1), (.25, .9), (.12, .35), (.12, 0)], seg=(14, 8, 5), lod=1, mat='sup', keep1=[0, 2, 5])
        b.box((0, y - .3 * s_, z + 1.2), (1.3, .5, .9), lod=1, bevel=.08)
    # uydu kubbeleri
    for x, y, z, r_ in ((3.3, 5.2, 13.7, .85), (-3.3, 5.2, 13.7, .85), (2.6, -19.6, 10.75, .7), (-2.6, -19.6, 10.75, .7)):
        b.cyl((x, y, z), (x, y, z + .4), r_ * .55, seg=(8, 5, 4), lod=1)
        b.lathe((x, y, z + .35), (0, 0, 1), [(0, r_ * .75), (r_ * .5, r_), (r_ * 1.2, r_ * .85), (r_ * 1.65, r_ * .45), (r_ * 1.8, 0)], seg=(12, 7, 5), lod=1, mat='white', smooth=80, key=f'dome{r_}', keep2=[0, 1, 4])
    # --- baca bloğu
    F = [(3.4, -2.2, 4.4), (3.5, -13.0, 4.3), (2.5, -3.6, 12.6), (2.6, -11.0, 12.2)]
    b.hull([(sx * x, y, z) for sx in (-1, 1) for x, y, z in F], lod=2, bevel=.08, drop='d', fx={'r': [('grille', .12, .12, .45, .4, 9, 'h'), ('grille', .55, .12, .88, .4, 9, 'h'), ('lines', 0, 0, 1, 1, 4, 3, .03)], 'l': [('grille', .12, .12, .45, .4, 9, 'h'), ('grille', .55, .12, .88, .4, 9, 'h'), ('lines', 0, 0, 1, 1, 4, 3, .03)]})
    b.hull([(sx * x, y, z) for sx in (-1, 1) for x, y, z in ((2.55, -4.2, 12.4), (2.6, -10.6, 12.1), (2.3, -4.8, 13.5), (2.35, -10.2, 13.2))], lod=1, bevel=.05, mat='dark')
    for y in (-6.0, -8.8):
        for sx in (-1, 1):
            b.cyl((sx * 1.05, y, 13.0), (sx * 1.05, y - .15, 14.1), .75, seg=(12, 7, 5), lod=1, mat='dark', caps='', key='pipe')
            b.cyl((sx * 1.05, y, 13.6), (sx * 1.05, y - .02, 13.75), .72, seg=(10, 7, 5), lod=1, mat='black', caps='1', key='pipeb')
    b.empty('exhaust', (0, -7.5, 14.2))
    fs = [(3.5, -13.0, 4.3), (3.4, -2.2, 4.4), (2.5, -3.6, 12.6), (2.6, -11.0, 12.2)]
    b.plate(fs, (.03, .70, .97, .86), .05, mat='team', lod=2, sym=True)
    # --- gemisavar füze kanisterleri (baca-hangar arası)
    for sx in (-1, 1):
        for k in range(2):
            for l_ in range(2):
                a = np.array([-sx * 2.0, -14.6 - k * 1.0, 5.3 + l_ * .85])
                d = nrm(np.array([sx, 0, .28]))
                b.cyl(a, a + d * 4.6, .36, seg=(8, 5, 4), lod=1, mat='sup', key='asm', bev=.05)
    b.box((0, -15.1, 4.9), (3.4, 2.4, .9), lod=1, mat='dark')
    # --- hangar
    K = [(5.6, -17.6, 4.3), (5.75, -28.5, 4.2), (4.75, -18.2, 10.9), (4.85, -28.0, 10.7)]
    b.hull([(sx * x, y, z) for sx in (-1, 1) for x, y, z in K], lod=2, bevel=.08, drop='d', fx={'u': [('lines', 0, 0, 1, 1, 4, 4, .03)]})
    hq = [(-5.75, -28.5, 4.2), (5.75, -28.5, 4.2), (4.85, -28.0, 10.7), (-4.85, -28.0, 10.7)]
    b.plate(hq, (.10, .04, .66, .84), .08, lod=1, td=1.5, fx={'u': [('lines', 0, 0, 1, 1, 1, 12, .04), ('panel', .02, .02, .98, .98, .05)]})
    door(b, (3.9, -28.45, 4.35), (0, -1, .075), 1.0, 2.0, lod=1)
    b.plate(hq, (.70, .52, .92, .72), .06, mat='glass', lod=1)
    ks = [(5.75, -28.5, 4.2), (5.6, -17.6, 4.3), (4.75, -18.2, 10.9), (4.85, -28.0, 10.7)]
    n2 = nrm(np.cross(np.array(ks[1]) - ks[0], np.array(ks[3]) - ks[0]))
    for s in (.2, .75):
        door(b, on(ks, s, 4.6), n2, 1.0, 2.0, sym=True, lod=0)
    u, v = basis(n2)
    c_ = on(ks, .48, 6.2)
    b.plate([c_ - u * 1.4, c_ + u * 1.4, c_ + u * 1.4 + v * 1.6, c_ - u * 1.4 + v * 1.6], h=.08, lod=0, sym=True, td=1.5, fx={'u': [('grille', .04, .05, .96, .95, 9, 'h')]})
    b.plate(ks, (.12, .62, .48, .86), .05, mat='team', lod=2, sym=True)
    # CIWS (hangar üstü ve köprü önü)
    for p_, dr in (((0, -24.5, 10.8), -1), ((0, 19.0 - 2.3 + .4, 10.6), 1)):
        p_ = np.array(p_)
        if dr > 0:
            p_ = np.array([0, 18.0, 10.6])
        b.cyl(p_, p_ + (0, 0, .5), 1.0, .9, seg=(14, 8, 5), lod=1)
        b.box(p_ + (0, 0, 1.1), (1.5, 1.5, 1.2), lod=1, bevel=.08, top=(.75, .85))
        b.lathe(p_ + (0, 0, 1.6), (0, 0, 1), [(0, .5), (.9, .5), (1.25, .35), (1.4, 0)], seg=(12, 7, 5), lod=1, mat='white', smooth=60, key='ciws')
        b.cyl(p_ + (0, .5 * dr, 1.1), p_ + (0, 2.5 * dr, 1.25), .17, .14, seg=(9, 6, 4), lod=1, mat='gun')
    # --- filikalar (RHIB) ve matafora
    for sx in (-1, 1):
        rhib(b, (sx * 5.0, -7.4, 5.15), 1.0, 6.4)
        for y in (-5.4, -9.6):
            b.tube([(sx * 4.0, y, 4.6), (sx * 3.95, y, 7.2), (sx * 4.5, y, 7.9), (sx * 5.3, y, 7.8)], .13, seg=(6, 4, 3), lod=1, mat='sup', smooth=40)
            b.bar((sx * 5.3, y, 7.8), (sx * 5.3, y, 5.9), .03, mat='dark')
        # torpido kovanı (üçlü)
        for k in range(3):
            q = np.array([sx * (5.35 - .45 * (k % 2)), -15.0, 5.0 + .42 * (k // 2) + (.0 if k < 2 else .0)])
            q = np.array([sx * (5.3 + (-.26, .26, 0)[k]), -16.6, 5.25 + (0, 0, .46)[k]])
            b.cyl(q, q + (0, 3.6, 0), .24, seg=(9, 5, 4), lod=1 if k == 2 else 0, mat='sup', bev=.04, key='tt')
        b.box((sx * 5.3, -15.0, 4.8), (.7, 1.2, .5), lod=0, mat='dark')
        for y in (1.5, 3.3, 5.1, -20.0, -22, -24):
            if y > 0:
                liferaft(b, (sx * 6.15, y, 6.2) if False else (sx * 4.2, y - 2.6 + 1.6, 10.95), (0, 1, 0), 1.5, .38, lod=0)
            else:
                liferaft(b, (sx * 3.9, y - 1, 11.15), (0, 1, 0), 1.5, .38, lod=1 if y == -22 else 0)
        # şaft bacası kapakları, güverte sandıkları
        b.box((sx * 4.9, 31.0, dz(31) + .25), (.9, 1.4, .5), lod=0, bevel=.05, key='lk')
        b.box((sx * 4.4, -20 + 23.5, 11.0), (.9, 1.8, .7), lod=0, bevel=.05, key='lk2')
    # kaptan köşkü arkası küçük baca/oda
    b.box((0, .9, 11.4), (5.0, 2.6, 1.7), lod=1, bevel=.06, top=(.9, .9), drop='d', fx={'b': [('door', .4, .04, .6, .9)]})
    # merdivenler
    for sx in (-1, 1):
        b.link([(sx * 4.4, -29.0, 4.35), (sx * 5.1, -29.0, 4.35), (sx * 5.1, -28.9, 4.2), (sx * 4.4, -28.9, 4.2)], [(sx * 4.4, -28.6, 4.36), (sx * 5.1, -28.6, 4.36), (sx * 5.1, -28.5, 4.2), (sx * 4.4, -28.5, 4.2)], lod=0)
    # korkuluklar
    b.rail(edge_path(key, 23.0, 37.0, .12), 1.1, 2.6, .035, 1, sym=True)
    b.rail(edge_path(key, -27.5, -2.0, .12), 1.1, 2.6, .035, 1, sym=True)
    b.rail([(4.95, -.4, 10.6), (4.9, 15.2, 10.6)], 1.0, 2.2, .03, 1, sym=True)
    b.rail([(4.35, 3.7, 13.7), (4.35, 14.0, 13.7), (1.7, 15.7, 13.7)], .9, 2.0, .03, 1, sym=True)
    b.rail([(0, -28.0, 10.72), (4.75, -28.0, 10.72), (4.68, -18.4, 10.9), (0, -18.4, 10.9)], .95, 2.2, .03, 1, sym=True)
    b.rail([(.95, 10.6, 17.28), (.95, 9.2, 17.28)], .8, 1.4, .025, 1, sym=True)
    # güverte ayrıntıları: mantar havalandırma, hidrant dolabı, kapak, merdiven, projektör
    for x, y in ((3.9, 39.0), (4.9, 35.5), (2.2, 39.0), (5.5, 21.5), (5.7, -13.6)):
        b.lathe((x, y, dz(y)), (0, 0, 1), [(0, .16), (.55, .16), (.55, .34), (.7, .34), (.82, 0)], seg=(9, 5, 4), sym=True, lod=0, mat='sup', key='vent')
    for x, y in ((0, 38.6), (3.6, 21.0), (0, 31.0 - 1.0 + .2)):
        b.box((x, y, dz(y) + .16), (1.1, 1.1, .34), lod=0, sym=x > 0, bevel=.05, key='dh', drop='d', fx={'u': [('panel', .08, .08, .92, .92, .03)]})
    for s in (.2, .62):
        c_ = on(side1, s, 5.9)
        for k in range(9):
            q = on(side1, s, 5.6 + k * .55)
            b.bar(q + n1 * .14 + np.array([0, -.24, 0]), q + n1 * .14 + np.array([0, .24, 0]), .025, sym=True, mat='dark')
        for d in (-.24, .24):
            b.bar(on(side1, s, 5.2) + n1 * .14 + np.array([0, d, 0]), on(side1, s, 10.6) + n1 * .14 + np.array([0, d, 0]), .03, sym=True, mat='dark')
    for s, z in ((.40, 6.4), (.60, 6.4), (.06, 7.4)):
        c_ = on(side1, s, z)
        u, v = basis(n1)
        b.plate([c_ - u * .35, c_ + u * .35, c_ + u * .35 + v * .9, c_ - u * .35 + v * .9], h=.22, taper=.05, sym=True, lod=0, mat='red' if s == .06 else 'sup', key='cab%s' % (s == .06), td=1.4, fx={'u': [('panel', .1, .1, .9, .9, .02)]})
    # borda boru hattı ve kablo kanalı
    b.tube([on(side1, .02, 10.1) + n1 * .08, on(side1, .98, 10.1) + n1 * .08], .06, seg=(5, 3, 3), sym=True, lod=0, mat='sup')
    # baca egzoz ızgara çerçevesi, köprü sileceği, sis düdüğü
    for i in range(4):
        x = -1.45 + i * .97
        b.bar((x, 16.86, 12.45), (x + .35, 16.25, 13.05), .02, mat='dark')
    b.cyl((.0, 14.6, 13.7), (0, 14.6, 14.5), .1, seg=(7, 5, 3), lod=0, mat='sup')
    b.lathe((0, 14.4, 14.6), (0, 1, 0), [(0, .08), (.5, .1), (.9, .28), (.8, 0)], seg=(10, 6, 4), lod=0, mat='dark')
    # helikopter güvertesi ağ çerçeveleri (dışa yatık)
    for y in np.arange(-47.5, -29, 3.0):
        x, z = hb(y), dz(y)
        x2 = hb(y + 2.7)
        b.link([(x, y, z - .05), (x + .0, y, z + .02), (x2, y + 2.7, z + .02), (x2, y + 2.7, z - .05)], [(x + .5, y, z + .25), (x + .5, y, z + .32), (x2 + .5, y + 2.7, z + .32), (x2 + .5, y + 2.7, z + .25)], sym=True, lod=0, mat='dark', key='net', td=.8)
    # bayrak direği
    b.tube([(0, -48.4, 4.3), (0, -49.0, 9.0)], .06, seg=(5, 3, 3), lod=1, mat='dark')
    b.link([(-.03, -48.95, 6.6), (-.03, -51.6, 6.4), (-.03, -51.6, 8.1), (-.03, -48.95, 8.4)], [(.03, -48.95, 6.6), (.03, -51.6, 6.4), (.03, -51.6, 8.1), (.03, -48.95, 8.4)], mat='team', lod=2)
    # kamçı antenler
    for sx in (-1, 1):
        b.tube([(sx * 4.2, 3.9, 13.6), (sx * 5.0, 3.5, 19.5)], .05, seg=(4, 3, 3), lod=0, mat='dark')
        b.tube([(sx * 4.5, -27.6, 10.7), (sx * 5.4, -28.0, 16.5)], .05, seg=(4, 3, 3), lod=0, mat='dark')
    b.empty('cockpit', (0, 14.5, 13.0))
    b.empty('seat', (0, 11.0, 11.0))
    b.empty('helipad', (0, -38.5, 4.35))
    for sx in (-1, 1):
        m.decal('D-571', (sx * 4.3, 37.0, 4.6), (sx, .3, -.4), 2.5, WHITE, up=(0, .05, 1), depth=3.0, cos=.35, parts=['body'])
        m.decal('D-571', (sx * 5.05, -20.6, 9.1), (sx, 0, .14), 1.1, WHITE, depth=1.0, parts=['body'])
    m.decal('TCG POYRAZ', (0, -48.9, 3.0), (0, -1, 0), .75, WHITE, depth=.8)

    def paint(c):
        plating(c, 6.0, 2.1, ('hull',), .03, .2)
        plating(c, 4.0, 2.6, ('sup',), .02, .12)
        sea_grime(c, boot_h=.55, rust=.3)
        ids = [i for i, n in enumerate(c.m.matnames) if n == 'deck']
        k = np.nonzero(np.isin(c.mid, ids))[0]
        P = c.P[k]
        px = 1 / c.ppm[k]

        def line(d, w):
            return np.clip((w - np.abs(d)) / px + .5, 0, 1)
        # heliport: daire, H, yaklaşma çizgisi
        y0 = -38.5
        a = line(np.hypot(P[:, 0], P[:, 1] - y0) - 5.0, .16)
        a = np.maximum(a, line(P[:, 0], .13) * (np.abs(P[:, 1] - y0) > 5) * (P[:, 1] < -29) * (P[:, 1] > -48))
        H = np.maximum(line(np.abs(P[:, 0]) - 1.1, .22) * (np.abs(P[:, 1] - y0) < 1.8), line(P[:, 1] - y0, .22) * (np.abs(P[:, 0]) < 1.1))
        a = np.maximum(a, H)
        a = np.maximum(a, line(np.abs(P[:, 0]) - 5.25, .12) * (P[:, 1] < -29) * (P[:, 1] > -47.6))
        a = np.maximum(a, np.maximum(line(P[:, 1] + 29.2, .12), line(P[:, 1] + 47.6, .12)) * (np.abs(P[:, 0]) < 5.25))
        c.C[k] = mix(c.C[k], WHITE[None], a * smooth(.25, .42, fbm(P * 1.5, 3, 91)) * .9)
        w = smooth(.5, .75, fbm(P * (.5, .3, 1), 4, 92))
        c.C[k] = mix(c.C[k], rgb('6b6258')[None], w * .3)
    m.paint = paint
    m.build()


if __name__ == '__main__':
    args = [a for a in sys.argv[sys.argv.index('--') + 1:] if not a.startswith('--')]
    for a in args:
        globals()[a]()
