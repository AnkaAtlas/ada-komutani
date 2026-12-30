# Kara/deniz/asker modelleri için ortak kütüphane (Blender arka plan).
# Yazım eksenleri: +X sağ, +Y burun, +Z yukarı. glTF çıkışında burun -Z olur.
import bpy, bmesh, math, os, sys, time
import numpy as np
from mathutils import Matrix, Vector, Euler

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
OUT = os.path.join(ROOT, 'client', 'public', 'models')
FONT = 'C:/Windows/Fonts/arialbd.ttf'


def nrm(v):
    v = np.asarray(v, float)
    l = np.linalg.norm(v, axis=-1, keepdims=True)
    return v / np.where(l < 1e-12, 1, l)


def basis(n):
    n = nrm(n)
    up = np.array([0, 0, 1.0]) if abs(n[2]) < 0.8 else np.array([0, 1.0, 0])
    v = nrm(up - n * up.dot(n))
    return np.cross(v, n), v


def rotm(rot):
    return np.array(Euler([math.radians(a) for a in rot]).to_matrix())


def newell(p):
    q = np.roll(p, -1, 0)
    return np.array([((p[:, 1] - q[:, 1]) * (p[:, 2] + q[:, 2])).sum(),
                     ((p[:, 2] - q[:, 2]) * (p[:, 0] + q[:, 0])).sum(),
                     ((p[:, 0] - q[:, 0]) * (p[:, 1] + q[:, 1])).sum()])


# ---------------------------------------------------------------- ilkel
class Prim:
    """lods[l] = (verts Nx3, faces[list], group[list], uv[list of (k,2)]) ; uv metre cinsinden, LOD'lar arasında aynı uzay"""

    def __init__(s, lods, mat, lod, td=1.0, key=None, fx=None, smooth=42, bone=None, names=None, paint=None):
        s.lods, s.mat, s.lod, s.td, s.key, s.fx, s.smooth, s.bone = lods, mat, lod, td, key, fx or {}, smooth, bone
        s.names = names or {}
        s.paint = paint
        s.box = {}
        for l in lods:
            for f, g, uv in zip(l[1], l[2], l[3]):
                a, b = uv.min(0), uv.max(0)
                if g in s.box:
                    s.box[g] = (np.minimum(s.box[g][0], a), np.maximum(s.box[g][1], b))
                else:
                    s.box[g] = (a, b)
        s.normals = [corner_normals(l[0], l[1], smooth) for l in lods]

    def matof(s, g):
        if isinstance(s.mat, dict):
            n = s.names.get(g, g)
            return s.mat.get(n, s.mat.get('*', 'paint'))
        return s.mat

    def fxof(s, g):
        return s.fx.get(s.names.get(g, g)) or s.fx.get('*')


def corner_normals(V, F, thr):
    c = math.cos(math.radians(thr))
    fn = [newell(V[f]) for f in F]
    ar = [np.linalg.norm(n) for n in fn]
    un = [n / a if a > 1e-14 else np.array([0, 0, 1.0]) for n, a in zip(fn, ar)]
    vf = {}
    for i, f in enumerate(F):
        for v in f:
            vf.setdefault(v, []).append(i)
    out = []
    for i, f in enumerate(F):
        r = np.empty((len(f), 3))
        for k, v in enumerate(f):
            s = np.zeros(3)
            for j in vf[v]:
                if j == i or un[i].dot(un[j]) >= c:
                    s += fn[j]
            n = np.linalg.norm(s)
            r[k] = s / n if n > 1e-14 else un[i]
        out.append(r)
    return out


def poly_prim(V, F, bevel=0, bevel_lods=1, drop=(), **kw):
    """Kapalı çokyüzlü; her yüz bir UV adası. Pah yüzleri komşu adanın düzlemine izdüşer."""
    V = np.asarray(V, float)
    # yön düzelt
    vol = 0
    for f in F:
        for k in range(1, len(f) - 1):
            vol += np.dot(V[f[0]], np.cross(V[f[k]], V[f[k + 1]]))
    if vol < 0:
        F = [list(reversed(f)) for f in F]
    B = []
    for f in F:
        n = nrm(newell(V[f]))
        u, v = basis(n)
        B.append((u, v))
    keep = [i for i in range(len(F)) if i not in drop]

    def pack(V, F, G):
        return V, F, G, [np.stack([V[f] @ B[g][0], V[f] @ B[g][1]], 1) for f, g in zip(F, G)]

    def beveled(off, seg):
        bm = bmesh.new()
        vs = [bm.verts.new(v) for v in V]
        for i in keep:
            fc = bm.faces.new([vs[k] for k in F[i]])
            fc.material_index = i
        bm.verts.index_update()
        bm.normal_update()
        ed = [e for e in bm.edges if len(e.link_faces) == 2 and e.calc_face_angle(0) > 0.12]
        bmesh.ops.bevel(bm, geom=ed, offset=off, segments=seg, affect='EDGES', clamp_overlap=True, profile=0.5, material=-1, loop_slide=True)
        bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-5)
        bm.verts.index_update()
        VV = np.array([v.co[:] for v in bm.verts])
        FF = [[v.index for v in f.verts] for f in bm.faces]
        GG = [f.material_index for f in bm.faces]
        bm.free()
        return VV, FF, GG

    plain = pack(V, [F[i] for i in keep], keep)
    if bevel > 0:
        b0 = pack(*beveled(bevel, 1))
        lods = [b0, b0 if bevel_lods > 1 else plain, plain]
    else:
        lods = [plain, plain, plain]
    return Prim(lods, **kw)


BOXF = [[0, 2, 6, 4], [1, 5, 7, 3], [0, 4, 5, 1], [2, 3, 7, 6], [0, 1, 3, 2], [4, 6, 7, 5]]  # l r b f d u
BOXN = {0: 'l', 1: 'r', 2: 'b', 3: 'f', 4: 'd', 5: 'u'}
BI = {v: k for k, v in BOXN.items()}


def frame_from_axis(d):
    d = nrm(d)
    a = np.array([0, 0, 1.0]) if abs(d[2]) < 0.9 else np.array([0, 1.0, 0])
    x = nrm(np.cross(a, d))
    return x, np.cross(d, x), d


def grid_prim(P, closed_j=False, isel=None, jsel=None, isplit=(), jsplit=(), cap0=False, cap1=False, uscale=1.0, planar=None, names=None, **kw):
    """P[i][j] nokta ızgarası. i boy, j çevre. Ada kırılımları isplit/jsplit."""
    P = np.asarray(P, float)
    ni, nj = P.shape[:2]
    if closed_j:
        P = np.concatenate([P, P[:, :1]], 1)
        nj += 1
    du = np.linalg.norm(np.diff(P, axis=0), axis=2)
    U = np.concatenate([[0], np.cumsum(du.max(1) * .5 + du.mean(1) * .5)]) if uscale == 1.0 else np.concatenate([[0], np.cumsum(du.mean(1))]) * uscale
    dv = np.linalg.norm(np.diff(P, axis=1), axis=2)
    VV = np.concatenate([np.zeros((ni, 1)), np.cumsum(dv, 1)], 1)
    VV = VV - VV[:, -1:] / 2 if closed_j else VV
    isel = isel or [None] * 3
    jsel = jsel or [None] * 3
    lods = []
    for l in range(3):
        I = sorted(set(isel[l] if isel[l] is not None else range(ni)) | set(isplit) | {0, ni - 1})
        J = sorted(set(jsel[l] if jsel[l] is not None else range(nj)) | set(jsplit) | {0, nj - 1})
        vid = {}
        V = []

        def vi(i, j):
            if closed_j and j == nj - 1:
                j = 0
            k = tuple(np.round(P[i, j], 6))
            if k not in vid:
                vid[k] = len(V)
                V.append(P[i, j])
            return vid[k]
        F, G, UV = [], [], []
        for a in range(len(I) - 1):
            for b in range(len(J) - 1):
                i0, i1, j0, j1 = I[a], I[a + 1], J[b], J[b + 1]
                q = [(i0, j0), (i1, j0), (i1, j1), (i0, j1)]
                f, uv = [], []
                for (i, j) in q:
                    v = vi(i, j)
                    if v in f:
                        continue
                    f.append(v)
                    uv.append((U[i], VV[i, j]))
                if len(f) < 3:
                    continue
                gi = sum(1 for s in isplit if s <= i0)
                gj = sum(1 for s in jsplit if s <= j0)
                F.append(f)
                G.append(gi * 100 + gj)
                UV.append(np.array(uv, float))
        for cap, i, g in ((cap0, 0, 9001), (cap1, ni - 1, 9002)):
            if cap:
                jj = [j for j in J if not (closed_j and j == nj - 1)]
                f = []
                for j in jj:
                    v = vi(i, j)
                    if v not in f:
                        f.append(v)
                if len(f) < 3:
                    continue
                if i == 0:
                    pass
                else:
                    f = f[::-1]
                F.append(f)
                G.append(g)
                UV.append(None)
        V = np.array(V)
        lods.append([V, F, G, UV])
    # yön: L0 kapalıysa hacim, değilse author bilir
    V, F = lods[0][0], lods[0][1]
    ctr = V.mean(0)
    s = sum(np.dot(newell(V[f]), V[f].mean(0) - ctr) for f in F)
    flip = kw.pop('flip', None)
    face = kw.pop('face', None)
    if face is not None:
        flip = sum(np.dot(newell(V[f]), face) for f in F) < 0
    if flip is None:
        flip = s < 0
    cb = {}
    for l in lods:
        V, F, G, UV = l
        if flip:
            l[1] = F = [f[::-1] for f in F]
            l[3] = UV = [u if u is None else u[::-1] for u in UV]
        for k, g in enumerate(G):
            if UV[k] is None:
                if g not in cb:
                    cb[g] = basis(newell(V[F[k]]))
                UV[k] = np.stack([V[F[k]] @ cb[g][0], V[F[k]] @ cb[g][1]], 1)
    names = dict(names or {})
    names.setdefault(9001, 'c0')
    names.setdefault(9002, 'c1')
    return Prim([tuple(l) for l in lods], names=names, **kw)


