# Dekor modelleri (cephe siperleri). Çalıştır: blender -b --factory-startup -P base_props.py -- [ad ...]
# Ölçüler shared/terrain.js PROP_SIZE [w, h, d]; orijin taban merkezinde. propBox tabanı 0.6 m gömülü: modeller de biraz gömülür.
import math
import os
import sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from base_lib import *
from base_models import run, prism, PI


def crate(m):
    m.box((0, 0, .06), (1.92, 1.92, 1.9), 'crate', ch=.035, skip='')
    for x in (-.7, 0, .7):  # palet ayağı
        m.box((x, 0, -.3), (.18, 1.9, .37), 'wood', skip='b')
    if m.lod < 2:
        for sx in (-1, 1):
            for sy in (-1, 1):  # köşe demirleri
                m.box((sx * .93, sy * .93, .04), (.14, .14, 1.94), 'steel', (.42, .43, .42), skip='b', ch=.02)
        for sx in (-1, 1):
            m.push(sx * .97, 0, 1.25)
            m.beam((0, -.22, 0), (sx * .05, -.18, .08), .04, tint=DGREY, sides=3)
            m.beam((sx * .05, -.18, .08), (sx * .05, .18, .08), .04, tint=(.5, .42, .28), sides=3)
            m.beam((0, .22, 0), (sx * .05, .18, .08), .04, tint=DGREY, sides=3)
            m.pop()
    if m.lod == 0:
        for z in (.55, 1.45):  # çember
            for f, a, b in (((0, 1), (.99, .985), (-.99, .985)), ((0, -1), (-.99, -.985), (.99, -.985)), ((1, 0), (.985, -.99), (.985, .99)), ((-1, 0), (-.985, .99), (-.985, -.99))):
                m.quad((*a, z), (*b, z), (*b, z + .07), (*a, z + .07), 'steel', (.36, .36, .35), (.1, .1, .8, .13))


def container(m):
    T = (.42, .17, .11)
    W, L, H = 2.44, 6.06, 2.59
    m.box((0, 0, 0), (W - .1, L - .1, H - .06), 'steel', T, side={'l': 'contside', 'r': 'contside', 'f': 'contdoor', 'k': 'corr'}, top='corr', skip='b')
    if m.lod < 2:
        s = .15
        for sx in (-1, 1):
            for sy in (-1, 1):
                m.box((sx * (W - s) / 2, sy * (L - s) / 2, 0), (s, s, H - .02), 'paint', T, skip='b', ch=.02)
                for z in (0, H - .13):  # köşe dökümü
                    m.box((sx * (W - .17) / 2, sy * (L - .19) / 2, z), (.19, .21, .135), 'steel', (.32, .14, .10), skip='')
            for z in (.0, H - .14):
                m.box((sx * (W - .1) / 2, 0, z), (.12, L - .3, .13), 'paint', T, skip='')
        for sy in (-1, 1):
            for z in (.0, H - .14):
                m.box((0, sy * (L - .1) / 2, z), (W - .3, .12, .13), 'paint', T, skip='')
    m.box((0, 0, -.4), (W - .3, L - .3, .45), 'black', skip='bt')
    if m.lod == 0:
        for x in (-.86, -.3, .3, .86):  # kapı kilit çubukları
            m.beam((x, L / 2 + .02, .16), (x, L / 2 + .02, H - .18), .045, reg='steel', tint=(.55, .55, .53), sides=4)
            for z in (.2, 1.25, H - .3):
                m.box((x, L / 2, z), (.14, .07, .09), 'steel', (.45, .44, .42), skip='k')
            m.beam((x, L / 2 + .06, 1.05), (x + .26, L / 2 + .06, 1.02), .05, tint=(.55, .55, .53), sides=4)
        for i in range(3):
            m.plate((W / 2 - .02, -2.3 + i * .32, 2.05), .24, .24, ('elec', 's_tehlike', 'num1')[i], -PI / 2, t=.03)


