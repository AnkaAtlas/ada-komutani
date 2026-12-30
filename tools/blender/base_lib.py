# Bina/dekor ağ kurucusu ve GLB yazıcı. Blender ekseni: +X sağ, +Y ön, +Z yukarı -> glTF (x, z, -y).
import json
import math
import os
import struct
import sys
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from base_atlas import REG, SIZE

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(ROOT, 'client', 'public', 'models')
V = lambda *a: np.array(a, float)
TEAM = 'TEAM'
# Boya tonları (doğrusal çarpan)
WHITE = (1, 1, 1)
GREEN = (.23, .29, .17)
DGREEN = (.14, .18, .11)
SAND = (.62, .50, .32)
BLUE = (.10, .20, .33)
RED = (.50, .09, .06)
YELLOW = (.80, .46, .05)
GREY = (.40, .42, .42)
DGREY = (.13, .14, .145)
NAVY = (.16, .22, .28)
OCHRE = (.58, .36, .15)
CREAM = (.88, .80, .64)
# yapısal bölgeler döşeme sınırına oturur; gürültü bölgelerinde gerçek ölçek + rastgele kayma
NOISE = {'asphalt', 'rock', 'rust', 'burlap', 'gravel', 'camo', 'plaster', 'wline', 'yline', 'conc2', 'black', 'white', 'rubber', 'roofbit', 'brick', 'steel', 'paint', 'panelwhite', 'wood', 'grate'}


def unit(v):
    v = np.asarray(v, float)
    n = np.linalg.norm(v)
    return v / n if n > 1e-12 else v


def uv_at(reg, u, v):
    """Bölge içi 0..1 (v alttan) -> atlas UV (glTF: v üstten)."""
    x0, y0, x1, y1 = REG[reg][:4]
    return ((x0 + .5 + u * (x1 - x0 - 1)) / SIZE, (y1 - .5 - v * (y1 - y0 - 1)) / SIZE)


class Node:
    def __init__(s, name, origin=(0, 0, 0), parent=None):
        s.name, s.o, s.parent = name, V(*origin), parent
        s.tris = []  # (3 nokta, 3 uv, 3 normal, ton, takım?)