def lathe_prim(p0, axis, prof, seg=(16, 10, 6), keep1=None, keep2=None, arc=None, phase=0, **kw):
    """prof: [(h, r)] eksen boyunca. Yakın-silindirik parçalar şerit, yakın-disk parçalar düzlemsel ada."""
    p0 = np.asarray(p0, float)
    X, Y, D = frame_from_axis(axis)
    prof = [(float(h), max(0.0, float(r))) for h, r in prof]
    n = len(prof)
    segt, grp = [], []
    g = -1
    prev = None
    cum = [0]
    for i in range(n - 1):
        dh, dr = prof[i + 1][0] - prof[i][0], prof[i + 1][1] - prof[i][1]
        cum.append(cum[-1] + math.hypot(dh, dr))
        t = ('s',) if abs(dh) > abs(dr) * 1.05 else ('d', dr > 0)
        if t != prev:
            g += 1
            prev = t
        segt.append(t[0])
        grp.append(g)
    keeps = [list(range(n)), keep1 or list(range(n)), keep2 or keep1 or list(range(n))]
    Rm = {}
    for i in range(n - 1):
        Rm[grp[i]] = max(Rm.get(grp[i], 0), prof[i][1], prof[i + 1][1])
    lods = []
    for l in range(3):
        N = seg[l]
        K = keeps[l]
        V, F, G, UV = [], [], [], []
        rings = {}
        for k in K:
            h, r = prof[k]
            if r < 1e-6:
                rings[k] = [len(V)] * N
                V.append(p0 + D * h)
            else:
                rings[k] = list(range(len(V), len(V) + N))
                for a in range(N):
                    t = 2 * math.pi * a / N + phase
                    V.append(p0 + D * h + (X * math.cos(t) + Y * math.sin(t)) * r)
        for a in range(len(K) - 1):
            i, j = K[a], K[a + 1]
            gg, ty = grp[i], segt[i]
            for q in range(N):
                t0, t1 = q / N, (q + 1) / N
                q1 = (q + 1) % N
                c = [(rings[i][q], i, t0), (rings[j][q], j, t0), (rings[j][q1], j, t1), (rings[i][q1], i, t1)]
                f, uv = [], []
                for v, k, t in c:
                    if v in f:
                        continue
                    f.append(v)
                    if ty == 's':
                        uv.append((t * 2 * math.pi * Rm[gg], cum[k]))
                    else:
                        an = 2 * math.pi * t + phase
                        s = -1 if prof[j][1] > prof[i][1] else 1
                        uv.append((prof[k][1] * math.cos(an) * s, prof[k][1] * math.sin(an)))
                if len(f) < 3:
                    continue
                # dışa dönük sıra
                F.append(f[::-1])
                G.append(gg)
                UV.append(np.array(uv[::-1], float))
        lods.append((np.array(V), F, G, UV))
    return Prim(lods, **kw)


# ---------------------------------------------------------------- parça ve model
class Part:
    def __init__(s, m, name, origin, parent, lod):
        s.m, s.name, s.origin, s.parent, s.lod = m, name, np.asarray(origin, float), parent, lod
        s.items = []  # (prim, mirror, offset)
        s.alias = None  # (part, mirror)
        s.defaults = {}
        s.xf = None

    # -- temel ekleme
    def add(s, prim, sym=False, at=None):
        pr = prim
        if s.xf is not None:
            pr = xform_prim(prim, s.xf)
        s.items.append((pr, False, np.zeros(3)))
        if sym:
            if sym == 'u':  # ayna ama kendi dokusu olsun
                import copy
                s.items.append((copy.copy(pr), True, np.zeros(3)))
            else:
                s.items.append((pr, True, np.zeros(3)))
        for o in at or ():
            s.items.append((pr, False, np.asarray(o, float)))
            if sym:
                s.items.append((pr, True, np.asarray(o, float)))
        return pr

    def _kw(s, kw):
        d = dict(mat='paint', lod=2)
        d.update(s.defaults)
        d.update(kw)
        return d

    def hexa(s, pts, sym=False, at=None, drop='', **kw):
        """8 köşe: x en hızlı, sonra y, sonra z (kutu sırası)"""
        kw = s._kw(kw)
        kw.setdefault('names', BOXN)
        return s.add(poly_prim(pts, BOXF, drop=[BI[c] for c in drop], **kw), sym, at)

    def box(s, c, size, rot=None, top=None, drop='', sym=False, at=None, **kw):
        """top=(sx,sy,ox,oy): üst yüz ölçek ve kayma"""
        c = np.asarray(c, float)
        h = np.asarray(size, float) / 2
        P = np.array([[x, y, z] for z in (-1, 1) for y in (-1, 1) for x in (-1, 1)], float)
        # BOXF sırası: indeks = x + 2y + 4z
        P = P * h
        if top:
            sx, sy, ox, oy = (list(top) + [0, 0])[:4]
            up = P[:, 2] > 0
            P[up, 0] = P[up, 0] * sx + ox
            P[up, 1] = P[up, 1] * sy + oy
        if rot is not None:
            P = P @ rotm(rot).T
        return s.hexa(P + c, sym=sym, at=at, drop=drop, **kw)

    def hull(s, pts, sym=False, at=None, drop='', **kw):
        """noktaların dışbükey zarfı; yüz adları baskın yöne göre l r b f d u"""
        bm = bmesh.new()
        for q in pts:
            bm.verts.new([float(x) for x in q])
        r = bmesh.ops.convex_hull(bm, input=bm.verts[:])
        dead = [e for e in r['geom_interior'] + r['geom_unused'] if isinstance(e, bmesh.types.BMVert) and e.is_valid]
        bmesh.ops.delete(bm, geom=dead, context='VERTS')
        bmesh.ops.dissolve_limit(bm, angle_limit=.02, verts=bm.verts[:], edges=bm.edges[:])
        bm.verts.index_update()
        V = [v.co[:] for v in bm.verts]
        F = [[v.index for v in f.verts] for f in bm.faces]
        bm.free()
        D = dict(l=(-1, 0, 0), r=(1, 0, 0), b=(0, -1, 0), f=(0, 1, 0), d=(0, 0, -1), u=(0, 0, 1))
        fn = [nrm(newell(np.array(V)[f])) for f in F]
        ar = [np.linalg.norm(newell(np.array(V)[f])) for f in F]
        c = np.mean(V, 0)
        fn = [n if np.dot(n, np.mean(np.array(V)[f], 0) - c) > 0 else -n for n, f in zip(fn, F)]
        names = {}
        for k, d in D.items():
            sc = [np.dot(n, d) + min(a, 1) * .05 for n, a in zip(fn, ar)]
            i = int(np.argmax(sc))
            if sc[i] > .4:
                names.setdefault(i, k)
        kw = s._kw(kw)
        kw['names'] = names
        inv = {v: k for k, v in names.items()}
        return s.add(poly_prim(V, F, drop=[inv[q] for q in drop if q in inv], **kw), sym, at)

    def plate(s, q, r=(0, 0, 1, 1), h=.02, inset=0.0, sink=.004, sym=False, at=None, taper=0.0, **kw):
        """q: dıştan bakışta sol-alt, sağ-alt, sağ-üst, sol-üst dörtgen; üzerinde ince levha"""
        q = np.asarray(q, float)
        n = nrm(np.cross(q[1] - q[0], q[3] - q[0]))

        def P(a, b):
            return (q[0] * (1 - a) + q[1] * a) * (1 - b) + (q[3] * (1 - a) + q[2] * a) * b
        s0, t0, s1, t1 = r
        c = [P(s0, t0), P(s1, t0), P(s1, t1), P(s0, t1)]
        m = sum(c) / 4
        top = [v + (m - v) * taper + n * h for v in c]
        lo = [v - n * sink for v in c]
        kw.setdefault('names', {4: 'lo', 5: 'u'})
        kw.setdefault('drop', ('lo',))
        return s.link(lo, top, sym=sym, at=at, **kw)

    def prism(s, poly, axis, lo, hi, drop=(), sym=False, at=None, **kw):
        """axis x: poly (y,z) ; y: (x,z) ; z: (x,y). lo/hi sayı ya da poly başına dizi olabilir"""
        n = len(poly)
        lo = np.broadcast_to(np.asarray(lo, float), n)
        hi = np.broadcast_to(np.asarray(hi, float), n)

        def pt(p, a):
            return {'x': (a, p[0], p[1]), 'y': (p[0], a, p[1]), 'z': (p[0], p[1], a)}[axis]
        V = [pt(p, a) for p, a in zip(poly, lo)] + [pt(p, a) for p, a in zip(poly, hi)]
        F = [[i, (i + 1) % n, (i + 1) % n + n, i + n] for i in range(n)] + [list(range(n))[::-1], list(range(n, 2 * n))]
        kw = s._kw(kw)
        kw.setdefault('names', {n: 'lo', n + 1: 'hi'})
        dr = [{'lo': n, 'hi': n + 1}.get(d, d) for d in drop]
        return s.add(poly_prim(V, F, drop=dr, **kw), sym, at)

    def frustum(s, a, b, za, zb, sym=False, at=None, drop=(), **kw):
        """a,b: aynı köşe sayılı (x,y) çokgenler, za/zb yükseklik (sayı ya da dizi)"""
        n = len(a)
        za = np.broadcast_to(np.asarray(za, float), n)
        zb = np.broadcast_to(np.asarray(zb, float), n)
        V = [(p[0], p[1], z) for p, z in zip(a, za)] + [(p[0], p[1], z) for p, z in zip(b, zb)]
        F = [[i, (i + 1) % n, (i + 1) % n + n, i + n] for i in range(n)] + [list(range(n))[::-1], list(range(n, 2 * n))]
        kw = s._kw(kw)
        kw.setdefault('names', {n: 'lo', n + 1: 'hi'})
        dr = [{'lo': n, 'hi': n + 1}.get(d, d) for d in drop]
        return s.add(poly_prim(V, F, drop=dr, **kw), sym, at)

    def link(s, A, B, drop=(), sym=False, at=None, **kw):
        """eşit köşeli iki 3B halka arası gövde"""
        n = len(A)
        V = [tuple(q) for q in A] + [tuple(q) for q in B]
        F = [[i, (i + 1) % n, (i + 1) % n + n, i + n] for i in range(n)] + [list(range(n))[::-1], list(range(n, 2 * n))]
        kw = s._kw(kw)
        kw.setdefault('names', {n: 'lo', n + 1: 'hi'})
        return s.add(poly_prim(V, F, drop=[{'lo': n, 'hi': n + 1}.get(d, d) for d in drop], **kw), sym, at)

    def lathe(s, p0, axis, prof, sym=False, at=None, **kw):
        return s.add(lathe_prim(p0, axis, prof, **s._kw(kw)), sym, at)

    def cyl(s, p0, p1, r, r1=None, seg=(14, 8, 5), bev=0, caps='01', sym=False, at=None, **kw):
        p0, p1 = np.asarray(p0, float), np.asarray(p1, float)
        L = float(np.linalg.norm(p1 - p0))
        r1 = r if r1 is None else r1
        pr, k = [], []
        if '0' in caps:
            pr += [(0, 0)]
        if bev and '0' in caps:
            pr += [(0, r - bev)]
        k0 = len(pr)
        pr += [(bev if (bev and '0' in caps) else 0, r)]
        k1 = len(pr)
        pr += [(L - bev if (bev and '1' in caps) else L, r1)]
        if bev and '1' in caps:
            pr += [(L, r1 - bev)]
        if '1' in caps:
            pr += [(L, 0)]
        if bev:
            # alt LOD: pahsız; aynı gruplar korunur
            keep = [i for i in range(len(pr)) if not ((i == k0 - 1 and k0 >= 2) or (i == k1 + 1 and '1' in caps))]
            kw.setdefault('keep1', keep)
        return s.lathe(p0, p1 - p0, pr, sym=sym, at=at, **_seg(kw, seg))

    def tube(s, pts, r, seg=(6, 4, 3), sym=False, at=None, caps=False, isel=None, **kw):
        pts = np.asarray(pts, float)
        n = len(pts)
        T = np.gradient(pts, axis=0)
        T = nrm(T)
        X, Y, _ = frame_from_axis(T[0])
        N = seg[0]
        rr = np.broadcast_to(np.asarray(r, float), n)
        P = []
        for i in range(n):
            X = nrm(X - T[i] * X.dot(T[i]))
            Y = np.cross(T[i], X)
            P.append([pts[i] + (X * math.cos(2 * math.pi * k / N) + Y * math.sin(2 * math.pi * k / N)) * rr[i] for k in range(N)])
        js = [None] + [[int(round(k * N / seg[l])) for k in range(seg[l])] for l in (1, 2)]
        return s.add(grid_prim(P, closed_j=True, jsel=js, isel=isel, cap0=caps, cap1=caps, **s._kw(dict(smooth=70) | kw)), sym, at)

    def grid(s, P, sym=False, at=None, **kw):
        return s.add(grid_prim(P, **s._kw(kw)), sym, at)

    def empty(s, name, pos):
        s.m.empties.append((name, s, np.asarray(pos, float)))

    # -- hazır ayrıntılar
    def bolts(s, pts, axis, r=0.018, h=0.012, mat='paint', lod=0):
        pts = [np.asarray(p, float) for p in pts]
        s.lathe(pts[0], axis, [(0, r), (h, r * .85), (h, 0)], at=[p - pts[0] for p in pts[1:]], seg=(6, 4, 3), mat=mat, lod=lod, td=1.5)

    def handle(s, a, b, out, r=0.012, sym=False, lod=0, mat='dark', at=None):
        a, b, out = map(lambda q: np.asarray(q, float), (a, b, out))
        s.tube([a, a + out, b + out, b], r, seg=(5, 4, 3), sym=sym, lod=lod, mat=mat, at=at)

    def rail(s, path, h, step, r=0.03, mids=1, sym=False, lod=0, mat='grey', closed=False):
        """Korkuluk: direk + yatay çubuk (üçgen kesit)"""
        path = [np.asarray(p, float) for p in path]
        up = np.array([0, 0, h])
        for k in range(1, mids + 2):
            z = up * k / (mids + 1)
            for a, b in zip(path[:-1], path[1:]):
                s.bar(a + z, b + z, r * (1 if k == mids + 1 else .7), sym=sym, lod=lod, mat=mat)
        done = set()
        for a, b in zip(path[:-1], path[1:]):
            L = np.linalg.norm(b - a)
            n = max(1, int(round(L / step)))
            for i in range(n + 1):
                p = a + (b - a) * i / n
                k = tuple(np.round(p, 2))
                if k in done:
                    continue
                done.add(k)
                s.bar(p, p + up, r, sym=sym, lod=lod, mat=mat)

    def bar(s, a, b, r, sym=False, lod=0, mat='grey', sides=3, key='bar'):
        a, b = np.asarray(a, float), np.asarray(b, float)
        X, Y, D = frame_from_axis(b - a)
        P = [[p + (X * math.cos(2.0944 * k * 3 / sides + .5) + Y * math.sin(2.0944 * k * 3 / sides + .5)) * r for k in range(sides)] for p in (a, b)]
        s.add(grid_prim(P, closed_j=True, **s._kw(dict(lod=lod, mat=mat, td=.12, smooth=100))), sym)

    def text3d(s, *a, **k):
        s.m.decal(*a, **k)