def sandbag(m):
    if m.lod == 2:
        m.box((0, 0, -.2), (3.9, 1.05, 1.36), 'bagwall', top='burlap', taper=(.97, .62), side={'l': 'burlap', 'r': 'burlap'})
        return
    L, W, H = .68, .42, .292
    rows = [(6, (-.31, .31), 0), (5, (-.24, .24), .3), (6, (.0,), 0), (5, (.02,), .3)]
    if m.lod == 1:
        for r, (n, ys, off) in enumerate(rows):
            w = (1.12, .96, .62, .52)[r]
            ln = n * .66
            m.box((off * .1, 0, r * H - (.15 if r == 0 else .02)), (ln, w, H + (.13 if r == 0 else 0)), 'bagwall', top='burlap', taper=(.985, .86), side={'l': 'burlap', 'r': 'burlap'})
        return
    for r, (n, ys, off) in enumerate(rows):
        for y in ys:
            for i in range(n):
                x = (i - (n - 1) / 2) * .655 + m.r.normal(0, .015)
                m.bag(x, y + m.r.normal(0, .02), r * H - (.04 if r == 0 else .02), L * 1.02, W * (1.3 if len(ys) == 2 else 1.45), H * 1.13, m.r.normal(0, .06), m.r.normal(0, .03))
    m.box((0, 0, -.35), (3.7, .9, .4), 'burlap', (.5, .48, .44), skip='bt')


def wall_ruin(m, a, b, hts, openings=(), th=.38, z0=-.3, inner='plaster'):
    """a->b yıkık duvar: hts yükseklik profili (kolon başına), openings: {kolon: (alt, üst)}."""
    a, b = V(*a, 0), V(*b, 0)
    d = b - a
    n = len(hts) - 1
    u = unit(d)
    nr = V(u[1], -u[0], 0) * th / 2
    Z = V(0, 0, 1)
    hits = dict(openings)
    for i in range(n):
        p, q = a + d * i / n, a + d * (i + 1) / n
        h0, h1 = hts[i], hts[i + 1]
        seg = [(z0, h0, h1)]
        if i in hits:
            lo, hi = hits[i]
            seg = ([(z0, lo, lo)] if lo > z0 else []) + ([(hi, h0, h1)] if min(h0, h1) > hi + .1 else [])
        uu = np.linalg.norm(q - p)
        s0 = (np.linalg.norm(d) * i / n) % 4
        for zb, t0, t1 in seg:
            for sg, reg in ((1, 'plaster'), (-1, inner)):
                P, Q = (p, q) if sg > 0 else (q, p)
                T0, T1 = (t0, t1) if sg > 0 else (t1, t0)
                off = nr * sg
                su = min(s0, 4 - uu) / 4
                box = (su, max(0, zb) / 5.2, su + uu / 4, max(t0, t1) / 5.2)
                w = max(t0, t1)
                f = lambda z: max(0, z) / 5.2
                m.poly([P + off + Z * zb, Q + off + Z * zb, Q + off + Z * T1, P + off + Z * T0], [uv_at(reg, box[0], f(zb)), uv_at(reg, box[2], f(zb)), uv_at(reg, box[2], f(T1)), uv_at(reg, box[0], f(T0))], (1, .97, .92))
            # kırık üst yüz tuğla görünür
            m.quad(p + nr + Z * t0, q + nr + Z * t1, q - nr + Z * t1, p - nr + Z * t0, 'brick', (1, .95, .9), (.1, .1, min(1, .1 + uu / 2.6), .1 + th / 2.6))
            if zb > z0:
                m.quad(q + nr + Z * zb, p + nr + Z * zb, p - nr + Z * zb, q - nr + Z * zb, 'conc', (.8, .8, .78), (.1, .1, .4, .2))
        # açıklık yan yüzleri
        for j, pt, sg in ((i - 1, p, 1), (i + 1, q, -1)):
            if i in hits and (j < 0 or j >= n or j not in hits):
                lo, hi = max(hits[i][0], z0), min(hits[i][1], h0 if sg > 0 else h1)
                A, B = (pt - nr, pt + nr) if sg > 0 else (pt + nr, pt - nr)
                m.quad(B + Z * lo, A + Z * lo, A + Z * hi, B + Z * hi, 'brick', WHITE, (.1, .1, .1 + th / 2.6, min(1, .1 + (hi - lo) / 2.6)))
    for pt, h, sg in ((a, hts[0], -1), (b, hts[-1], 1)):
        A, B = (pt + nr, pt - nr) if sg > 0 else (pt - nr, pt + nr)
        m.quad(A + Z * z0, B + Z * z0, B + Z * h, A + Z * h, 'brick', (1, .95, .9), (.1, 0, .1 + th / 2.6, min(1, (h - z0) / 2.6)))