class Model:
    """Bir modelin bütün LOD'ları."""

    def __init__(s, name, seed=1):
        s.name = name
        s.nodes = {}
        s.empties = []
        s.cur = None
        s.lod = 0
        s.bagn = 3  # torba boyuna bölme (yakın dekorda 4)
        s.r = np.random.default_rng(seed)
        s.M = np.eye(4)
        s.stack = []

    # -------- düğümler; parça geometrisi DÜNYA koordinatında çizilir, yazarken orijin çıkarılır
    def begin(s, lod):
        s.lod = lod
        s.part('body')

    def part(s, part, origin=None, parent=None):
        if s.lod == 2:  # sözleşme: L2 tek body
            part, origin, parent = 'body', None, None
        n = f'L{s.lod}_{part}'
        if n not in s.nodes:
            s.nodes[n] = Node(n, origin or (0, 0, 0), f'L{s.lod}_{parent}' if parent else None)
        s.cur = s.nodes[n]

    def empty(s, name, pos, parent=None):
        if s.lod == 0:
            s.empties.append((f'L0_{name}', V(*pos), f'L0_{parent}' if parent else None))

    # -------- dönüşüm yığını
    def push(s, x=0, y=0, z=0, rz=0, rx=0, ry=0, sc=1):
        s.stack.append(s.M.copy())
        c, k = math.cos(rz), math.sin(rz)
        R = np.array([[c, -k, 0], [k, c, 0], [0, 0, 1]])
        c, k = math.cos(ry), math.sin(ry)
        R = R @ np.array([[c, 0, k], [0, 1, 0], [-k, 0, c]])
        c, k = math.cos(rx), math.sin(rx)
        R = R @ np.array([[1, 0, 0], [0, c, -k], [0, k, c]])
        m = np.eye(4)
        m[:3, :3] = R * sc
        m[:3, 3] = (x, y, z)
        s.M = s.M @ m

    def pop(s):
        s.M = s.stack.pop()

    # -------- temel yüzler
    def poly(s, pts, uvs, tint=WHITE, mat=None, nrm=None):
        """Dışbükey çokgen (dıştan bakınca saat yönünün tersi)."""
        p = [s.M[:3, :3] @ np.asarray(q, float) + s.M[:3, 3] for q in pts]
        if nrm is None:
            a = np.zeros(3)
            for i in range(1, len(p) - 1):
                a = a + np.cross(p[i] - p[0], p[i + 1] - p[0])
            if np.linalg.norm(a) < 1e-9:
                return
            ns = [unit(a)] * len(p)
        else:
            ns = [unit(s.M[:3, :3] @ np.asarray(q, float)) for q in nrm]
        for i in range(1, len(p) - 1):
            if np.linalg.norm(np.cross(p[i] - p[0], p[i + 1] - p[0])) < 1e-9:
                continue
            s.cur.tris.append(((p[0], p[i], p[i + 1]), (uvs[0], uvs[i], uvs[i + 1]), (ns[0], ns[i], ns[i + 1]), tint, mat == TEAM))

    def quad(s, a, b, c, d, reg, tint=WHITE, box=(0, 0, 1, 1), nrm=None, mat=None):
        """a sol alt, b sağ alt, c sağ üst, d sol üst; box: bölge içi u0,v0,u1,v1."""
        if reg == TEAM:
            reg, mat = 'white', TEAM
        u0, v0, u1, v1 = box
        s.poly([a, b, c, d], [uv_at(reg, u0, v0), uv_at(reg, u1, v0), uv_at(reg, u1, v1), uv_at(reg, u0, v1)], tint, mat, nrm)

    def tri(s, a, b, c, reg, tint=WHITE):
        """Üçgen; ölçekli düzlemsel UV."""
        a, b, c = V(*a), V(*b), V(*c)
        ux = unit(b - a)
        vy = unit(np.cross(np.cross(ux, c - a), ux))
        sw, sh = REG[reg][4:]
        P = [((q - a) @ ux, (q - a) @ vy) for q in (a, b, c)]
        mu = min(0, min(p[0] for p in P))
        W = max(max(p[0] for p in P) - mu, sw * .999)
        H = max(max(p[1] for p in P), sh * .999)
        s.poly([a, b, c], [uv_at(reg, (p[0] - mu) / W, p[1] / H) for p in P], tint)

    def panel(s, a, b, c, d, reg, tint=WHITE, grid=None, rot=False):
        """Dörtgeni bölgenin gerçek ölçüsünde karolara böler. rot: dokuyu 90 derece çevir."""
        a, b, c, d = map(lambda q: np.asarray(q, float), (a, b, c, d))
        W, H = max(np.linalg.norm(b - a), np.linalg.norm(c - d)), max(np.linalg.norm(d - a), np.linalg.norm(c - b))
        if reg == TEAM:
            nx, ny = grid or (1, 1)
            sw, sh = 1, 1
        else:
            sw, sh = REG[reg][4:]
            if rot:
                sw, sh = sh, sw
            if reg in NOISE:
                nx, ny = max(1, math.ceil(W / sw - .02)), max(1, math.ceil(H / sh - .02))
            else:
                nx, ny = max(1, round(W / sw)), max(1, round(H / sh))
            if grid:  # en az bu kadar böl / L1-L2'de en çok bu kadar
                nx, ny = grid
        P = lambda u, v: (a * (1 - u) + b * u) * (1 - v) + (d * (1 - u) + c * u) * v
        for j in range(ny):
            for i in range(nx):
                q = [P(i / nx, j / ny), P((i + 1) / nx, j / ny), P((i + 1) / nx, (j + 1) / ny), P(i / nx, (j + 1) / ny)]
                bx = (0, 0, 1, 1)
                if reg in NOISE:
                    fu, fv = min(1, W / nx / sw), min(1, H / ny / sh)
                    ou, ov = s.r.random() * (1 - fu), s.r.random() * (1 - fv)
                    bx = (ou, ov, ou + fu, ov + fv)
                elif reg != TEAM:  # yapısal: karodan küçükse kırp
                    fu = min(1, W / nx / sw) if W / nx < sw * .6 else 1
                    fv = min(1, H / ny / sh) if H / ny < sh * .6 else 1
                    bx = (0, 0, fu, fv)
                if rot:
                    u0, v0, u1, v1 = bx
                    s.poly(q, [uv_at(reg, v0, u1), uv_at(reg, v0, u0), uv_at(reg, v1, u0), uv_at(reg, v1, u1)], tint)
                else:
                    s.quad(*q, reg, tint, bx)

    # -------- katılar
    def box(s, c, size, reg, tint=WHITE, top=None, ttop=None, ch=0., skip='b', side=None, taper=(1, 1), rot=False):
        """c: taban merkezi (x,y,z alt), size (w,d,h). ch pah. skip: atlanacak yüzler (b t f k l r). f=+Y, k=-Y."""
        (x, y, z), (w, d, h) = c, size
        w2, d2 = w / 2, d / 2
        if s.lod > 0:
            ch = 0
        W2, D2 = w2 * taper[0], d2 * taper[1]
        B = [V(x - w2, y - d2, z), V(x + w2, y - d2, z), V(x + w2, y + d2, z), V(x - w2, y + d2, z)]
        T = [V(x - W2, y - D2, z + h), V(x + W2, y - D2, z + h), V(x + W2, y + D2, z + h), V(x - W2, y + D2, z + h)]
        top = top or reg
        ttop = ttop or tint
        side = side or {}
        faces = [('k', 0, 1), ('r', 1, 2), ('f', 2, 3), ('l', 3, 0)]
        if ch > 0:  # düşey ve üst kenar pahları
            ch = min(ch, w * .3, d * .3, h * .4)
            cen = V(x, y, 0)

            def inset(q, ax, k):
                e = q.copy()
                e[ax] += -math.copysign(k, q[ax] - cen[ax])
                return e
            for f, i, j in faces:
                ax = 0 if f in 'kf' else 1
                a, b, t0, t1 = inset(B[i], ax, ch), inset(B[j], ax, ch), inset(T[i], ax, ch), inset(T[j], ax, ch)
                dn = V(0, 0, ch)
                if f not in skip:
                    s.panel(a, b, t1 - dn, t0 - dn, side.get(f, reg), tint, rot=rot)
                    if 't' not in skip:
                        oa = 1 - ax
                        s.quad(t0 - dn, t1 - dn, inset(t1, oa, ch), inset(t0, oa, ch), side.get(f, reg), tint, (.1, .1, .3, .13))
                # köşe pahı: i köşesinde önceki yüzle arada
                pax = 1 - ax
                p0, q0 = inset(B[i], pax, ch), inset(B[i], ax, ch)
                p1, q1 = inset(T[i], pax, ch) - dn, inset(T[i], ax, ch) - dn
                if f not in skip or faces[faces.index((f, i, j)) - 1][0] not in skip:
                    s.quad(p0, q0, q1, p1, reg, tint, (.1, .1, .13, .3))
                    if 't' not in skip:
                        s.poly([p1, q1, inset(inset(T[i], ax, ch), pax, ch)], [uv_at(reg, .1, .1), uv_at(reg, .12, .1), uv_at(reg, .1, .12)], tint)
            T = [inset(inset(q, 0, ch), 1, ch) for q in T]
        else:
            for f, i, j in faces:
                if f not in skip:
                    s.panel(B[i], B[j], T[j], T[i], side.get(f, reg), tint, rot=rot)
        if 't' not in skip:
            s.panel(T[0], T[1], T[2], T[3], top, ttop)
        if 'b' not in skip:
            s.panel(B[1], B[0], B[3], B[2], reg, tint)

    def cyl(s, p0, p1, r0, r1=None, n=12, reg='paint', tint=WHITE, caps='t', capreg=None, smooth=True, tctint=None):
        """İki nokta arasında silindir/koni. caps: 't','b','tb',''."""
        p0, p1 = V(*p0), V(*p1)
        r1 = r0 if r1 is None else r1
        if s.lod == 1:
            n = max(5, int(n * .6))
        if s.lod == 2:
            n = max(4, int(n * .42))
        ax = unit(p1 - p0)
        t = unit(np.cross(ax, V(0, 1, 0) if abs(ax[1]) < .9 else V(1, 0, 0)))
        b = np.cross(ax, t)
        ring = lambda p, r: [p + (t * math.cos(a) + b * math.sin(a)) * r for a in np.linspace(0, 2 * math.pi, n + 1)]
        A, B = ring(p0, r0), ring(p1, r1)
        L = np.linalg.norm(p1 - p0)
        sw, sh = REG[reg][4:] if reg != TEAM else (1, 1)
        reps = max(1, round(2 * math.pi * max(r0, r1) / sw))
        m = max(1, math.ceil(n / reps))
        fu = min(1, 2 * math.pi * max(r0, r1) / reps / sw * 1.0)
        ny = max(1, round(L / sh)) if s.lod < 2 else 1
        fv = min(1, L / ny / sh)
        sl = (r0 - r1) / max(L, 1e-6)
        for j in range(ny):
            for i in range(n):
                q = [A[i] + (B[i] - A[i]) * (j / ny), A[i + 1] + (B[i + 1] - A[i + 1]) * (j / ny), A[i + 1] + (B[i + 1] - A[i + 1]) * ((j + 1) / ny), A[i] + (B[i] - A[i]) * ((j + 1) / ny)]
                k = i % m
                nr = None
                if smooth:
                    f = lambda a: t * math.cos(a) + b * math.sin(a) + ax * sl
                    a0, a1 = 2 * math.pi * i / n, 2 * math.pi * (i + 1) / n
                    nr = [f(a0), f(a1), f(a1), f(a0)]
                s.quad(*q, reg, tint, (k / m * fu, 0, (k + 1) / m * fu, fv), nr)
        cr = capreg or reg
        for flag, R, p, r in (('t', B, p1, r1), ('b', A, p0, r0)):
            if flag in caps and r > 1e-4:
                w = REG[cr][4] if cr != TEAM else 1
                k = min(.5, r / w) if capreg is None else .5
                uv = [uv_at('white' if cr == TEAM else cr, .5 + k * math.cos(a), .5 + k * math.sin(a)) for a in np.linspace(0, 2 * math.pi, n + 1)][:-1]
                pts = R[:-1]
                if flag == 'b':
                    pts, uv = pts[::-1], uv[::-1]
                s.poly(pts, uv, tctint or tint, TEAM if cr == TEAM else None)

    def lathe(s, c, prof, n=16, reg='paint', tint=WHITE, a0=0., a1=2 * math.pi, wall=False):
        """Düşey eksende döndürme; prof: [(r,z)...] aşağıdan yukarı dış yüz. Pürüzsüz."""
        if s.lod == 1:
            n = max(6, int(n * .55))
        if s.lod == 2:
            n = max(5, int(n * .35))
        c = V(*c)
        pn = []
        for i in range(len(prof)):
            a, b = prof[max(0, i - 1)], prof[min(len(prof) - 1, i + 1)]
            d = unit(V(b[0] - a[0], b[1] - a[1], 0))
            pn.append((d[1], -d[0]))
        ln = np.cumsum([0] + [math.dist(prof[i], prof[i + 1]) for i in range(len(prof) - 1)])
        sw, sh = REG[reg][4:]
        R = max(p[0] for p in prof)
        reps = max(1, round((a1 - a0) * R / sw))
        m = max(1, math.ceil(n / reps))
        pt = lambda i, a: c + V(prof[i][0] * math.cos(a), prof[i][0] * math.sin(a), prof[i][1])
        nm = lambda i, a: V(pn[i][0] * math.cos(a), pn[i][0] * math.sin(a), pn[i][1])
        for i in range(len(prof) - 1):
            v0 = (ln[i] / sh) % 1
            v1 = v0 + (ln[i + 1] - ln[i]) / sh
            if v1 > 1:
                v0, v1 = 0, min(1, v1 - v0)
            for j in range(n):
                a, b = a0 + (a1 - a0) * j / n, a0 + (a1 - a0) * (j + 1) / n
                k = j % m
                s.quad(pt(i, a), pt(i, b), pt(i + 1, b), pt(i + 1, a), reg, tint, (k / m, v0, (k + 1) / m, v1), [nm(i, a), nm(i, b), nm(i + 1, b), nm(i + 1, a)])

    def beam(s, p0, p1, w, h=None, reg='steel', tint=WHITE, sides=4, caps=False):
        """İnce çubuk; sides 3 ya da 4."""
        p0, p1 = V(*p0), V(*p1)
        h = h or w
        ax = unit(p1 - p0)
        t = unit(np.cross(ax, V(0, 0, 1) if abs(ax[2]) < .95 else V(0, 1, 0)))
        b = np.cross(t, ax)
        if sides == 3:
            cs = [(-.5, -.3), (.5, -.3), (0, .6)]
        else:
            cs = [(-.5, -.5), (.5, -.5), (.5, .5), (-.5, .5)]
        off = [t * x * w + b * y * h for x, y in cs]
        L = np.linalg.norm(p1 - p0)
        sw, sh = (1, 1) if reg == TEAM else REG[reg][4:]
        fu = min(1, L / sw)
        o = s.r.random() * (1 - fu)
        k = len(cs)
        for i in range(k):
            a, c = off[i], off[(i + 1) % k]
            v = .12 + .2 * i
            s.quad(p0 + a, p1 + a, p1 + c, p0 + c, reg, tint, (o, v, o + fu, v + min(.18, w / sh + .02)))
        if caps:
            for p, sg in ((p0, 1), (p1, -1)):
                q = [p + v for v in (off if sg > 0 else off[::-1])][::-1]
                s.poly(q, [uv_at('white' if reg == TEAM else reg, .1 + .1 * (i % 2), .1 + .1 * (i // 2)) for i in range(k)], tint, TEAM if reg == TEAM else None)

    def pipe(s, pts, r, n=8, reg='pipe', tint=WHITE):
        for a, b in zip(pts[:-1], pts[1:]):
            s.cyl(a, b, r, n=n, reg=reg, tint=tint, caps='')
        if s.lod == 0:
            for p in pts[1:-1]:  # dirsek
                s.box((p[0], p[1], p[2] - r * 1.15), (r * 2.3, r * 2.3, r * 2.3), reg, tint, skip='')

    def cable(s, a, b, sag=.6, r=.025, n=6, tint=(.05, .05, .05)):
        a, b = V(*a), V(*b)
        P = [a + (b - a) * t - V(0, 0, sag * 4 * t * (1 - t)) for t in np.linspace(0, 1, (n if s.lod == 0 else 2) + 1)]
        for p, q in zip(P[:-1], P[1:]):
            s.beam(p, q, r * 2, reg='white', tint=tint, sides=3)

    def truss(s, p0, p1, w, bays, r=.09, tint=YELLOW, reg='paint', w1=None):
        """Dört köşeli kafes kiriş."""
        p0, p1 = V(*p0), V(*p1)
        w1 = w if w1 is None else w1
        ax = unit(p1 - p0)
        t = unit(np.cross(ax, V(0, 0, 1) if abs(ax[2]) < .9 else V(0, 1, 0)))
        b = np.cross(t, ax)
        co = [(-.5, -.5), (.5, -.5), (.5, .5), (-.5, .5)]
        P = lambda k, i: p0 + (p1 - p0) * (k / bays) + (t * co[i % 4][0] + b * co[i % 4][1]) * (w + (w1 - w) * k / bays)
        if s.lod == 2:
            s.beam(p0, p1, (w + w1) * .28, reg=reg, tint=tint)
            return
        for i in range(4):
            s.beam(P(0, i), P(bays, i), r, reg=reg, tint=tint, sides=4 if s.lod == 0 else 3)
            if s.lod == 0 or bays < 4:
                for k in range(bays):
                    q = (i, i + 1) if k % 2 else (i + 1, i)
                    s.beam(P(k, q[0]), P(k + 1, q[1]), r * .7, reg=reg, tint=tint, sides=3)

    def rail(s, pts, h=1.0, step=2., tint=(.75, .72, .62), mid=True, reg='steel'):
        if s.lod == 2:
            return
        for a, b in zip(pts[:-1], pts[1:]):
            a, b = V(*a), V(*b)
            L = np.linalg.norm(b - a)
            z = V(0, 0, h)
            s.beam(a + z, b + z, .06, reg=reg, tint=tint, sides=3)
            if mid and s.lod == 0:
                s.beam(a + z * .55, b + z * .55, .04, reg=reg, tint=tint, sides=3)
            k = max(1, round(L / (step if s.lod == 0 else step * 2.5)))
            for i in range(k + 1):
                p = a + (b - a) * i / k
                s.beam(p, p + z, .06, reg=reg, tint=tint, sides=3)

    def stairs(s, p, w, rise, run, n, rz=0, reg='conc', tint=WHITE):
        """p: alt ön kenar ortası; +Y yönünde çıkar (rz ile döner)."""
        s.push(*p, rz=rz)
        if s.lod == 2:
            n = 1
        elif s.lod == 1:
            n = max(2, n // 3)
        for i in range(n):
            y0, y1, z0, z1 = run * i / n, run * (i + 1) / n, rise * i / n, rise * (i + 1) / n
            s.quad((-w / 2, y0, z0), (w / 2, y0, z0), (w / 2, y0, z1), (-w / 2, y0, z1), reg, tint, (.1, .3, .6, .36))
            s.quad((-w / 2, y0, z1), (w / 2, y0, z1), (w / 2, y1, z1), (-w / 2, y1, z1), reg, tint, (.1, .6, .6, .68))
            for sx in (-1, 1):
                q = [(sx * w / 2, y0, 0), (sx * w / 2, y1, 0), (sx * w / 2, y1, z1), (sx * w / 2, y0, z1)]
                if sx < 0:
                    q = [q[1], q[0], q[3], q[2]]
                s.quad(*q, reg, tint, (.1, .1, .2, .1 + .2 * (i + 1) / n))
        s.pop()

    def ladder(s, p, h, w=.45, rz=0, tint=(.7, .66, .5)):
        """Arka yüzü -Y duvarına bakan dik merdiven."""
        if s.lod == 2:
            return
        s.push(*p, rz=rz)
        for x in (-w / 2, w / 2):
            s.beam((x, 0, 0), (x, 0, h), .05, tint=tint, sides=3)
        if s.lod == 0:
            for i in range(int(h / .4)):
                s.beam((-w / 2, 0, .3 + i * .4), (w / 2, 0, .3 + i * .4), .035, tint=tint, sides=3)
        s.pop()

    def plate(s, c, w, h, reg, rz=0, tint=WHITE, t=.06, tilt=0):
        """+Y'ye bakan levha (tabela, menfez, pano); c orta nokta duvar yüzeyinde."""
        s.push(*c, rz=rz, rx=tilt)
        a, b, cc, d = (w / 2, t, -h / 2), (-w / 2, t, -h / 2), (-w / 2, t, h / 2), (w / 2, t, h / 2)
        s.quad(a, b, cc, d, reg, tint)
        if s.lod == 0 and t > .02:
            A, B, C2, D = (w / 2, 0, -h / 2), (-w / 2, 0, -h / 2), (-w / 2, 0, h / 2), (w / 2, 0, h / 2)
            for q in ((A, a, d, D), (b, B, C2, cc), (d, cc, C2, D), (A, B, b, a)):
                s.quad(*q, 'steel', (.7, .7, .7), (.1, .1, .2, .2))
        s.pop()

    def bays(s, a, b, z0, z1, n, reg='conc', tint=WHITE, win=None, skip=(), inner=('glass', 'glasslit'), dep=.28, l2='facade', every=1, sill=True, frames=3):
        """a->b (xy, dıştan soldan sağa) duvarı n göz; win: oran (x0,y0,x1,y1) girintili pencere. İç dolgu değişir."""
        a, b = V(a[0], a[1], 0), V(b[0], b[1], 0)
        ux = unit(b - a)
        nrm = V(ux[1], -ux[0], 0)
        Z = V(0, 0, 1)
        L, H = np.linalg.norm(b - a), z1 - z0
        if win is None:
            s.panel(a + Z * z0, b + Z * z0, b + Z * z1, a + Z * z1, reg, tint)
            return
        bw = L / n
        if s.lod == 2:  # uzak: her karo iki göz
            k = n
            for i in range(k):
                p, q = a + ux * L * i / k, a + ux * L * (i + 1) / k
                s.quad(p + Z * z0, q + Z * z0, q + Z * z1, p + Z * z1, reg if i in skip else (l2 if s.r.random() < .6 else l2 + '2' if l2 == 'facade' else l2), tint)
            return
        for i in range(n):
            p = a + ux * bw * i + Z * z0
            f = lambda u, v, dd=0.: p + ux * bw * u + Z * H * v - nrm * dd
            if i in skip or i % every:
                s.quad(f(0, 0), f(1, 0), f(1, 1), f(0, 1), reg, tint)
                continue
            x0, y0, x1, y1 = win
            yb = y0 - .07 if y0 > .12 and s.lod == 0 else 0  # alt şerit: AO çapraz kırılmasın
            if yb:
                s.quad(f(0, 0), f(1, 0), f(1, yb), f(0, yb), reg, tint, (0, 0, 1, yb))
            o = [(0, yb), (1, yb), (1, 1), (0, 1)]
            w = [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]
            for k in range(4):
                m = (k + 1) % 4
                s.poly([f(*o[k]), f(*o[m]), f(*w[m]), f(*w[k])], [uv_at(reg, *o[k]), uv_at(reg, *o[m]), uv_at(reg, *w[m]), uv_at(reg, *w[k])], tint)
                s.poly([f(*w[k]), f(*w[m]), f(*w[m], dep), f(*w[k], dep)], [uv_at(reg, .1, .55), uv_at(reg, .4, .55), uv_at(reg, .4, .62), uv_at(reg, .1, .62)], tuple(np.array(tint) * .85))
            ir = inner[1] if s.r.random() < .45 and len(inner) > 1 else inner[0]
            s.quad(f(x0, y0, dep), f(x1, y0, dep), f(x1, y1, dep), f(x0, y1, dep), ir, WHITE)
            if s.lod == 0 and frames:
                fd = dep - .05
                for g in range(1, frames):
                    x = x0 + (x1 - x0) * g / frames
                    hw = .035 / bw
                    s.quad(f(x - hw, y0, fd), f(x + hw, y0, fd), f(x + hw, y1, fd), f(x - hw, y1, fd), 'steel', DGREY, (.1, .1, .14, .5))
                if sill:
                    e = .06 / bw
                    A = [f(x0 - e, y0, -.09), f(x1 + e, y0, -.09)]
                    zz = Z * .09
                    s.quad(A[0] - zz, A[1] - zz, A[1], A[0], 'white', (.7, .68, .62))
                    s.quad(A[0], A[1], f(x1 + e, y0, .02), f(x0 - e, y0, .02), 'white', (.78, .76, .7))

    # -------- hazır küçük parçalar
    def ac(s, x, y, z, w=1.6, d=1.2, h=1.0, rz=0):
        s.push(x, y, z, rz=rz)
        s.box((0, 0, .1), (w, d, h), 'paint', (.72, .73, .70), top='fan' if s.lod < 2 else 'paint', ch=.04, side={'f': 'louver', 'k': 'louver'})
        s.pop()

    def drum(s, x, y, z, tint=BLUE, h=.88, r=.29):
        s.cyl((x, y, z), (x, y, z + h), r, n=10, reg='pipe', tint=tint)

    def lamp(s, x, y, h=5, rz=0, tint=(.5, .52, .5)):
        if s.lod == 2:
            return
        s.push(x, y, 0, rz=rz)
        s.cyl((0, 0, 0), (0, 0, h), .09, .06, 6, 'steel', tint, caps='')
        s.beam((0, 0, h), (0, .9, h + .15), .07, tint=tint, sides=3)
        s.box((0, 1.0, h + .06), (.3, .55, .12), 'steel', tint, skip='b')
        s.quad((-.13, .75, h + .05), (-.13, 1.25, h + .05), (.13, 1.25, h + .05), (.13, .75, h + .05), 'lamp_w')
        s.pop()

    def bag(s, x, y, z, L=.66, W=.34, H=.2, rz=0, rx=0):
        """Tek kum torbası: yastık."""
        s.push(x, y, z, rz=rz, rx=rx)
        t = .82 + s.r.random() * .30
        tint = (t, t * .985, t * .95)
        nx = s.bagn if s.lod == 0 else 2
        prof = lambda u: (1 - abs(u) ** 3.2) ** .5 * .86 + .14
        for i in range(nx):
            u0, u1 = -1 + 2 * i / nx, -1 + 2 * (i + 1) / nx
            f0, f1 = prof(u0), prof(u1)
            ring = [(.72, -.06), (1, .38), (.55, 1), (-.55, 1), (-1, .38), (-.72, -.06)] if s.lod == 0 else [(1, 0), (.7, .95), (-.7, .95), (-1, 0)]
            pt = lambda u, f, q, v: (u * L / 2, q * W / 2 * (.34 + .66 * f), (v - .4) * H * (.45 + .55 * f) + .4 * H)
            for u, f in (((u0, f0),) if i == 0 else ()) + (((u1, f1),) if i == nx - 1 else ()):  # uçlar
                P = [pt(u, f, q, v) for q, v in (ring if u < 0 else ring[::-1])]
                s.poly(P[::-1], [uv_at('burlap', .5 + q * .15, .3 + v * .15) for q, v in ring], tint)
            for k, ((a, b), (c, d)) in enumerate(zip(ring[:-1], ring[1:])):
                nn = lambda u, q, v: (u * abs(u) ** 2 * 1.2, q, v * 1.1 + .1)
                s.quad(pt(u0, f0, a, b), pt(u0, f0, c, d), pt(u1, f1, c, d), pt(u1, f1, a, b), 'burlap', tint, (.05 + .13 * k, .1 + .5 * i / nx, .18 + .13 * k, .1 + .5 * (i + 1) / nx),
                       [nn(u0, a, b), nn(u0, c, d), nn(u1, c, d), nn(u1, a, b)])
        s.pop()

    def bagline(s, a, b, rows=3, z=0, H=.2, L=.66, W=.34, lo=False):
        """a->b boyunca torba duvarı."""
        a, b = V(*a, 0), V(*b, 0)
        d = b - a
        ln = np.linalg.norm(d)
        ang = math.atan2(d[1], d[0])
        if s.lod > 0 or lo:
            s.push(a[0], a[1], z, rz=ang)
            hh = rows * H
            w = W * 1.1
            k = max(1, round(ln / 4))
            bx = (0, 0, min(1, ln / k / 4), min(1, hh / 1.2))
            for i in range(k):
                x0, x1 = ln * i / k, ln * (i + 1) / k
                s.quad((x0, -w / 2, 0), (x1, -w / 2, 0), (x1, -w * .4, hh), (x0, -w * .4, hh), 'bagwall', WHITE, bx)
                s.quad((x1, w / 2, 0), (x0, w / 2, 0), (x0, w * .4, hh), (x1, w * .4, hh), 'bagwall', WHITE, bx)
                s.quad((x0, -w * .4, hh), (x1, -w * .4, hh), (x1, w * .4, hh), (x0, w * .4, hh), 'burlap', WHITE)
            for x, sg in ((0, -1), (ln, 1)):
                q = [(x, sg * -w / 2, 0), (x, sg * w / 2, 0), (x, sg * w * .4, hh), (x, sg * -w * .4, hh)]
                s.quad(*q, 'burlap', WHITE)
            s.pop()
            return
        n = max(1, round(ln / L))
        for r in range(rows):
            m = n - (r % 2) * (1 if n > 1 else 0)
            for i in range(m):
                t = (i + .5 + (.5 if r % 2 and n > 1 else 0)) / n
                p = a + d * t
                s.bag(p[0] + s.r.normal(0, .015), p[1] + s.r.normal(0, .015), z + r * H * .92, ln / n * 1.04, W, H, ang + s.r.normal(0, .05))

    def platform(s, w, d, z=.12, reg='slab', cell=4.2, x=0, y=0):
        """İnce beton platform; pahlı kenar. Uzak LOD'larda titreşimi önlemek için biraz yüksek."""
        z = (z, z + .05, z + .18)[s.lod]
        w2, d2, e = w / 2, d / 2, .12
        nx = max(1, round(w / (cell if s.lod == 0 else 8)))
        ny = max(1, round(d / (cell if s.lod == 0 else 8)))
        if s.lod == 2:
            nx, ny = max(1, round(w / 9)), max(1, round(d / 9))
        # slab bölgesi 8 m = 2 döküm; karo yarısı kullan
        for j in range(ny):
            for i in range(nx):
                f = lambda a, b: V(x - w2 + e + (w - 2 * e) * a / nx, y - d2 + e + (d - 2 * e) * b / ny, z)
                if s.lod == 0:
                    u, v = (i % 2) * .5, (j % 2) * .5
                    bx = (u, v, u + .5, v + .5)
                else:
                    bx = (0, 0, 1, 1)
                s.quad(f(i, j), f(i + 1, j), f(i + 1, j + 1), f(i, j + 1), reg, WHITE, bx)
        B = [(x - w2, y - d2), (x + w2, y - d2), (x + w2, y + d2), (x - w2, y + d2)]
        I = [(x - w2 + e, y - d2 + e), (x + w2 - e, y - d2 + e), (x + w2 - e, y + d2 - e), (x - w2 + e, y + d2 - e)]
        for k in range(4):
            m = (k + 1) % 4
            s.quad((*B[k], z - e), (*B[m], z - e), (*I[m], z), (*I[k], z), reg, WHITE, (.02, .1, .98, .13))
            s.quad((*B[k], -.25), (*B[m], -.25), (*B[m], z - e), (*B[k], z - e), reg, WHITE, (.02, .2, .98, .25))
        return z

    # -------- AO + yazma
    def bake_ao(s, rays=26, maxd=5., floor=.42):
        rr = np.random.default_rng(7)
        i = np.arange(rays) + .5
        ph, z = i * 2.399963, 1 - i / rays * .98
        dirs = np.stack([np.sqrt(1 - z * z) * np.cos(ph), np.sqrt(1 - z * z) * np.sin(ph), z], 1)
        s.ao = {}
        for lod in range(3):
            nodes = [n for n in s.nodes.values() if n.name.startswith(f'L{lod}_') and n.tris]
            vs, fs = [], []
            for n in nodes:
                for t in n.tris:
                    k = len(vs)
                    vs += [Vector(p) for p in t[0]]
                    fs.append((k, k + 1, k + 2))
            if not fs:
                continue
            tree = BVHTree.FromPolygons(vs, fs)
            cache = {}
            for n in nodes:
                res = []
                for t in n.tris:
                    cen = (t[0][0] + t[0][1] + t[0][2]) / 3
                    fn = unit(np.cross(t[0][1] - t[0][0], t[0][2] - t[0][0]))
                    tr = []
                    for p, nv in zip(t[0], t[2]):
                        # köşe başka katının içinde kalmasın diye biraz içeri çek
                        q = p + (cen - p) * min(.5, .12 / max(np.linalg.norm(cen - p), 1e-6)) + fn * .04
                        key = tuple(np.round(q, 2)) + tuple(np.round(nv, 1))
                        a = cache.get(key)
                        if a is None:
                            tx = unit(np.cross(nv, V(0, 0, 1) if abs(nv[2]) < .9 else V(1, 0, 0)))
                            ty = np.cross(nv, tx)
                            occ = 0.
                            o = Vector(q)
                            wsum = 0.
                            for d in dirs:
                                w = tx * d[0] + ty * d[1] + nv * d[2]
                                if w @ fn < .02:
                                    continue
                                wsum += d[2]
                                h = tree.ray_cast(o, Vector(w), maxd)
                                if h[0] is not None:
                                    occ += d[2] * (1 - h[3] / maxd) ** .7
                            a = max(floor, 1 - occ / max(wsum, 1e-6) * .85)
                            cache[key] = a
                        tr.append(a)
                    res.append(tr)
                s.ao[n.name] = res

    def write(s, ao=True):
        if ao:
            s.bake_ao()
        blob = bytearray()
        views, accs, meshes, nodes = [], [], [], []
        extras = {'map': 'textures/base_color.jpg', 'normalMap': 'textures/base_normal.jpg', 'ormMap': 'textures/base_orm.jpg', 'emissiveMap': 'textures/base_emit.jpg', 'flipY': False, 'normalScaleY': -1, 'vertexColors': True}
        mats = [{'name': 'BaseAtlas', 'pbrMetallicRoughness': {'baseColorFactor': [1, 1, 1, 1], 'metallicFactor': 0, 'roughnessFactor': .85}, 'extras': extras},
                {'name': 'TeamColor', 'pbrMetallicRoughness': {'baseColorFactor': [1, 1, 1, 1], 'metallicFactor': 0, 'roughnessFactor': .6}}]

        def acc(a, ct, ty, target, norm=False, mm=False):
            while len(blob) % 4:
                blob.append(0)
            views.append({'buffer': 0, 'byteOffset': len(blob), 'byteLength': a.nbytes, 'target': target})
            blob.extend(a.tobytes())
            d = {'bufferView': len(views) - 1, 'componentType': ct, 'count': len(a), 'type': ty}
            if norm:
                d['normalized'] = True
            if mm:
                d['min'], d['max'] = a.min(0).tolist(), a.max(0).tolist()
            accs.append(d)
            return len(accs) - 1
        conv = lambda p: np.stack([p[:, 0], p[:, 2], -p[:, 1]], 1)
        idx = {}
        order = sorted(s.nodes.values(), key=lambda n: (n.name[:2], n.parent is not None, n.name != n.name[:3] + 'body'))
        for n in order:
            prims = []
            aos = s.ao.get(n.name) if ao else None
            for mi in (0, 1):
                sel = [i for i, t in enumerate(n.tris) if int(t[4]) == mi]
                if not sel:
                    continue
                P = np.array([p for i in sel for p in n.tris[i][0]]) - n.o
                N = np.array([p for i in sel for p in n.tris[i][2]])
                U = np.array([p for i in sel for p in n.tris[i][1]])
                K = np.array([np.array(n.tris[i][3]) * (aos[i][k] if aos else 1) for i in sel for k in range(3)])
                K = np.clip(K * 255 + .5, 0, 255).astype(np.uint8)
                full = np.concatenate([np.round(conv(P), 3), np.round(conv(N), 2), np.round(U, 5), K.astype(float)], 1)
                uq, inv = np.unique(full, axis=0, return_inverse=True)
                inv = inv.ravel()
                col = np.concatenate([uq[:, 8:11], np.full((len(uq), 1), 255)], 1).astype(np.uint8)
                nn = uq[:, 3:6]
                nn = nn / np.linalg.norm(nn, axis=1, keepdims=True)
                at = {'POSITION': acc(uq[:, :3].astype(np.float32), 5126, 'VEC3', 34962, mm=True), 'NORMAL': acc(nn.astype(np.float32), 5126, 'VEC3', 34962),
                      'TEXCOORD_0': acc(uq[:, 6:8].astype(np.float32), 5126, 'VEC2', 34962), 'COLOR_0': acc(col, 5121, 'VEC4', 34962, True)}
                short = len(uq) < 65535
                prims.append({'attributes': at, 'indices': acc(inv.astype(np.uint16 if short else np.uint32), 5123 if short else 5125, 'SCALAR', 34963), 'material': mi})
            po = s.nodes[n.parent].o if n.parent else V(0, 0, 0)
            d = {'name': n.name, 'translation': conv((n.o - po)[None])[0].tolist()}
            if prims:
                meshes.append({'name': n.name, 'primitives': prims})
                d['mesh'] = len(meshes) - 1
            idx[n.name] = len(nodes)
            nodes.append(d)
        for name, pos, parent in s.empties:
            po = s.nodes[parent].o if parent else V(0, 0, 0)
            idx[name] = len(nodes)
            nodes.append({'name': name, 'translation': conv((pos - po)[None])[0].tolist()})
        par = {n.name: n.parent for n in order}
        par.update({e[0]: e[2] for e in s.empties})
        roots = []
        for k, i in idx.items():
            if par[k]:
                nodes[idx[par[k]]].setdefault('children', []).append(i)
            else:
                roots.append(i)
        while len(blob) % 4:
            blob.append(0)
        g = {'asset': {'version': '2.0', 'generator': 'Ada Komutani base_lib'}, 'scene': 0, 'scenes': [{'nodes': roots}], 'nodes': nodes, 'meshes': meshes, 'materials': mats,
             'accessors': accs, 'bufferViews': views, 'buffers': [{'byteLength': len(blob)}]}
        j = json.dumps(g, separators=(',', ':'), ensure_ascii=False).encode()
        j += b' ' * (-len(j) % 4)
        os.makedirs(OUT, exist_ok=True)
        path = os.path.join(OUT, s.name + '.glb')
        with open(path + '.tmp', 'wb') as f:
            f.write(struct.pack('<4sII', b'glTF', 2, 28 + len(j) + len(blob)) + struct.pack('<I4s', len(j), b'JSON') + j + struct.pack('<I4s', len(blob), b'BIN\0') + bytes(blob))
        os.replace(path + '.tmp', path)
        c = [sum(len(n.tris) for n in s.nodes.values() if n.name.startswith(f'L{l}_')) for l in range(3)]
        print(f'{s.name:14s} ucgen {c[0]:6d} {c[1]:6d} {c[2]:5d}  {os.path.getsize(path) // 1024} KB')