def _seg(kw, seg):
    kw = dict(kw)
    kw['seg'] = seg
    return kw


def xform_prim(p, M):
    """M: 4x4 ; prim'in kopyasını dönüştürür (UV aynı)"""
    import copy
    q = copy.copy(p)
    R = M[:3, :3]
    Rn = np.linalg.inv(R).T
    q.lods = [(l[0] @ R.T + M[:3, 3], l[1], l[2], l[3]) for l in p.lods]
    q.normals = [[nrm(n @ Rn.T) for n in ns] for ns in p.normals]
    return q


def mat4(rot=(0, 0, 0), loc=(0, 0, 0), scale=1.0):
    M = np.eye(4)
    M[:3, :3] = rotm(rot) * scale
    M[:3, 3] = loc
    return M


# ---------------------------------------------------------------- gürültü (numpy)
def _hash(ix, iy, iz, seed):
    h = (ix.astype(np.uint32) * np.uint32(374761393) + iy.astype(np.uint32) * np.uint32(668265263) +
         iz.astype(np.uint32) * np.uint32(2147483647) + np.uint32(seed * 1274126177 & 0xffffffff))
    h = (h ^ (h >> np.uint32(13))) * np.uint32(1274126177)
    h = h ^ (h >> np.uint32(16))
    return (h & np.uint32(0xffffff)).astype(np.float32) / 16777215.0


def noise3(P, seed=0):
    """değer gürültüsü 0..1"""
    P = np.asarray(P, np.float32)
    I = np.floor(P).astype(np.int32)
    f = P - I
    f = f * f * f * (f * (f * 6 - 15) + 10)
    x, y, z = I[:, 0], I[:, 1], I[:, 2]
    fx, fy, fz = f[:, 0], f[:, 1], f[:, 2]
    r = 0
    for dz in (0, 1):
        for dy in (0, 1):
            a = _hash(x, y + dy, z + dz, seed)
            b = _hash(x + 1, y + dy, z + dz, seed)
            r = r + (a + (b - a) * fx) * (fy if dy else 1 - fy) * (fz if dz else 1 - fz)
    return r


def fbm(P, oct=4, seed=0, gain=.5):
    P = np.asarray(P, np.float32)
    r, a, t = 0, 1, 0
    for o in range(oct):
        r = r + noise3(P * (2 ** o) + o * 17.3, seed + o) * a
        t += a
        a *= gain
    return r / t


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def mix(a, b, t):
    t = np.asarray(t)
    if t.ndim == 1 and (np.ndim(a) == 2 or np.ndim(b) == 2):
        t = t[:, None]
    return a * (1 - t) + b * t


def rgb(h):
    return np.array([int(h[i:i + 2], 16) for i in (0, 2, 4)], np.float32) / 255


# ---------------------------------------------------------------- yazı bitmap'i
_txt = {}


def text_bitmap(s, px=96):
    if s in _txt:
        return _txt[s]
    cu = bpy.data.curves.new('t', 'FONT')
    cu.body = s
    try:
        cu.font = bpy.data.fonts.load(FONT, check_existing=True)
    except Exception:
        pass
    ob = bpy.data.objects.new('t', cu)
    bpy.context.scene.collection.objects.link(ob)
    dg = bpy.context.evaluated_depsgraph_get()
    me = ob.evaluated_get(dg).to_mesh()
    me.calc_loop_triangles()
    V = np.array([v.co[:2] for v in me.vertices])
    T = [t.vertices[:] for t in me.loop_triangles]
    mn, mx = V.min(0), V.max(0)
    k = px / (mx[1] - mn[1])
    W, H = int((mx[0] - mn[0]) * k) + 1, px + 1
    im = np.zeros((H, W), np.float32)
    ss = [(a / 3 + 1 / 6, b / 3 + 1 / 6) for a in range(3) for b in range(3)]
    for t in T:
        p = (V[list(t)] - mn) * k
        x0, y0 = np.floor(p.min(0)).astype(int)
        x1, y1 = np.ceil(p.max(0)).astype(int) + 1
        xs, ys = np.meshgrid(np.arange(x0, min(x1, W)), np.arange(y0, min(y1, H)))
        d = (p[1, 0] - p[0, 0]) * (p[2, 1] - p[0, 1]) - (p[2, 0] - p[0, 0]) * (p[1, 1] - p[0, 1])
        if abs(d) < 1e-9:
            continue
        for ox, oy in ss:
            X, Y = xs + ox - p[0, 0], ys + oy - p[0, 1]
            a = (X * (p[2, 1] - p[0, 1]) - Y * (p[2, 0] - p[0, 0])) / d
            b = (Y * (p[1, 0] - p[0, 0]) - X * (p[1, 1] - p[0, 1])) / d
            im[ys, xs] += ((a >= 0) & (b >= 0) & (a + b <= 1)) / 9
    bpy.data.objects.remove(ob)
    _txt[s] = np.clip(im, 0, 1)  # satır 0 = alt
    return _txt[s]