def rubble(m, x, y, r, h, n=7, seed=0):
    """Moloz yığını: tümsek + blok parçaları."""
    k = 9 if m.lod == 0 else 6
    R = np.random.default_rng(seed)
    rim = [(x + r * (.8 + .4 * R.random()) * math.cos(2 * PI * i / k), y + r * (.8 + .4 * R.random()) * math.sin(2 * PI * i / k)) for i in range(k)]
    mid = [(x + (p[0] - x) * .5, y + (p[1] - y) * .5, h * (.55 + .5 * R.random())) for p in rim]
    top = (x, y, h * 1.05)
    uv = lambda p: uv_at('gravel', min(1, max(0, .5 + (p[0] - x) / 3.4)), min(1, max(0, .5 + (p[1] - y) / 3.4)))
    for i in range(k):
        j = (i + 1) % k
        a, b, c, d = (*rim[i], -.3), (*rim[j], -.3), mid[j], mid[i]
        m.poly([a, b, c, d], [uv(q) for q in (a, b, c, d)], (.95, .92, .86))
        m.poly([d, c, top], [uv(q) for q in (d, c, top)], (1, .97, .9))
    if m.lod < 2:
        for i in range(n if m.lod == 0 else n // 2):
            a, q = R.random() * 2 * PI, r * (.2 + .9 * R.random())
            s = .22 + .4 * R.random()
            m.push(x + q * math.cos(a), y + q * math.sin(a), h * max(0, .85 - q / r * .8), rz=R.random() * 3, rx=R.normal(0, .5), ry=R.normal(0, .4))
            m.box((0, 0, -.1), (s * 1.5, s, s * .7), ('brick', 'conc', 'plaster')[i % 3], skip='')
            m.pop()


def ruin(m):
    # taban 10 (x) x 8 (y), yükseklik 5
    if m.lod < 2:
        fr = [4.9, 4.6, 4.7, 3.7, 3.9, 2.6, 1.7, 1.9, .9]       # ön duvar
        bk = [1.2, 2.2, 2.0, 3.1, 3.4, 4.6, 4.4, 4.8, 4.9]       # arka duvar
        wall_ruin(m, (4.75, 3.75), (-4.75, 3.75), fr, {1: (1.0, 2.5), 3: (-.3, 2.4), 5: (1.0, 2.3)})
        wall_ruin(m, (-4.75, -3.75), (4.75, -3.75), bk, {2: (1.0, 1.7), 4: (1.0, 2.5), 6: (1.0, 2.5)})
        wall_ruin(m, (4.75, -3.55), (4.75, 3.55), [4.9, 4.4, 4.5, 3.2, 3.6, 4.7, 4.9], {2: (1.0, 2.5)})
        wall_ruin(m, (-4.75, 3.55), (-4.75, -3.55), [.9, 1.3, .7, .5, 1.1, 1.6, 1.2])
        # iç bölme + çökmüş döşeme
        wall_ruin(m, (1.4, 3.5), (1.4, -.6), [3.9, 3.4, 2.9, 1.7, .8], {1: (-.3, 2.2)}, .22)
        m.panel((-4.6, -3.6, .06), (4.6, -3.6, .06), (4.6, 3.6, .06), (-4.6, 3.6, .06), 'conc2', (.8, .77, .7))
        m.push(3.1, -1.7, 1.55, ry=.0, rx=.42)
        m.box((0, 0, 0), (2.9, 3.4, .22), 'conc', (.85, .84, .8), skip='')
        m.pop()
        if m.lod == 0:
            for x in (2.0, 2.6, 3.2, 3.8):  # donatı
                m.beam((x, -.2, 2.3), (x + .1, .55, 2.45 + .2 * math.sin(x * 5)), .035, reg='rust', sides=3)
            for i, (p, q) in enumerate((((-3.6, 3.4, 2.6), (-1.2, -2.0, .3)), ((3.9, -3.4, 4.3), (.9, 2.2, 3.3)), ((4.4, 1.0, 3.9), (1.5, 1.8, 3.1)), ((-2.4, -3.3, 2.2), (-3.6, .6, .3)))):
                m.beam(p, q, .17, .2, 'wood', (.55, .48, .42), caps=True)
    else:
        for c, s in (((3.0, 3.75, -.3), (3.6, .4, 4.9)), ((-1.2, 3.75, -.3), (4.6, .4, 3.4)), ((2.2, -3.75, -.3), (5, .4, 4.7)), ((-2.6, -3.75, -.3), (4.2, .4, 2.6)), ((4.75, 0, -.3), (.4, 7.5, 4.5)), ((-4.75, 0, -.3), (.4, 7.5, 1.4))):
            m.box(c, s, 'plaster', top='brick')
    rubble(m, -2.7, .2, 1.7, .85, 7, 3)
    rubble(m, 3.2, -2.3, 1.25, .7, 5, 5)
    rubble(m, -3.5, 2.6, 1.05, .7, 5, 8)
    if m.lod == 0:
        rubble(m, -.6, -2.7, 1.0, .5, 4, 11)


def rock(m):
    import bmesh
    from mathutils import noise
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=(4, 3, 2)[m.lod], radius=1)
    P = []
    planes = [unit(V(*m.r.normal(0, 1, 3))) for _ in range(15)]
    cut = [.66 + .24 * m.r.random() for _ in planes]
    for v in bm.verts:
        p = V(*v.co)
        for n, c in zip(planes, cut):  # düzlem kesikleri: kırık kaya yüzleri
            d = p @ n
            if d > c:
                p = p - n * (d - c) * .88
        o = Vector(p)
        k = noise.fractal(o * 1.7 + Vector((3, 1, 7)), 1.0, 2.0, 5) * .11 + noise.fractal(o * 5, 1.0, 2.0, 3) * .025
        p = p * (1 + k)
        p[2] += .05 * math.sin(p[2] * 16 + p[0] * 2) * .5
        P.append(p)
    P = np.array(P)
    lo, hi = P.min(0), P.max(0)
    P = (P - lo) / (hi - lo) - V(.5, .5, 0)
    P = P * V(4.9, 4.3, 4.2) - V(0, 0, .85)
    bm.verts.ensure_lookup_table()
    fs = [[v.index for v in f.verts] for f in bm.faces]
    N = np.zeros_like(P)
    for f in fs:
        fn = np.cross(P[f[1]] - P[f[0]], P[f[2]] - P[f[0]])
        for i in f:
            N[i] += fn
    bm.free()
    for f in fs:
        q = [P[i] for i in f]
        if max(p[2] for p in q) < -.35:
            continue
        fn = unit(np.cross(q[1] - q[0], q[2] - q[0]))
        ax = int(np.argmax(np.abs(N[f[0]] + N[f[1]] + N[f[2]])))
        uv = []
        for p in q:
            a, b = [(p[1], p[2]), (p[0], p[2]), (p[0], p[1])][ax]
            uv.append(uv_at('rock', min(1, max(0, .5 + a / 6)), min(1, max(0, (.2 + b / 6) if ax < 2 else .5 + b / 6))))
        nr = [unit(unit(N[i]) * .55 + fn * .45) for i in f]
        z = max(0, min(1, sum(p[2] for p in q) / 3 / 1.0))
        t = .72 + .28 * z
        m.poly(q, uv, (t, t * .985, t * .95), None, nr)