def samp(im, s, t):
    """s,t 0..1 ; dışı 0"""
    H, W = im.shape
    x, y = s * (W - 1), t * (H - 1)
    ok = (s >= 0) & (s <= 1) & (t >= 0) & (t <= 1)
    x, y = np.clip(x, 0, W - 1.001), np.clip(y, 0, H - 1.001)
    i, j = x.astype(int), y.astype(int)
    f, g = x - i, y - j
    i1, j1 = np.minimum(i + 1, W - 1), np.minimum(j + 1, H - 1)
    return ((im[j, i] * (1 - f) + im[j, i1] * f) * (1 - g) + (im[j1, i] * (1 - f) + im[j1, i1] * f) * g) * ok


# ---------------------------------------------------------------- model
SPECIAL = {'team': 'TeamColor', 'glass': 'Glass', 'track': 'Track'}


class Model:
    def __init__(s, name, size=1024, seed=1, bevel_r=0.01, ao_dist=0.6, pad=3, ao_k=.75):
        s.name, s.size, s.seed, s.bevel_r, s.ao_dist, s.pad, s.ao_k = name, size, seed, bevel_r, ao_dist, pad, ao_k
        s.parts, s.empties, s.decals = {}, [], []
        s.mats = {}  # ad -> (rgb, rough, metal, ayar)
        s.paint = None
        s.track_tex = None
        s.wear, s.dust = .6, None
        s.fast = '--fast' in sys.argv
        s.rig = None
        bpy.ops.wm.read_factory_settings(use_empty=True)

    def part(s, name, origin=(0, 0, 0), parent='body', lod=1):
        p = Part(s, name, origin, None if name == 'body' else parent, 2 if name == 'body' else lod)
        s.parts[name] = p
        return p

    def alias(s, name, src, origin, mirror=False, parent='body', lod=None):
        p = Part(s, name, origin, parent, s.parts[src].lod if lod is None else lod)
        p.alias = (src, mirror)
        s.parts[name] = p
        return p

    def decal(s, bitmap, c, n, h, color, up=None, w=None, depth=.4, parts=None, rough=None, cos=.6, a=1.0, height=0):
        """bitmap metin ya da 2B dizi; c merkez, n dış normal, h yükseklik (m)"""
        im = text_bitmap(bitmap) if isinstance(bitmap, str) else bitmap
        w = w or h * im.shape[1] / im.shape[0]
        s.decals.append((im, np.asarray(c, float), nrm(n), h, w, np.asarray(color, np.float32), up, depth, parts, rough, cos, a, height))

    # ---- birleştirme
    def inst(s, part):
        """(prim, ayna, ofset, köken) listesi"""
        if part.alias:
            src = s.parts[part.alias[0]]
            d = part.origin - src.origin
            out = []
            for pr, mi, of in src.items:
                if part.alias[1]:
                    # köken etrafında x aynası sonra taşı
                    out.append((pr, mi, of, ('m', src.origin, part.origin)))
                else:
                    out.append((pr, mi, of, ('t', src.origin, part.origin)))
            return out
        return [(pr, mi, of, None) for pr, mi, of in part.items]

    @staticmethod
    def place(V, N, mi, of, al):
        V = V.copy()
        fl = False
        if N is not None:
            N = N.copy()
        V = V + (of * 1.0)
        if mi:
            V[:, 0] *= -1
            fl = not fl
            if N is not None:
                N[:, 0] *= -1
        if al:
            V = V - al[1]
            if al[0] == 'm':
                V[:, 0] *= -1
                fl = not fl
                if N is not None:
                    N[:, 0] *= -1
            V = V + al[2]
        return V, N, fl

    def ikey(s, pr, g):
        return ((pr.key or id(pr)), g)

    def pack(s):
        t0 = time.time()
        rects = {}
        s._live = []
        for p in s.parts.values():
            if p.alias:
                continue
            for pr, mi, of in p.items:
                s._live.append(pr)
                for g, (a, b) in pr.box.items():
                    m = pr.matof(g)
                    if m in ('glass', 'track'):
                        continue
                    k = s.ikey(pr, g)
                    w, h = np.maximum(b - a, 1e-4) * pr.td * (.45 if m in ('under', 'black') else 1)
                    if k not in rects:
                        rects[k] = [w, h]
                    else:
                        rects[k][0] = max(rects[k][0], w)
                        rects[k][1] = max(rects[k][1], h)
        keys = list(rects)
        W = np.array([rects[k] for k in keys])
        S, pad = s.size, s.pad

        def trypack(sc):
            wh = np.ceil(np.maximum(W * sc, 1.5)).astype(int) + 2 * pad
            rot = wh[:, 1] > wh[:, 0]
            wh2 = np.where(rot[:, None], wh[:, ::-1], wh)
            if (wh2 > S).any() or wh2.prod(1).sum() > S * S:
                return None
            order = np.lexsort((-wh2[:, 0], -wh2[:, 1]))
            sky = [(0, 0, S)]  # x, y, w
            pos = {}
            for o in order:
                w, h = wh2[o]
                best = None
                for i in range(len(sky)):
                    x = sky[i][0]
                    if x + w > S:
                        break
                    y, rem, j = 0, w, i
                    while rem > 0:
                        y = max(y, sky[j][1])
                        rem -= sky[j][2]
                        j += 1
                    if y + h <= S and (best is None or y < best[1]):
                        best = (x, y, i)
                        if y == 0:
                            break
                if best is None:
                    return None
                x, y, i = best
                pos[o] = (x, y)
                ns = sky[:i] + [(x, y + h, w)]
                e = x + w
                for (a, b, c) in sky[i:]:
                    if a + c <= e:
                        continue
                    if a < e:
                        ns.append((e, b, a + c - e))
                    else:
                        ns.append((a, b, c))
                m = [ns[0]]
                for q in ns[1:]:
                    if q[1] == m[-1][1]:
                        m[-1] = (m[-1][0], m[-1][1], m[-1][2] + q[2])
                    else:
                        m.append(q)
                sky = m
            return pos, rot
        lo, hi, best = 0.0, S / math.sqrt(max(W.prod(1).sum(), 1e-9)) * 1.05, None
        for _ in range(13):
            mid = (lo + hi) / 2
            r = trypack(mid)
            if r:
                lo, best = mid, (mid, r)
            else:
                hi = mid
        sc, (pos, rot) = best
        s.isl = {}
        for o, k in enumerate(keys):
            s.isl[k] = (pos[o][0] + pad, pos[o][1] + pad, bool(rot[o]), o)
        s.scale = sc
        area = np.maximum(W * sc, 1.5).prod(1).sum() / S / S
        print(f'  pack: {len(keys)} ada, {sc:.1f} px/m, doluluk {area:.2f}, {time.time()-t0:.1f}s')

    def uvmap(s, pr, g, uv):
        """metre uv -> atlas piksel, (st)"""
        a, b = pr.box[g]
        sz = np.maximum(b - a, 1e-6)
        st = (uv - a) / sz
        m = pr.matof(g)
        if m == 'glass':
            return np.zeros_like(uv), st
        if m == 'track':
            return uv * s.size, st
        x, y, rot, _ = s.isl[s.ikey(pr, g)]
        td = s.scale * pr.td * (.45 if m in ('under', 'black') else 1)
        q = (uv - a) * td
        if rot:
            q = np.stack([sz[1] * td - q[:, 1], q[:, 0]], 1)
        return q + (x, y), st

    def assemble(s):
        s.pack()
        s.objs = {}
        s.owner, s.rest = [], []
        tri = {}
        for l in range(3):
            cache = {}
            if l < 2:
                groups = [(n, [p]) for n, p in s.parts.items() if p.lod >= l]
                if l == 1:
                    lost = [p for p in s.parts.values() if p.lod < l]
                    groups = [(n, ps + lost if n == 'body' else ps) for n, ps in groups]
            else:
                groups = [('body', [p for p in s.parts.values() if p.name == 'body' or p.lod < 2])] + [(n, [p]) for n, p in s.parts.items() if n != 'body' and p.lod >= 2]
            cnt = 0
            for name, ps in groups:
                part = s.parts[name]
                org = part.origin
                if part.alias and l < 2 and (part.alias in cache):
                    me = cache[part.alias]
                else:
                    V, F, UV, NR, MI, WB = [], [], [], [], [], []
                    off = 0
                    slots = []
                    for p in ps:
                        for pr, mi, of, al in s.inst(p):
                            if pr.lod < l:
                                continue
                            v, f, g, uv = pr.lods[l]
                            v2, _, fl = s.place(v, None, mi, of, al)
                            V.append(v2)
                            if pr.bone is not None:
                                WB.append((off, len(v2), pr.bone, v2, mi))
                            for k in range(len(f)):
                                px, st = s.uvmap(pr, g[k], uv[k])
                                n = pr.normals[l][k]
                                nn = n.copy()
                                if mi:
                                    nn[:, 0] *= -1
                                if al and al[0] == 'm':
                                    nn[:, 0] *= -1
                                ff = f[k]
                                m = pr.matof(g[k])
                                slot = SPECIAL.get(m, 'Main')
                                if l == 2 and s.rig and slot == 'TeamColor':
                                    slot = 'Main'
                                if slot not in slots:
                                    slots.append(slot)
                                if fl:
                                    ff, px, nn, st2 = ff[::-1], px[::-1], nn[::-1], st[::-1]
                                    uvm = uv[k][::-1]
                                else:
                                    st2, uvm = st, uv[k]
                                F.append([i + off for i in ff])
                                UV.append(px / s.size)
                                NR.append(nn)
                                MI.append(slots.index(slot))
                                if l == 0:
                                    P3 = v2[ff]
                                    if m in ('glass', 'track'):
                                        s.rest.append(P3)
                                    else:
                                        kk = s.ikey(pr, g[k])
                                        iid = (id(pr), mi, tuple(of), p.name)
                                        if s._ownid.setdefault(kk, iid) == iid:
                                            s.owner.append((P3, nn, px, st2, uvm - pr.box[g[k]][0], m, pr, g[k], s.isl[kk][3], p.name))
                                        else:
                                            s.rest.append(P3)
                            off += len(v)
                    if not V:
                        continue
                    V = np.concatenate(V) - org
                    me = bpy.data.meshes.new(f'L{l}_{name}')
                    me.from_pydata(V.tolist(), [], F)
                    if len(me.polygons) != len(F):
                        print('  ! yüz sayısı farklı', name)
                    ul = me.uv_layers.new(name='UVMap')
                    ul.data.foreach_set('uv', np.concatenate(UV).astype(np.float32).ravel())
                    me.polygons.foreach_set('material_index', MI)
                    me.polygons.foreach_set('use_smooth', [True] * len(F))
                    for sl in slots:
                        me.materials.append(s.material(sl))
                    me.normals_split_custom_set(np.concatenate(NR).tolist())
                    s._weights[(l, name)] = WB
                    if part.alias:
                        cache[part.alias] = me
                ob = bpy.data.objects.new(f'L{l}_{name}', me)
                bpy.context.scene.collection.objects.link(ob)
                s.objs[(l, name)] = ob
                me.calc_loop_triangles()
                cnt += len(me.loop_triangles)
            for name, _ in groups:
                if (l, name) in s.objs and name != 'body':
                    par = s.parts[name].parent
                    if (l, par) not in s.objs:
                        par = 'body'
                    o = s.objs[(l, name)]
                    o.parent = s.objs[(l, par)]
                    o.location = s.parts[name].origin - s.parts[par].origin
            tri[l] = cnt
        for n, part, pos in s.empties:
            e = bpy.data.objects.new('L0_' + n, None)
            bpy.context.scene.collection.objects.link(e)
            e.parent = s.objs[(0, part.name)]
            e.location = pos - part.origin
            s.objs[(0, n)] = e
        s.tri = tri
        print('  üçgen', tri)
        if '--stat' in sys.argv:
            import collections
            for l in range(3):
                ct = collections.Counter()
                for p in s.parts.values():
                    for pr, mi, of, al in s.inst(p):
                        if pr.lod >= l:
                            ct[(p.name[:6], str(pr.mat)[:16], str(pr.key), len(pr.lods[l][1]))] += sum(len(f) - 2 for f in pr.lods[l][1])
                print('   L', l, ct.most_common(18))

    def material(s, name):
        if name in s._mats:
            return s._mats[name]
        m = bpy.data.materials.new({'Main': s.name}.get(name, name))
        m.use_nodes = True
        m.use_backface_culling = True
        s._mats[name] = m
        return m

    # ---- raster
    def raster(s):
        S = s.size
        t0 = time.time()
        bufs = dict(P=np.zeros((S, S, 3), np.float32), N=np.zeros((S, S, 3), np.float32), ST=np.zeros((S, S, 2), np.float32), UM=np.zeros((S, S, 2), np.float32))
        mid = np.full((S, S), -1, np.int32)
        isl = np.full((S, S), -1, np.int32)
        ppm = np.ones((S, S), np.float32)
        own = np.full((S, S), -1, np.int32)
        T = np.zeros((S, S, 3), np.float32)
        B = np.zeros((S, S, 3), np.float32)
        s.matnames = []
        s.ownprims = []
        opid = {}
        ownpart = []
        tris = []
        for (P3, nn, px, st, uvm, m, pr, g, iid, pname) in s.owner:
            if m not in s.matnames:
                s.matnames.append(m)
            ok = (id(pr), g, pname)
            if ok not in opid:
                opid[ok] = len(s.ownprims)
                s.ownprims.append((pr, g, pname))
            n = len(P3)
            if n == 3:
                T3 = [(0, 1, 2)]
            elif n == 4:
                T3 = [(0, 1, 2), (0, 2, 3)]
            else:
                from mathutils.geometry import tessellate_polygon
                T3 = tessellate_polygon([[Vector(q) for q in P3]])
            at = np.concatenate([P3, nn, st, uvm], 1)
            for t in T3:
                t = list(t)
                tris.append((px[t], at[t], s.matnames.index(m), iid, opid[ok], s.scale * pr.td * (.45 if m in ('under', 'black') else 1)))
        for strict in (0, 1):
            for px, at, m, iid, op, dens in tris:
                d = (px[1, 0] - px[0, 0]) * (px[2, 1] - px[0, 1]) - (px[2, 0] - px[0, 0]) * (px[1, 1] - px[0, 1])
                if abs(d) < 1e-9:
                    continue
                e = 0 if strict else 1.6
                x0, y0 = np.maximum(np.floor(px.min(0) - e).astype(int), 0)
                x1, y1 = np.minimum(np.ceil(px.max(0) + e).astype(int) + 1, S)
                if x1 <= x0 or y1 <= y0:
                    continue
                X, Y = np.meshgrid(np.arange(x0, x1) + .5 - px[0, 0], np.arange(y0, y1) + .5 - px[0, 1])
                a = (X * (px[2, 1] - px[0, 1]) - Y * (px[2, 0] - px[0, 0])) / d
                b = (Y * (px[1, 0] - px[0, 0]) - X * (px[1, 1] - px[0, 1])) / d
                if strict:
                    ok = (a >= -1e-4) & (b >= -1e-4) & (a + b <= 1.0001)
                else:
                    ha = abs(d) / max(np.hypot(*(px[2] - px[0])), 1e-6)
                    hb = abs(d) / max(np.hypot(*(px[1] - px[0])), 1e-6)
                    hc = abs(d) / max(np.hypot(*(px[2] - px[1])), 1e-6)
                    ok = (a >= -e / ha) & (b >= -e / hb) & (a + b <= 1 + e / hc)
                    ok &= isl[y0:y1, x0:x1] < 0
                if not ok.any():
                    continue
                a, b = a[ok], b[ok]
                if not strict:
                    a, b = np.clip(a, 0, 1), np.clip(b, 0, 1)
                    q = np.maximum(a + b, 1)
                    a, b = a / q, b / q
                v = at[0] + a[:, None] * (at[1] - at[0]) + b[:, None] * (at[2] - at[0])
                ys, xs = np.nonzero(ok)
                ys, xs = ys + y0, xs + x0
                bufs['P'][ys, xs] = v[:, :3]
                bufs['N'][ys, xs] = v[:, 3:6]
                bufs['ST'][ys, xs] = v[:, 6:8]
                bufs['UM'][ys, xs] = v[:, 8:10]
                mid[ys, xs], isl[ys, xs], ppm[ys, xs], own[ys, xs] = m, iid, dens, op
                # görüntü eksenlerinin 3B yönü
                E1, E2 = at[1, :3] - at[0, :3], at[2, :3] - at[0, :3]
                U1, U2 = px[1] - px[0], px[2] - px[0]
                T[ys, xs] = nrm((E1 * U2[1] - E2 * U1[1]) / d)
                B[ys, xs] = nrm((E2 * U1[0] - E1 * U2[0]) / d)
        s.mask = isl >= 0
        s.R = dict(bufs, mid=mid, isl=isl, ppm=ppm, own=own, T=T, B=B)
        print(f'  raster {len(tris)} üçgen {time.time()-t0:.1f}s doluluk {s.mask.mean():.2f}')

    # ---- Cycles: AO + pahlı normal
    def bake(s):
        S = s.size
        t0 = time.time()
        sc = bpy.context.scene

        def mk(name, quads, uvs=None, norms=None):
            V, F, n = [], [], 0
            for q in quads:
                V.append(q)
                F.append(list(range(n, n + len(q))))
                n += len(q)
            me = bpy.data.meshes.new(name)
            me.from_pydata(np.concatenate(V).tolist(), [], F)
            if uvs:
                me.uv_layers.new(name='UVMap').data.foreach_set('uv', np.concatenate(uvs).astype(np.float32).ravel())
            o = bpy.data.objects.new(name, me)
            sc.collection.objects.link(o)
            return o
        hid = [o for o in sc.objects]
        for o in hid:
            o.hide_render = True
        a = mk('bake', [w[0] for w in s.owner], [w[2] / S for w in s.owner])
        # düz yüzler: pah düğümü sert kenarı yuvarlar; yumuşak yüzeyler için özel normal
        me = a.data
        me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
        if len(me.polygons) == len(s.owner):
            me.normals_split_custom_set(np.concatenate([w[1] for w in s.owner]).tolist())
        else:
            print('  ! pişirme ağı yüz kaybı', len(me.polygons), len(s.owner))
        occ = mk('occ', s.rest) if s.rest else None
        sc.render.engine = 'CYCLES'
        sc.cycles.device = 'CPU'
        sc.cycles.samples = 24
        sc.render.bake.margin = 2
        sc.render.bake.use_clear = True
        img = bpy.data.images.new('bk', S, S, float_buffer=True, alpha=False)
        img.colorspace_settings.name = 'Non-Color'
        mt = bpy.data.materials.new('bk')
        mt.use_nodes = True
        nt = mt.node_tree
        nt.nodes.clear()
        out = nt.nodes.new('ShaderNodeOutputMaterial')
        ti = nt.nodes.new('ShaderNodeTexImage')
        ti.image = img
        nt.nodes.active = ti
        ao = nt.nodes.new('ShaderNodeAmbientOcclusion')
        ao.inputs['Distance'].default_value = s.ao_dist
        ao.samples = 4
        em = nt.nodes.new('ShaderNodeEmission')
        nt.links.new(ao.outputs['AO'], em.inputs['Color'])
        nt.links.new(em.outputs[0], out.inputs['Surface'])
        me.materials.append(mt)
        bpy.context.view_layer.objects.active = a
        a.select_set(True)

        def run(kind):
            bpy.ops.object.bake(type=kind)
            r = np.empty(S * S * 4, np.float32)
            img.pixels.foreach_get(r)
            return r.reshape(S, S, 4)[..., :3].copy()
        s.AO = run('EMIT')[..., 0]
        nt.links.remove(em.outputs[0].links[0])
        bs = nt.nodes.new('ShaderNodeBsdfDiffuse')
        bv = nt.nodes.new('ShaderNodeBevel')
        bv.inputs['Radius'].default_value = s.bevel_r
        bv.samples = 4
        nt.links.new(bv.outputs[0], bs.inputs['Normal'])
        nt.links.new(bs.outputs[0], out.inputs['Surface'])
        sc.cycles.samples = 16
        nb = run('NORMAL') * 2 - 1
        bad = nb[..., 2] < .05
        nb[bad] = (0, 0, 1)
        s.NB = nrm(nb).astype(np.float32)
        bpy.data.objects.remove(a)
        if occ:
            bpy.data.objects.remove(occ)
        for o in hid:
            o.hide_render = False
        print(f'  pişirme {time.time()-t0:.1f}s')

    # ---- boya
    def shade(s):
        t0 = time.time()
        S = s.size
        ys, xs = np.nonzero(s.mask)
        R = s.R
        c = type('Ctx', (), {})()
        c.P, c.N, c.ST, c.UM = (R[k][ys, xs] for k in ('P', 'N', 'ST', 'UM'))
        c.mid, c.ppm, c.own, c.isl = R['mid'][ys, xs], R['ppm'][ys, xs], R['own'][ys, xs], R['isl'][ys, xs]
        if s.fast:
            c.ao = np.ones(len(ys), np.float32)
            nb = np.tile(np.array([0, 0, 1], np.float32), (len(ys), 1))
        else:
            c.ao = np.clip(s.AO[ys, xs], 0, 1)
            nb = s.NB[ys, xs]
        n = len(ys)
        c.n = n
        c.edge = np.clip((1 - nb[:, 2]) * 9, 0, 1) * smooth(.45, .75, c.ao)
        c.C = np.zeros((n, 3), np.float32)
        c.Rg = np.full(n, .7, np.float32)
        c.M = np.zeros(n, np.float32)
        c.H = np.zeros(n, np.float32)
        c.wearable = np.zeros(n, np.float32)
        c.dirt = np.ones(n, np.float32)
        c.part = np.array([s.partidx(o[2]) for o in s.ownprims], np.int32)[c.own]
        c.partname = [o[2] for o in s.ownprims]
        c.m = s
        for i, mn in enumerate(s.matnames):
            k = np.nonzero(c.mid == i)[0]
            if not len(k):
                continue
            fn = s.mats.get(mn)
            if fn is None:
                fn = DEF[mn]
            fn(c, k)
        if s.paint:
            s.paint(c)
        # prim'e özel damgalar
        for oi, (pr, g, pn) in enumerate(s.ownprims):
            fx = pr.fxof(g)
            if fx:
                k = np.nonzero(c.own == oi)[0]
                if len(k):
                    sz = np.maximum(pr.box[g][1] - pr.box[g][0], 1e-6)
                    for f in fx:
                        stamp(c, k, c.ST[k], sz, f)
        for d in s.decals:
            im, ctr, dn, h, w, col, up, depth, parts, rough, cosl, alpha, hgt = d
            q = c.P - ctr
            k = np.nonzero((np.abs(q @ dn) < depth) & (c.N @ dn > cosl))[0]
            if parts:
                ids = [s.partidx(p) for p in parts]
                k = k[np.isin(c.part[k], ids)]
            if not len(k):
                continue
            u, v = basis(dn)
            if up is not None:
                v = nrm(np.asarray(up, float) - dn * np.dot(up, dn))
                u = np.cross(v, dn)
            a = samp(im, (q[k] @ u) / w + .5, (q[k] @ v) / h + .5) * alpha
            wear = fbm(c.P[k] * (14 / max(h, .2) ** .5), 3, 55)
            a = a * smooth(.22, .36, wear + .06)
            c.C[k] = mix(c.C[k], col[None], a)
            c.H[k] += a * hgt
            if rough is not None:
                c.Rg[k] = mix(c.Rg[k], rough, a)
        # kenar aşınması
        w = c.edge * c.wearable * s.wear * smooth(.35, .7, fbm(c.P * (.9 / max(s.bevel_r, .002)) ** .85, 3, 9))
        c.C = mix(c.C, np.clip(c.C * 1.5 + .10, 0, 1), np.clip(w * 1.2, 0, 1))
        c.M = np.clip(c.M + w * .25, 0, 1)
        # AO'yu renge kısmen
        a = c.ao
        c.C *= (1 - s.ao_k * .75 * (1 - a) ** 1.0)[:, None]
        C = np.zeros((S, S, 3), np.float32)
        H = np.zeros((S, S), np.float32)
        ORM = np.zeros((S, S, 3), np.float32)
        C[ys, xs] = np.clip(c.C, 0, 1)
        H[ys, xs] = c.H
        ORM[ys, xs] = np.stack([np.clip(a, 0, 1), np.clip(c.Rg, .04, 1), np.clip(c.M, 0, 1)], 1)
        # yükseklik -> normal (yalnız aynı ada komşuları)
        isl = R['isl']

        def grad(ax):
            Hp, Hm = np.roll(H, -1, ax), np.roll(H, 1, ax)
            ip, im_ = np.roll(isl, -1, ax) == isl, np.roll(isl, 1, ax) == isl
            a_, b_ = np.where(ip, Hp, H), np.where(im_, Hm, H)
            return (a_ - b_) / np.maximum(ip.astype(np.float32) + im_, 1)
        gx, gy = grad(1) * R['ppm'], grad(0) * R['ppm']
        nh = np.stack([-gx, -gy, np.ones_like(gx)], 2)
        N = np.zeros((S, S, 3), np.float32)
        N[..., 2] = 1
        n0 = np.zeros((S, S, 3), np.float32)
        n0[..., 2] = 1
        n0[ys, xs] = nb
        N = nrm(np.stack([n0[..., 0] + nh[..., 0] * n0[..., 2], n0[..., 1] + nh[..., 1] * n0[..., 2], n0[..., 2]], 2))
        N[~s.mask] = (0, 0, 1)
        s.tex = dilate(s.mask, [C, N * .5 + .5, ORM])
        print(f'  boya {time.time()-t0:.1f}s')

    def partidx(s, n):
        return list(s.parts).index(n)

    # ---- dışa aktarım
    def save_img(s, arr, name, q, srgb):
        import OpenImageIO as oiio
        d = os.path.join(os.environ.get('GROUND_TMP', os.path.join(os.environ['TEMP'], 'ground_tex')))
        os.makedirs(d, exist_ok=True)
        p = os.path.join(d, f'{s.name}_{name}.jpg')
        a = (np.clip(arr[::-1], 0, 1) * 255 + .5).astype(np.uint8).copy()
        sp = oiio.ImageSpec(a.shape[1], a.shape[0], 3, oiio.UINT8)
        sp.attribute('Compression', f'jpeg:{q}')
        sp.attribute('jpeg:subsampling', '4:4:4' if name.endswith('normal') else '4:2:0')
        o = oiio.ImageOutput.create(p)
        o.open(p, sp)
        o.write_image(a)
        o.close()
        im = bpy.data.images.load(p)
        im.name = f'{s.name}_{name}'
        im.colorspace_settings.name = 'sRGB' if srgb else 'Non-Color'
        return im

    def hook(s, mt, imgs, factor=None):
        nt = mt.node_tree
        nt.nodes.clear()
        out = nt.nodes.new('ShaderNodeOutputMaterial')
        b = nt.nodes.new('ShaderNodeBsdfPrincipled')
        nt.links.new(b.outputs[0], out.inputs[0])
        if imgs is None:
            b.inputs['Base Color'].default_value = (*factor[0], 1)
            b.inputs['Roughness'].default_value = factor[1]
            b.inputs['Metallic'].default_value = factor[2]
            return
        t = []
        for im in imgs:
            n = nt.nodes.new('ShaderNodeTexImage')
            n.image = im
            t.append(n)
        nt.links.new(t[0].outputs[0], b.inputs['Base Color'])
        nm = nt.nodes.new('ShaderNodeNormalMap')
        nt.links.new(t[1].outputs[0], nm.inputs['Color'])
        nt.links.new(nm.outputs[0], b.inputs['Normal'])
        sep = nt.nodes.new('ShaderNodeSeparateColor')
        nt.links.new(t[2].outputs[0], sep.inputs[0])
        nt.links.new(sep.outputs[1], b.inputs['Roughness'])
        nt.links.new(sep.outputs[2], b.inputs['Metallic'])
        g = bpy.data.node_groups.get('glTF Material Output')
        if not g:
            g = bpy.data.node_groups.new('glTF Material Output', 'ShaderNodeTree')
            g.interface.new_socket('Occlusion', in_out='INPUT', socket_type='NodeSocketFloat')
        gn = nt.nodes.new('ShaderNodeGroup')
        gn.node_tree = g
        nt.links.new(sep.outputs[0], gn.inputs[0])

    def build(s, post=None):
        t0 = time.time()
        print('==', s.name)
        s._mats, s._weights, s._ownid = {}, {}, {}
        s.assemble()
        s.raster()
        if not s.fast:
            s.bake()
        s.shade()
        if post:
            post(s)
        imgs = [s.save_img(s.tex[0], 'color', 90, True), s.save_img(s.tex[1], 'normal', 88, False), s.save_img(s.tex[2], 'orm', 82, False)]
        for k, mt in s._mats.items():
            if k == 'Glass':
                s.hook(mt, None, ((.012, .02, .026), .07, 0.0))
            elif k == 'Track':
                C, N, O = s.track_tex()
                s.hook(mt, [s.save_img(C, 'track_color', 88, True), s.save_img(N, 'track_normal', 88, False), s.save_img(O, 'track_orm', 82, False)])
            else:
                s.hook(mt, imgs)
        if s.rig:
            s.rig(s)
        p = os.path.join(OUT, s.name + '.glb')
        os.makedirs(OUT, exist_ok=True)
        tmp = p + '.tmp.glb'
        bpy.ops.export_scene.gltf(filepath=tmp, export_format='GLB', export_yup=True, export_apply=False, export_animations=False,
                                  export_image_format='AUTO', export_materials='EXPORT', export_tangents=False, export_skins=True,
                                  export_morph=False, export_extras=False, export_vertex_color='NONE', export_influence_nb=4)
        os.replace(tmp, p)
        print(f'  -> {p} {os.path.getsize(p)/1e6:.2f} MB, toplam {time.time()-t0:.1f}s')


def dilate(mask, arrs, it=24):
    m = mask.copy()
    for _ in range(it):
        nm = m.copy()
        acc = [np.zeros_like(a) for a in arrs]
        w = np.zeros(m.shape, np.float32)
        for ax, d in ((0, 1), (0, -1), (1, 1), (1, -1)):
            r = np.roll(m, d, ax)
            w += r
            for a, b in zip(arrs, acc):
                b += np.roll(a, d, ax) * r[..., None]
        k = (~m) & (w > 0)
        for a, b in zip(arrs, acc):
            a[k] = b[k] / w[k][:, None]
        nm |= k
        m = nm
        if m.all():
            break
    if not m.all():
        for a in arrs:
            a[~m] = a[mask].mean(0)
    return arrs


# ---------------------------------------------------------------- damgalar
def stamp(c, k, st, sz, f):
    kind = f[0]
    x, y = st[:, 0] * sz[0], st[:, 1] * sz[1]
    px = 1 / c.ppm[k]
    if kind in ('panel', 'rect', 'grille', 'bolts', 'hatch', 'lines', 'recess', 'door'):
        s0, t0, s1, t1 = f[1:5]
        x0, y0, x1, y1 = s0 * sz[0], t0 * sz[1], s1 * sz[0], t1 * sz[1]
        ins = np.minimum(np.minimum(x - x0, x1 - x), np.minimum(y - y0, y1 - y))  # içte +
        W, Hh = x1 - x0, y1 - y0
    if kind == 'panel':  # oluk çizgisi
        w = np.maximum(f[5] if len(f) > 5 else .008, px * .8)
        a = np.clip(1 - np.abs(ins) / w, 0, 1)
        c.H[k] -= a * w * .5
        c.C[k] *= (1 - .45 * a)[:, None]
    elif kind == 'recess':  # çökük alan (derinlik m)
        d = f[5]
        a = smooth(0, 1, np.clip(ins / np.maximum(abs(d), px * 1.5), 0, 1))
        c.H[k] -= a * d
        if d > 0:
            e = np.clip(1 - np.abs(ins) / (px * 2), 0, 1)
            c.C[k] *= (1 - .3 * e)[:, None]
    elif kind == 'rect':
        col, rg, mt = f[5], f[6] if len(f) > 6 else None, f[7] if len(f) > 7 else None
        a = np.clip(ins / px + .5, 0, 1)
        c.C[k] = mix(c.C[k], np.asarray(col, np.float32)[None], a)
        if rg is not None:
            c.Rg[k] = mix(c.Rg[k], rg, a)
        if mt is not None:
            c.M[k] = mix(c.M[k], mt, a)
    elif kind == 'grille':
        n, ax = f[5], f[6]
        q = (y - y0) / Hh if ax == 'h' else (x - x0) / W
        ph = (q * n) % 1
        a = np.clip(ins / px, 0, 1)
        sl = smooth(.1, .35, ph) * (1 - smooth(.6, .95, ph))
        c.C[k] = mix(c.C[k], c.C[k] * .22, a * sl)
        c.H[k] -= a * sl * min((Hh if ax == 'h' else W) / n * .5, .03)
        c.Rg[k] = mix(c.Rg[k], .8, a * sl)
        e = np.clip(1 - np.abs(ins) / np.maximum(.008, px), 0, 1)
        c.C[k] *= (1 - .4 * e)[:, None]
    elif kind == 'bolts':
        r, pitch = f[5], f[6]
        nx, ny = max(1, round(W / pitch)), max(1, round(Hh / pitch))
        X, Y = np.clip((x - x0) / W * nx, 0, nx), np.clip((y - y0) / Hh * ny, 0, ny)
        bx, by = np.round(X), np.round(Y)
        on = (bx == 0) | (bx == nx) | (by == 0) | (by == ny)
        d = np.hypot(x - (x0 + bx / nx * W), y - (y0 + by / ny * Hh))
        rr = np.maximum(r, px * .9)
        a = np.clip((rr - d) / (px * .8), 0, 1) * on
        ring = np.clip(1 - np.abs(d - rr * 1.2) / (px * .9), 0, 1) * on
        c.H[k] += a * r * .5
        c.C[k] = np.clip(c.C[k] * (1 + .22 * a - .3 * ring)[:, None], 0, 1)
    elif kind == 'hatch':  # yuvarlak kapak
        cx, cy, r = (x0 + x1) / 2, (y0 + y1) / 2, min(W, Hh) / 2
        d = np.hypot(x - cx, y - cy)
        w = np.maximum(.01, px)
        a = np.clip(1 - np.abs(d - r) / w, 0, 1)
        c.H[k] -= a * .01
        c.H[k] += smooth(r, r - .02, d) * .008
        c.C[k] *= (1 - .45 * a)[:, None]
    elif kind == 'door':
        w = np.maximum(.025, px)
        a = np.clip(1 - np.abs(ins) / w, 0, 1)
        c.H[k] += np.clip(ins / w, 0, 1) * .02
        c.C[k] *= (1 - .4 * a)[:, None]
        for hx, hy in ((.12, .25), (.12, .75), (.88, .5)):
            d = np.maximum(np.abs(x - x0 - hx * W) - .03, np.abs(y - y0 - hy * Hh) - .07)
            c.C[k] *= (1 - .35 * np.clip(1 - np.abs(d) / px, 0, 1))[:, None]
    elif kind == 'lines':  # ızgara panel çizgileri nx,ny
        nx, ny, w0 = f[5], f[6], f[7] if len(f) > 7 else .006
        w = np.maximum(w0, px * .7)
        a = 0
        if nx > 1:
            q = (x - x0) / W * nx
            a = np.maximum(a, np.clip(1 - np.abs(q - np.round(q)) * W / nx / w, 0, 1) * ((np.round(q) > 0) & (np.round(q) < nx)))
        if ny > 1:
            q = (y - y0) / Hh * ny
            a = np.maximum(a, np.clip(1 - np.abs(q - np.round(q)) * Hh / ny / w, 0, 1) * ((np.round(q) > 0) & (np.round(q) < ny)))
        a = a * (ins > 0)
        c.H[k] -= a * w * .5
        c.C[k] *= (1 - .38 * a)[:, None]
    elif kind == 'text':
        _, s_, t_, h, txt, col = f[:6]
        im = text_bitmap(txt)
        w = h * im.shape[1] / im.shape[0]
        a = samp(im, (x - s_ * sz[0]) / w + .5, (y - t_ * sz[1]) / h + .5)
        c.C[k] = mix(c.C[k], np.asarray(col, np.float32)[None], a * .9)
    elif kind == 'bcircle':  # cıvata çemberi: yarıçap oranı, adet, cıvata r (m)
        _, rf, n, r = f[:4]
        cx, cy = x - sz[0] / 2, y - sz[1] / 2
        q = np.round(np.arctan2(cy, cx) / (2 * np.pi) * n) / n * 2 * np.pi
        R0 = rf * sz[0] / 2
        d = np.hypot(cx - np.cos(q) * R0, cy - np.sin(q) * R0)
        rr = np.maximum(r, px * .9)
        a = np.clip((rr - d) / (px * .7) + .3, 0, 1)
        ring = np.clip(1 - np.abs(d - rr * 1.4) / (px * 1.2), 0, 1)
        c.H[k] += a * r * .9
        c.C[k] = np.clip(c.C[k] * (1 + .35 * a - .45 * ring)[:, None], 0, 1)
    elif kind == 'streak':  # t üstten aşağı pas/kir akıntısı
        s0, t0, s1, t1, col, amt = f[1:7]
        q = noise3(np.stack([x * 14, y * .8, x * 0], 1), int(sz[0] * 977) % 91)
        a = smooth(.5, .85, q) * smooth(t0 - .02, t0, st[:, 1]) * smooth(t0, t1, st[:, 1]) * amt
        a *= (st[:, 0] > s0) & (st[:, 0] < s1)
        c.C[k] = mix(c.C[k], np.asarray(col, np.float32)[None], a)