def barrier(m):
    # New Jersey kesiti, 3 m; uçları pahlı
    pf = [(.34, -.3), (.34, .10), (.30, .18), (.15, .46), (.09, 1.08), (.06, 1.1)]
    if m.lod == 2:
        pf = [(.34, -.3), (.30, .15), (.10, 1.1)]
    L = 1.49
    n = {0: 3, 1: 2, 2: 1}[m.lod]
    ln = [0]
    for a, b in zip(pf[:-1], pf[1:]):
        ln.append(ln[-1] + math.dist(a, b))
    c = 0
    for s in (1, -1):
        for i in range(n):
            x0, x1 = -L + c + 2 * (L - c) * i / n, -L + c + 2 * (L - c) * (i + 1) / n
            for k in range(len(pf) - 1):
                (y0, z0), (y1, z1) = pf[k], pf[k + 1]
                q = [(x1, y0, z0), (x0, y0, z0), (x0, y1, z1), (x1, y1, z1)] if s > 0 else [(x0, -y0, z0), (x1, -y0, z0), (x1, -y1, z1), (x0, -y1, z1)]
                m.quad(*q, 'conc2', (1.0, .99, .95), (i / n, ln[k] / 2, (i + 1) / n, ln[k + 1] / 2))
        if m.lod < 2:  # şerit levha
            f = lambda y0, z0, y1, z1, t: (y0 + (y1 - y0) * t, z0 + (z1 - z0) * t)
            a, b = f(.15, .46, .09, 1.08, .52), f(.15, .46, .09, 1.08, .90)
            e = .012
            q = [(1.25, a[0] + e, a[1]), (-1.25, a[0] + e, a[1]), (-1.25, b[0] + e, b[1]), (1.25, b[0] + e, b[1])]
            if s < 0:
                q = [(-p[0], -p[1], p[2]) for p in q]
            m.quad(*q, 'hazard', WHITE, (0, .05, 1, .5))
        else:
            q = [(1.25, .19, .66), (-1.25, .19, .66), (-1.25, .15, .95), (1.25, .15, .95)]
            m.quad(*(q if s > 0 else [(-p[0], -p[1], p[2]) for p in q]), 'hazard', WHITE, (0, .05, 1, .5))
    m.quad((-L, -pf[-1][0], 1.1), (L, -pf[-1][0], 1.1), (L, pf[-1][0], 1.1), (-L, pf[-1][0], 1.1), 'conc2', WHITE, (0, .1, 1, .15))
    for s in (-1, 1):
        for (y0, z0), (y1, z1) in zip(pf[:-1], pf[1:]):  # içbükey kesit: yatay dilimler
            pts = [(s * L, -s * y0, z0), (s * L, s * y0, z0), (s * L, s * y1, z1), (s * L, -s * y1, z1)]
            m.poly(pts, [uv_at('conc2', .5 + p[1], .05 + (p[2] + .3) / 3) for p in pts], (.85, .84, .8))
    if m.lod == 0:
        for x in (-.8, .8):  # kaldırma halkaları
            m.beam((x - .08, 0, 1.08), (x - .06, 0, 1.17), .03, reg='rust', sides=3)
            m.beam((x + .08, 0, 1.08), (x + .06, 0, 1.17), .03, reg='rust', sides=3)
            m.beam((x - .07, 0, 1.17), (x + .07, 0, 1.17), .03, reg='rust', sides=3)
        for s in (-1, 1):
            for z in (.25, .8):
                m.cyl((s * L, -.05, z), (s * (L + .01), -.05, z), .03, n=5, reg='rust')