# ---------------------------------------------------------------- hazır malzemeler
def base(col, rough, metal=0.0, wear=1.0, var=.10, scale=6.0, grain=0.0, dirt=1.0):
    col = rgb(col) if isinstance(col, str) else np.asarray(col, np.float32)

    def fn(c, k):
        P = c.P[k]
        v = fbm(P * scale, 4, 3)
        f = noise3(P * scale * 23, 5)
        c.C[k] = np.clip(col[None] * (1 + (v - .5) * 2 * var + (f - .5) * var * .5)[:, None], 0, 1)
        c.Rg[k] = rough + (v - .5) * .22
        c.M[k] = metal
        c.wearable[k] = wear
        c.dirt[k] = dirt
        if grain:
            c.H[k] += (f - .5) * grain
    return fn


def camo(cols, scale=1.0, rough=.72, seed=4, sharp=.02, stretch=(1, .7, 1.2), thr=(.53, .56), wear=1.0, digital=0):
    cs = [rgb(x) for x in cols]

    def fn(c, k):
        P = c.P[k] * np.array(stretch, np.float32) * scale
        if digital:
            P = np.round(P / digital) * digital
        warp = np.stack([fbm(P * 1.3 + o, 3, seed + 20 + i) for i, o in enumerate((0, 31.7, 77.1))], 1) - .5
        Q = P + warp * 1.6
        a = fbm(Q * .8, 3, seed)
        b = fbm(Q * .85 + 51, 3, seed + 7)
        col = np.tile(cs[0], (len(k), 1))
        col = mix(col, cs[1][None], smooth(thr[0] - sharp, thr[0] + sharp, a))
        if len(cs) > 2:
            col = mix(col, cs[2][None], smooth(thr[1] - sharp, thr[1] + sharp, b))
        if len(cs) > 3:
            d = fbm(Q * 1.7 + 11, 2, seed + 13)
            col = mix(col, cs[3][None], smooth(.66 - sharp, .66 + sharp, d))
        v = fbm(c.P[k] * 5 * scale, 4, 3)
        f = noise3(c.P[k] * 90 * scale, 5)
        c.C[k] = np.clip(col * (1 + (v - .5) * .26 + (f - .5) * .07)[:, None], 0, 1)
        c.Rg[k] = rough + (v - .5) * .2
        c.wearable[k] = wear
    return fn


DEF = {
    'paint': base('5a6244', .72),
    'dark': base('2b2c2b', .55, .35, .8),
    'gun': base('25272a', .42, .55, 1.0),
    'steel': base('8b8a84', .38, .8, .3),
    'rubber': base('1f1e1d', .92, 0, 0, .12),
    'black': base('0c0c0c', .95, 0, 0, dirt=.2),
    'under': base('2c2b28', .9, 0, 0),
    'grey': base('7e868b', .6),
    'team': base('f2f2f2', .6, 0, .3, .05),
    'white': base('d9d9d3', .6),
    'canvas': base('6c6547', .95, 0, 0, .16, 9, .002),
    'red': base('a12a1c', .6),
    'wood': base('6b4a2c', .75, 0, .4, .25),
    'lamp': base('dfe3d6', .15, 0, 0, .02, dirt=.3),
    'lampr': base('9b1512', .25, 0, 0, .05, dirt=.3),
    'lampo': base('c8661a', .25, 0, 0, .05, dirt=.3),
    'scope': base('10181c', .08, 0, 0, .02, dirt=.2),
    'brass': base('a88a3c', .35, .8, 0),
}


def land_grime(c, mud_top=.9, mud=.85, dust=.35, col='7d6a4d', dustcol='978a6c'):
    """alta doğru çamur, üst yüzeylere toz, dikey pas akıntısı"""
    P = c.P
    q = fbm(P * 3.1, 4, 71)
    f = fbm(P * 17, 3, 72)
    m = np.clip(smooth(mud_top, .12, P[:, 2]) * 1.35 - .35 + (q - .5) * 1.3 + (f - .5) * .7, 0, 1) * mud * c.dirt
    m *= smooth(mud_top * 1.25, mud_top * .7, P[:, 2])
    c.C = mix(c.C, rgb(col)[None] * (.75 + .5 * f[:, None]), m)
    c.Rg = mix(c.Rg, .95, m)
    c.M = c.M * (1 - m)
    c.H += m * f * .006
    up = np.clip(c.N[:, 2], 0, 1)
    d = up * smooth(.4, .75, q) * dust * c.dirt + (1 - c.ao) * .25 * dust * c.dirt
    c.C = mix(c.C, rgb(dustcol)[None], np.clip(d, 0, .8))
    c.Rg = mix(c.Rg, .92, np.clip(d, 0, 1))
    st = noise3(np.stack([P[:, 0] * 11, P[:, 1] * 11, P[:, 2] * .9], 1), 81) * noise3(P * (3, 3, 1.2), 82)
    s = smooth(.42, .62, st) * (np.abs(c.N[:, 2]) < .6) * c.wearable * .4
    c.C = mix(c.C, rgb('4a2f1c')[None], s)