def ptower(m):
    # 4 x 4 m taban, 11 m
    H, T = 7.6, (.62, .56, .48)
    b, t = 1.82, 1.45
    P = lambda sx, sy, z: V(sx * (b + (t - b) * z / H), sy * (b + (t - b) * z / H), z)
    C4 = [(-1, -1), (1, -1), (1, 1), (-1, 1)]
    for sx, sy in C4:
        m.beam(P(sx, sy, -.3), P(sx, sy, H), .24, .24, 'wood', T, sides=4)
        if m.lod < 2:
            m.box((sx * b, sy * b, -.3), (.42, .42, .5), 'conc', skip='b', ch=.05)
    for i in range(4):
        a, c = C4[i], C4[(i + 1) % 4]
        for k, (z0, z1) in enumerate(((.3, 3.7), (3.9, 7.3))):
            if m.lod == 2 and k:
                continue
            m.beam(P(*a, z0), P(*c, z1 if m.lod < 2 else 7.3), .13, .13, 'wood', T, sides=4 if m.lod == 0 else 3)
            if m.lod < 2:
                m.beam(P(*c, z0), P(*a, z1), .13, .13, 'wood', T, sides=4 if m.lod == 0 else 3)
        if m.lod < 2:
            m.beam(P(*a, 3.8), P(*c, 3.8), .16, .16, 'wood', T, sides=4 if m.lod == 0 else 3)
    m.box((0, 0, H), (3.96, 3.96, .2), 'wood', (.75, .68, .58), skip='')
    F = H + .2
    # korkuluk: tahta + kum torbası
    for i in range(4):
        m.push(0, 0, 0, rz=i * PI / 2)
        if i != 2:
            m.box((0, 1.9, F + .05), (3.8, .08, 1.05), 'wood', T, skip='b')
        else:
            for s in (-1, 1):
                m.box((s * 1.35, 1.9, F + .05), (1.1, .08, 1.05), 'wood', T, skip='b')
        m.pop()
    if m.lod < 2:
        m.bagline((1.7, 1.72), (-1.7, 1.72), 1, F + 1.05, W=.4)
        if m.lod == 0:
            m.bagline((-1.72, 1.4), (-1.72, -1.4), 1, F + 1.05, W=.4)
            m.bagline((1.72, -1.4), (1.72, 1.4), 1, F + 1.05, W=.4)
    for sx, sy in C4:
        m.beam((sx * 1.75, sy * 1.75, F), (sx * 1.75, sy * 1.75, 10.3), .15, .15, 'wood', T, sides=4 if m.lod == 0 else 3)
    # çatı: kırma sac
    o = 1.98
    R = [(-o, -o), (o, -o), (o, o), (-o, o)]
    for i in range(4):
        a, c = R[i], R[(i + 1) % 4]
        m.poly([(*a, 10.2), (*c, 10.2), (0, 0, 11.0)], [uv_at('roofmetal', 0, 0), uv_at('roofmetal', 1, 0), uv_at('roofmetal', .5, .55)], (.42, .44, .38))
        m.poly([(*c, 10.2), (*a, 10.2), (0, 0, 10.85)], [uv_at('wood', 0, 0), uv_at('wood', 1, 0), uv_at('wood', .5, .5)], (.4, .36, .32))
    if m.lod < 2:
        m.ladder((.0, -1.98, 0), 8.7, .5, rz=PI, tint=(.5, .44, .36))
        m.push(1.55, 1.8, F + 1.42, rz=-.5)  # projektör
        m.cyl((0, -.18, .12), (0, .2, .12), .2, .26, 12, 'steel', DGREY, caps='tb', capreg='lamp_w' if m.lod == 0 else None)
        m.pop()
        for s in (0, 1):
            m.plate((0, 1.95, F + .6), 1.5, .38, 's_askeri', t=.03) if s == 0 else None


BUILD = {'p_crate': crate, 'p_container': container, 'p_sandbag': sandbag, 'p_ruin': ruin, 'p_rock': rock, 'p_barrier': barrier, 'p_tower': ptower}
if __name__ == '__main__':
    run(BUILD)