def sea_grime(c, wl=0.0, rust=.55, rusty='7a4526', red='6b1f1a', boot='1b1d1f', boot_h=.35, hull='hull', px=.05):
    """su hattı: altı kırmızı, siyah kuşak, tuz ve pas akıntısı"""
    P = c.P
    ids = [i for i, n in enumerate(c.m.matnames) if n == hull]
    h = np.isin(c.mid, ids)
    j = (fbm(P * (.6, .6, 2), 3, 41) - .5) * .06
    v = fbm(P * 1.3, 4, 42)
    r = (h & (P[:, 2] < j - .02))
    c.C[r] = rgb(red) * (0.8 + .5 * v[r, None])
    c.Rg[r] = .85
    b = h & (P[:, 2] >= j - .02) & (P[:, 2] < boot_h)
    c.C[b] = rgb(boot) * (.8 + .5 * v[b, None])
    al = h & (P[:, 2] < boot_h * 1.6)
    g = smooth(.45, .8, fbm(P * (2.2, 2.2, .7), 3, 43)) * smooth(boot_h * 1.6, -.1, P[:, 2]) * al
    c.C = mix(c.C, rgb('4f5a3a')[None], g * .6)
    st = noise3(np.stack([P[:, 0] * 3.1, P[:, 1] * 3.1, P[:, 2] * .22], 1), 44) * .6 + noise3(np.stack([P[:, 0] * 9, P[:, 1] * 9, P[:, 2] * .5], 1), 45) * .4
    s = smooth(.62, .8, st) * (np.abs(c.N[:, 2]) < .75) * c.wearable * rust
    c.C = mix(c.C, rgb(rusty)[None], s * (P[:, 2] > 0))
    up = np.clip(c.N[:, 2], 0, 1)
    c.C *= (1 - .16 * up * smooth(.4, .8, v))[:, None]


def track_prim(path, x0, x1, thick, reps, lods=(1, 1, 2), teeth=0.0, lod=2):
    """kapalı (y,z) yolu boyunca palet; UV: u enine 0..1, v boyunca kesintisiz tekrar"""
    path = np.asarray(path, float)
    n = len(path)
    out = []
    for l in range(3):
        p = path[::lods[l]] if l else path
        m = len(p)
        d = np.linalg.norm(np.roll(path, -1, 0) - path, axis=1)
        cum = np.concatenate([[0], np.cumsum(d)])
        idx = list(range(0, n, lods[l] if l else 1))
        vv = [cum[i] / cum[-1] * reps for i in idx] + [reps]
        t = nrm(np.roll(p, -1, 0) - np.roll(p, 1, 0))
        nn = np.stack([t[:, 1], -t[:, 0]], 1)  # dışa
        c = p.mean(0)
        if ((p - c) * nn).sum() < 0:
            nn = -nn
        k = teeth if l == 0 else 0
        off = np.array([thick / 2 + (k if i % 2 else 0) for i in range(m)])[:, None]
        o, i_ = p + nn * off, p - nn * thick / 2
        V = np.concatenate([np.c_[np.full(m, x0), o], np.c_[np.full(m, x1), o], np.c_[np.full(m, x1), i_], np.c_[np.full(m, x0), i_]])
        F, G, UV = [], [], []
        for a in range(m):
            b = (a + 1) % m
            va, vb = vv[a], vv[a + 1]
            for r, (ua, ub) in enumerate(((0, 1), (.02, .06), (1, 0), (.06, .02))):
                f = [r * m + a, r * m + b, ((r + 1) % 4) * m + b, ((r + 1) % 4) * m + a]
                F.append(f)
                G.append(r)
                UV.append(np.array([(ua, va), (ua, vb), (ub, vb), (ub, va)]))
        ctr = V.mean(0)
        if np.dot(newell(V[F[0]]), np.r_[0, nn[0]]) < 0:
            F = [f[::-1] for f in F]
            UV = [u[::-1] for u in UV]
        out.append((V, F, G, UV))
    return Prim(out, mat='track', lod=lod, smooth=30 if teeth else 50)


def wrap_path(circles, step=.12, top=None):
    """(y,z,r) daireleri saran dış teğet yolu (dışbükey), eşit aralıklı"""
    pts = []
    for y, z, r in circles:
        for a in np.linspace(0, 2 * np.pi, 72, endpoint=False):
            pts.append((y + r * np.cos(a), z + r * np.sin(a)))
    pts = sorted(set(pts))

    def half(ps):
        h = []
        for p in ps:
            while len(h) > 1 and (h[-1][0] - h[-2][0]) * (p[1] - h[-2][1]) - (h[-1][1] - h[-2][1]) * (p[0] - h[-2][0]) <= 0:
                h.pop()
            h.append(p)
        return h[:-1]
    h = np.array(half(pts) + half(pts[::-1]))
    q = np.concatenate([h, h[:1]])
    d = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(q, axis=0), axis=1))])
    n = int(round(d[-1] / step / 4)) * 4
    s = np.linspace(0, d[-1], n, endpoint=False)
    return np.stack([np.interp(s, d, q[:, 0]), np.interp(s, d, q[:, 1])], 1)


def track_texture(links=2, S=256):
    """V boyunca kesintisiz palet: V 0..1 = `links` bakla"""
    y, x = np.mgrid[0:S, 0:S]
    u, v = (x + .5) / S, (y + .5) / S
    w = (v * links) % 1
    H = np.zeros((S, S))
    H += .6 * (smooth(.03, .08, w) * (1 - smooth(.92, .97, w)))
    pad = np.maximum(np.abs(np.abs(u - .5) - .235) - .17, np.abs(w - .5) - .3)
    H += 1.0 * smooth(.02, -.02, pad)
    gr = np.abs(((u * 10) % 1) - .5)
    H -= .35 * smooth(.02, -.02, pad) * smooth(.12, .06, gr)
    H += 1.4 * (np.abs(u - .5) < .025) * (np.abs(w - .5) < .22)
    end = (np.minimum(u, 1 - u) < .055) & (np.abs(w - .5) < .36)
    H += .8 * end
    P = np.stack([np.cos(v * 2 * np.pi).ravel() * 2, np.sin(v * 2 * np.pi).ravel() * 2, u.ravel() * 8], 1)
    n = fbm(P * 2, 4, 3).reshape(S, S)
    rub = smooth(.02, -.02, pad)
    C = rgb('4b4741')[None, None] * np.ones((S, S, 1))
    C = C * (1 - rub[..., None]) + rgb('262422') * rub[..., None]
    low = np.clip(1 - H / 1.2, 0, 1)
    mud = np.clip(low * .9 + (n - .5) * 1.6, 0, 1)
    C = C * (1 - mud[..., None] * .8) + rgb('6d5b42') * (.7 + n[..., None] * .6) * mud[..., None] * .8
    C *= (.62 + .38 * np.clip(H / .8, 0, 1))[..., None]
    pol = end | ((np.abs(u - .5) < .025) & (np.abs(w - .5) < .22))
    C[pol] = C[pol] * .4 + rgb('8a857c') * .6
    gx = (np.roll(H, -1, 1) - np.roll(H, 1, 1)) * 1.6
    gy = (np.roll(H, -1, 0) - np.roll(H, 1, 0)) * 1.6
    N = nrm(np.stack([-gx, -gy, np.ones_like(H)], 2)) * .5 + .5
    O = np.stack([.5 + .5 * np.clip(H, 0, 1), np.where(pol, .45, .9), np.where(pol, .7, .1)], 2)
    return C, N, O
