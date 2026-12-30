# Hava modelleri icin ortak kitaplik: parametrik yuzeyler, atlas paketleme, numpy doku boyama, GLB cikisi.
# Her yama (patch) = bir UV adasi. UV metre cinsinden, LOD'lar arasinda ayni fonksiyondan gelir; boylece tek atlas paylasilir.
import bpy, math, os, json, struct, time, ctypes
import numpy as np
from collections import OrderedDict

try:  # arka plan sureci verimlilik kipine dusmesin
    _k = ctypes.windll.kernel32; _k.GetCurrentProcess.restype = ctypes.c_void_p
    class _PT(ctypes.Structure): _fields_ = [('v', ctypes.c_ulong), ('c', ctypes.c_ulong), ('s', ctypes.c_ulong)]
    _k.SetProcessInformation(ctypes.c_void_p(_k.GetCurrentProcess()), 4, ctypes.byref(_PT(1, 1, 0)), 12)
except Exception: pass
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.join(ROOT, 'client', 'public', 'models')
A3 = lambda *v: np.array(v, float)


def unit(v):
    v = np.asarray(v, float)
    return v / (np.linalg.norm(v) + 1e-12)


def pchip(x, y, q):
    """Monoton kubik ara deger; x artan, y (k,m)."""
    x = np.asarray(x, float); y = np.asarray(y, float); q = np.asarray(q, float)
    if len(x) == 2:
        t = ((q - x[0]) / (x[1] - x[0]))[:, None]
        return y[0] * (1 - t) + y[1] * t
    h = np.diff(x)[:, None]; d = np.diff(y, axis=0) / h
    m = np.zeros_like(y)
    w1 = 2 * h[1:] + h[:-1]; w2 = h[1:] + 2 * h[:-1]
    same = d[:-1] * d[1:] > 0
    with np.errstate(divide='ignore', invalid='ignore'):
        hm = (w1 + w2) / (w1 / d[:-1] + w2 / d[1:])
    m[1:-1] = np.where(same, np.nan_to_num(hm), 0)
    m[0] = d[0]; m[-1] = d[-1]
    i = np.clip(np.searchsorted(x, q) - 1, 0, len(x) - 2)
    t = ((q - x[i]) / (x[i + 1] - x[i]))[:, None]; hh = h[i]
    return ((1 + 2 * t) * (1 - t) ** 2 * y[i] + t * (1 - t) ** 2 * hh * m[i]
            + t * t * (3 - 2 * t) * y[i + 1] + t * t * (t - 1) * hh * m[i + 1])


def grid_faces(m, n):
    return [(i * n + j, i * n + j + 1, (i + 1) * n + j + 1, (i + 1) * n + j) for i in range(m - 1) for j in range(n - 1)]


def newell(P):
    Q = np.roll(P, -1, axis=0)
    return np.cross(P, Q).sum(0)


class Patch:
    __slots__ = ('key', 'V', 'F', 'UV', 'AB', 'surf', 'spec', 'scale', 'dup', 'part', 'vc')


class B:
    """Bir LOD kurucusu. Butun koordinatlar dunya (model) uzayinda yazilir."""

    def __init__(self, lod):
        self.lod = lod; self.patches = []; self.parts = OrderedDict(); self.empties = []
        self.seen = set(); self.M = np.eye(4); self.sfx = ''; self.cur = 'body'
        self.parts['body'] = dict(origin=A3(0, 0, 0), parent=None)

    def pick(self, v):
        return v[min(self.lod, len(v) - 1)] if isinstance(v, (tuple, list)) else v

    # --- baglamlar
    def part(self, name, origin=(0, 0, 0), parent=None, pitch=0):
        """pitch: dugumun bekleme yukselisi (derece); geometri 0 derecede yazilir. L2'de geometriye islenir."""
        o = (self.M @ np.append(np.asarray(origin, float), 1))[:3]
        if self.lod == 2:
            if pitch: return _Set(self, cur='body', M=self.M @ T(*origin) @ Rot('x', pitch) @ T(*(-np.asarray(origin, float))))
            name = 'body'
        elif name not in self.parts: self.parts[name] = dict(origin=o, parent=parent, pitch=pitch)
        return _Set(self, cur=name)

    def xf(self, M, sfx=''):
        return _Set(self, M=self.M @ M, sfx=self.sfx + sfx)

    def side(self, s):
        """s=1 sag (R), s=-1 sol (L): +x tarafinda yazilani aynalar."""
        return self.xf(np.diag([s, 1, 1, 1]).astype(float), '_R' if s > 0 else '_L')

    def swatch(self, *names, at=(0, 0, 1.8)):
        """duz renkli kucuk parcalar icin gizli renk ornegi; sonra surf='sw:ad'"""
        if self.lod == 0:
            for i, n in enumerate(names):
                q = np.array([(0, 0), (.05, 0), (.05, .05), (0, .05)]); P = np.stack([q[:, 0] + i * .06, q[:, 1], q[:, 0] * 0], 1) + np.asarray(at, float)
                self.add('sw_' + n, P, [(0, 1, 2, 3)], q, None, n, None, 1.0, share=True)

    def empty(self, name, p, parent=None):
        if self.lod == 0:
            self.empties.append((name, (self.M @ np.append(np.asarray(p, float), 1))[:3], parent))

    # --- cekirdek
    def add(self, key, V, F, UV, AB=None, surf='skin', spec=None, scale=1.0, ref=None, center=None, inside=False, vc=None, share=False):
        """ref: beklenen normal yonu; center: (n,3) disari yonu icin merkez. share: ayni key'i tekrar kullan (kopya)."""
        V = np.asarray(V, float).reshape(-1, 3)
        if not isinstance(surf, str) and len(surf) and all(x and x.startswith('sw:') for x in surf): surf = surf[0]
        if isinstance(surf, str) and surf.startswith('sw:'): surf = surf[3:]; key = 'sw_' + surf; share = True; UV = np.full((len(V), 2), .025); scale = 1.0; spec = None
        if isinstance(surf, str): surf = [surf] * len(F)
        keep = [i for i, s in enumerate(surf) if s]
        F = [F[i] for i in keep]; surf = [surf[i] for i in keep]
        if not F: return
        if ref is not None or center is not None:
            tot = 0
            for f in F:
                P = V[list(f)]; n = newell(P)
                r = ref if ref is not None else P.mean(0) - np.asarray(center).reshape(-1, 3)[f[0] if np.ndim(center) > 1 else 0]
                tot += float(np.dot(n, r))
            if (tot < 0) != bool(inside): F = [tuple(reversed(f)) for f in F]
        W = V @ self.M[:3, :3].T + self.M[:3, 3]
        if np.linalg.det(self.M[:3, :3]) < 0: F = [tuple(reversed(f)) for f in F]
        p = Patch(); p.key = key if share else key + self.sfx
        p.V = W; p.F = F; p.UV = np.asarray(UV, float).reshape(-1, 2)
        p.AB = np.zeros((len(V), 2)) if AB is None else np.asarray(AB, float).reshape(-1, 2)
        p.surf = surf; p.spec = spec; p.scale = scale; p.part = self.cur; p.vc = vc
        n = 0; k = p.key
        while p.key in self.seen and not share: n += 1; p.key = f'{k}#{n}'
        p.dup = p.key in self.seen; self.seen.add(p.key)
        self.patches.append(p)

    # --- govde loftu
    # istasyon: (y, xc, zc, w, ht, hb, nt, nb)
    def loft(self, key, keys, segs=(28, 16, 8), sub=(3, 1, 0), charts=2, tr=(0, 1), surf='skin', spec=None, scale=1.0,
             deform=None, must=(), cap=(None, None), inside=False, rake=0.0, step=1, share=False, drop=()):
        K = np.array(sorted([tuple(k) for k in keys]), float)
        yk = K[:, 0]; s = self.pick(sub)
        if s == 0:
            idx = sorted(set(list(range(0, len(yk), 2)) + [len(yk) - 1])); ys = yk[idx]
        else:
            ys = np.concatenate([np.linspace(yk[i], yk[i + 1], s + 1)[:-1] for i in range(len(yk) - 1)] + [yk[-1:]])
        if self.lod < 2 and len(must):
            m = np.array(must); ys = np.array([y for y in ys if y in yk or np.min(abs(m - y)) > .06])
            ys = np.concatenate([ys, m])
        ys = np.unique(np.round(ys, 5))
        n = self.pick(segs)
        ts = np.linspace(tr[0], tr[1], int(round(n * (tr[1] - tr[0]))) + 1)

        def ring(yq, t):
            S = pchip(yk, K[:, 1:], yq); th = 2 * np.pi * np.asarray(t)
            sn, cs = np.sin(th), np.cos(th); sn[abs(sn) < 1e-9] = 0; cs[abs(cs) < 1e-9] = 0
            xc, zc, w, ht, hb, nt, nb = [S[:, i][:, None] for i in range(7)]
            N = np.where(cs > 0, nb, nt); H = np.where(cs > 0, hb, ht)
            x = xc + w * np.sign(sn) * abs(sn) ** (2 / N); z = zc - H * np.sign(cs) * abs(cs) ** (2 / N)
            Y = np.broadcast_to(np.asarray(yq)[:, None], x.shape) + (rake * (z - zc) * np.clip(1 - (yk[-1] - np.asarray(yq)[:, None]) / 1.2, 0, 1) if rake else 0)
            return np.stack([x, Y, z], -1), np.stack([xc[:, 0], np.asarray(yq), zc[:, 0]], -1)
        P, C = ring(ys, ts)
        T = np.linspace(tr[0], tr[1], 97); PT, _ = ring(ys, T)
        arc = np.concatenate([np.zeros((len(ys), 1)), np.cumsum(np.linalg.norm(np.diff(PT, axis=1), axis=2), 1)], 1)
        yf = np.linspace(ys[0], ys[-1], 241)
        yf = np.linspace(yk[0], yk[-1], 241)
        if deform is not None: P = deform(P, ys, ts)
        for c in range(charts):
            t0 = tr[0] + (tr[1] - tr[0]) * c / charts; t1 = tr[0] + (tr[1] - tr[0]) * (c + 1) / charts; tm = (t0 + t1) / 2
            j = [i for i in range(len(ts)) if t0 - 1e-6 <= ts[i] <= t1 + 1e-6]
            Pm, _ = ring(yf, [tm]); vv = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(Pm[:, 0], axis=0), axis=1))])
            v = np.interp(ys, yf, vv)
            U = np.stack([np.interp(ts[j], T, a) - np.interp(tm, T, a) for a in arc])
            m, k = len(ys), len(j); Q = P[:, j]
            UV = np.stack([U, np.repeat(v[:, None], k, 1)], -1)
            AB = np.stack([np.repeat(ys[:, None], k, 1), np.repeat(ts[j][None], m, 0)], -1)
            F = grid_faces(m, k); sf = surf
            if callable(surf):
                sf = [surf((ys[i] + ys[i + 1]) / 2, (ts[j[q]] + ts[j[q + 1]]) / 2) for i in range(m - 1) for q in range(k - 1)]
            self.add(f'{key}{c}', Q, F, UV, AB, sf, spec, scale, center=np.repeat(C[:, None], k, 1), inside=inside, share=share)
        for e, sf in ((0, cap[0]), (-1, cap[1])):
            if sf:
                Q = P[e]; Q = Q[:-1] if tr == (0, 1) else Q
                self.add(f'{key}_cap{e}', Q, [tuple(range(len(Q)))], Q[:, [0, 2]], None, sf, None, scale, ref=A3(0, 1 if e else -1, 0) * (-1 if inside else 1), share=share)

    # --- kanat / dumen yuzeyi. secs: (s, yle, chord, kalinlik_m, [n kaymasi])
    def wing(self, key, secs, O=(0, 0, 0), S=(1, 0, 0), N=(0, 0, 1), y0=None, y1=None, nc=(9, 5, 2), ns=(1, 1, 1), camber=0.0,
             surf='skin', spec=None, scale=1.0, caps=(True, True), tail='dark', capsurf=None, share=False, nose=.02):
        """y1: firar kenarini bu y'de kes (ana kanat); y0: bu y'den basla (kumanda yuzeyi)."""
        K = np.array([tuple(s) + (0,) * (5 - len(s)) for s in secs], float); O, S, N = map(lambda a: np.asarray(a, float), (O, S, N))
        q = self.pick(ns); ss = np.unique(np.concatenate([np.linspace(K[i, 0], K[i + 1, 0], q + 1) for i in range(len(K) - 1)]))
        L = np.stack([np.interp(ss, K[:, 0], K[:, i]) for i in range(1, 5)], 1)
        k = self.pick(nc)
        th = lambda c: 5 * (.2969 * np.sqrt(np.clip(c, 0, 1)) - .126 * c - .3516 * c ** 2 + .2843 * c ** 3 - .1036 * c ** 4)
        caplines = []
        for sd in (1, -1):
            P = []; UV = []; AB = []
            for s, (yle, ch, tk, off) in zip(ss, L):
                a = 0 if y0 is None else (yle - y0) / ch; e = 1 if y1 is None else (yle - y1) / ch
                r = np.linspace(0, 1, k + 1); c = a + (e - a) * (r ** 1.9 if a == 0 else r)
                hh = sd * th(c) * tk + camber * 4 * c * (1 - c) * ch
                fc = np.linspace(0, 1, 121) ** 1.9; fz = sd * th(fc) * tk + camber * 4 * fc * (1 - fc) * ch
                ar = np.concatenate([[0], np.cumsum(np.hypot(np.diff(fc) * ch, np.diff(fz)))])
                yy = yle - c * ch; v = yle - np.interp(c, fc, ar)
                if a > 0:  # yuvarlak menteşe burnu
                    zz = camber * 4 * c[0] * (1 - c[0]) * ch
                    hh = np.concatenate([[zz, zz + (hh[0] - zz) * .75], hh]); yy = np.concatenate([[yy[0] + nose, yy[0] + nose * .6], yy])
                    v = np.concatenate([[v[0] + nose + abs(hh[2] - zz), v[0] + nose * .5 + abs(hh[2] - zz) * .3], v]); c = np.concatenate([[c[0], c[0]], c])
                    if self.lod == 2: hh, yy, v, c = hh[2:], yy[2:], v[2:], c[2:]
                P.append(O + S * s + N * (off + hh)[:, None] + A3(0, 1, 0) * yy[:, None] - A3(0, 1, 0) * 0)
                UV.append(np.stack([np.full(len(c), s), v], 1)); AB.append(np.stack([np.full(len(c), s), c], 1))
            P = np.array(P); UV = np.array(UV); AB = np.array(AB); m, n = P.shape[:2]
            sf = surf if isinstance(surf, str) else [surf((ss[i] + ss[i + 1]) / 2, (AB[i, j, 1] + AB[i, j + 1, 1]) / 2) for i in range(m - 1) for j in range(n - 1)]
            self.add(f'{key}_{"t" if sd > 0 else "b"}', P, grid_faces(m, n), UV, AB, sf, spec, scale, ref=N * sd, share=share)
            caplines.append(P)
        T, Bt = caplines; n = T.shape[1]
        for on, i, d in ((caps[0], 0, -1), (caps[1], -1, 1)):
            if on and (self.lod < 2 or (d == 1 and L[i, 2] > .06)):
                V = np.concatenate([T[i], Bt[i]]); uv = np.stack([V @ A3(0, 1, 0), V @ N], 1)
                self.add(f'{key}_e{d}', V, grid_faces(2, n), uv, None, capsurf or (surf if isinstance(surf, str) else 'skin'), None, scale, ref=S * d, share=share)
        if y1 is not None:
            V = np.stack([T[:, -1], Bt[:, -1]]); m = V.shape[1]
            uv = np.stack([V @ S, V @ N], -1)
            self.add(f'{key}_sp', V, grid_faces(2, m), uv, None, tail, None, scale, ref=A3(0, -1, 0), share=share)

    # --- donel cisim. prof: [(d, r)], eksen boyunca
    def lathe(self, key, prof, O=(0, 0, 0), ax=(0, 1, 0), segs=(16, 10, 6), surf='metal', scale=1.0, inside=False, spec=None, share=False, phase=0.0, arcs=(0, 1), skipflat=False, brk=()):
        ax = unit(ax); O = np.asarray(O, float); n = max(3, int(round(self.pick(segs) * (arcs[1] - arcs[0]))))
        t = A3(0, 0, 1) if abs(ax[2]) < .9 else A3(0, 1, 0); e1 = unit(np.cross(t, ax)); e2 = np.cross(ax, e1)
        th = np.linspace(arcs[0] * 2 * np.pi, arcs[1] * 2 * np.pi, n + 1) + phase; th0 = (th[0] + th[-1]) / 2
        nseg = len(prof) - 1; sf = [surf] * nseg if isinstance(surf, str) else list(surf)
        flat = [abs(prof[i + 1][1] - prof[i][1]) > 2.5 * abs(prof[i + 1][0] - prof[i][0]) for i in range(nseg)]
        i = 0; g = 0
        while i < nseg:
            j = i
            while j + 1 < nseg and flat[j + 1] == flat[i] and j + 1 not in brk: j += 1
            pr = np.array(prof[i:j + 2], float); m = len(pr)
            R = pr[:, 1][:, None]; D = pr[:, 0][:, None]
            P = O + ax * D[..., None] + e1 * (R * np.cos(th))[..., None] + e2 * (R * np.sin(th))[..., None]
            if flat[i]: UV = np.stack([R * np.cos(th), R * np.sin(th)], -1)
            else:
                v = np.concatenate([[0], np.cumsum(np.hypot(np.diff(pr[:, 0]), np.diff(pr[:, 1])))])
                UV = np.stack([(th - th0) * np.repeat(R, n + 1, 1), np.repeat(v[:, None], n + 1, 1)], -1)
            AB = np.stack([np.repeat(D, n + 1, 1), np.repeat((th[None] / 2 / np.pi), m, 0)], -1)
            fs = [sf[i + a] for a in range(m - 1) for _ in range(n)]
            # yon: profil teğetine dik disari
            F = grid_faces(m, n + 1)
            f = max(range(len(F)), key=lambda q: np.linalg.norm(newell(P.reshape(-1, 3)[list(F[q])])))
            a = f // n; q = P.reshape(-1, 3)[list(F[f])].mean(0) - O; rad = unit(q - ax * np.dot(q, ax) + 1e-9 * e1)
            nn = unit(newell(P.reshape(-1, 3)[list(F[f])])); d = pr[a + 1] - pr[a]
            want = (rad * d[0] - ax * d[1]) * (1 if prof[-1][0] >= prof[0][0] else -1)  # profil yonunden bagimsiz: disari
            if (np.dot(nn, want) < 0) != inside: F = [tuple(reversed(x)) for x in F]
            if not (skipflat and flat[i]): self.add(f'{key}_{g}', P, F, UV, AB, fs, spec, scale, share=share)
            g += 1; i = j + 1

    # --- pahli kutu
    def box(self, key, c, size, ch=.02, surf='skin', R=None, scale=1.0, spec=None, share=False, minlod=1, taper=(1, 1)):
        """R: 3x3 donus. minlod: bu LOD'dan sonra atilir."""
        if self.lod > minlod: return
        c = np.asarray(c, float); hx, hy, hz = np.asarray(size, float) / 2; ch = min(ch, hx * .9, hz * .9, hy * .9) if self.lod == 0 else 0
        R = np.eye(3) if R is None else R
        rg = lambda a, b, h: [(-a + h, -b), (a - h, -b), (a, -b + h), (a, b - h), (a - h, b), (-a + h, b), (-a, b - h), (-a, -b + h)] if h else [(-a, -b), (a, -b), (a, b), (-a, b)]
        rows = [(-hy, ch, 1), (-hy + ch, 0, 1), (hy - ch, 0, 0), (hy, ch, 0)] if ch else [(-hy, 0, 1), (hy, 0, 0)]
        base = rg(hx, hz, ch); base.append(base[0]); q = np.array(base)
        per = [2 * hx, 2 * hz, 2 * hx, 2 * hz]
        if ch: u = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(q, axis=0).T))])
        else: u = np.concatenate([[0], np.cumsum(per)])
        P = []; UV = []; vv = 0
        for i, (y, ins, low) in enumerate(rows):
            tp = 1 if low else taper[0]; tz = 1 if low else taper[1]
            r = np.array(rg(hx * tp - ins, hz * tz - ins, ch)); r = np.concatenate([r, r[:1]])
            if i: vv += (ch * 1.41 if (ch and i != 2) else 2 * (hy - ch))
            P.append(np.stack([r[:, 0], np.full(len(r), y), r[:, 1]], 1)); UV.append(np.stack([u, np.full(len(r), vv)], 1))
        P = np.array(P); AB = np.array(UV)
        tr = lambda V: V.reshape(-1, 3) @ R.T + c
        F = grid_faces(len(P), P.shape[1])
        self.add(key + '_s', tr(P), F, UV, AB, surf, spec, scale, center=c, share=share)
        for e, d in ((0, -1), (-1, 1)):
            Q = P[e][:-1]; self.add(f'{key}_{"ab"[e]}', tr(Q), [tuple(range(len(Q)))], Q[:, [0, 2]] * A3(d, 1), Q[:, [0, 2]], surf, spec, scale, ref=R @ A3(0, d, 0), share=share)

    # --- buyuk zemin plakasi: ust yuz duzlemsel, kenarlar ayri serit
    def slab(self, key, poly, z0, z1, ch=.08, surf='concrete', scale=1.0, side=.5):
        Q = np.array(poly, float); n = len(Q); c = Q.mean(0); a = Q - c; ch = ch if self.lod < 2 else 0
        e = np.roll(Q, -1, 0) - Q; nr = np.stack([e[:, 1], -e[:, 0]], 1) / np.linalg.norm(e, axis=1, keepdims=True); nr *= np.sign(np.sum(nr * a, 1, keepdims=True)); m = nr + np.roll(nr, 1, 0); In = Q - m / (1 + np.sum(nr * np.roll(nr, 1, 0), 1, keepdims=True)) * ch
        top = np.column_stack([In, np.full(n, z1)]); self.add(key + 't', top, [tuple(range(n))], In, In, surf, None, scale, ref=A3(0, 0, 1))
        for i in range(n):
            j = (i + 1) % n; L = np.linalg.norm(Q[j] - Q[i]); r = [(top[i], top[j], 0)] + ([(np.array([*Q[i], z1 - ch]), np.array([*Q[j], z1 - ch]), ch * 1.41)] if ch else []) + [(np.array([*Q[i], z0]), np.array([*Q[j], z0]), ch * 1.41 + z1 - ch - z0)]
            P = np.array([[p, q] for p, q, _ in r]); UV = np.array([[(0, v), (L, v)] for _, _, v in r]); self.add(f'{key}s{i}', P, grid_faces(len(r), 2), UV, UV, surf, None, side, ref=A3(*nr[i], .1))

    # --- plaka: 2B cokgen (p,q) -> O + U p + V q, kalinlik W boyunca
    def plate(self, key, poly, O, U, V, t, surf='skin', scale=1.0, rim=None, minlod=1, share=False, spec=None):
        if self.lod > minlod: return
        O, U, V = np.asarray(O, float), unit(U), unit(V); W = np.cross(U, V); Q = np.array(poly, float)
        b = O + U * Q[:, :1] + V * Q[:, 1:]; n = len(Q)
        for s in (1, -1):
            self.add(f'{key}_{"f" if s > 0 else "g"}', b + W * t / 2 * s, [tuple(range(n))], Q * A3(s, 1), Q, surf, spec, scale, ref=W * s, share=share)
        r = np.concatenate([Q, Q[:1]]); u = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(r, axis=0).T))])
        bb = O + U * r[:, :1] + V * r[:, 1:]; P = np.stack([bb + W * t / 2, bb - W * t / 2]); UV = np.stack([np.stack([u, u * 0 + t * s], 1) for s in (0, 1)])
        F = grid_faces(2, n + 1); f = F[0]; e = r[1] - r[0]; area = np.sum(Q[:, 0] * np.roll(Q[:, 1], -1) - np.roll(Q[:, 0], -1) * Q[:, 1])
        want = (U * e[1] - V * e[0]) * np.sign(area)
        if np.dot(newell(P.reshape(-1, 3)[list(f)]), want) < 0: F = [tuple(reversed(x)) for x in F]
        self.add(key + '_r', P, F, UV, None, rim or surf, None, scale, share=share)

    # --- boru
    def pipe(self, key, pts, r, segs=(8, 5, 4), surf='metal', scale=1.0, caps=True, minlod=1, share=False):
        if self.lod > minlod: return
        p = np.array(pts, float); n = self.pick(segs); th = np.linspace(0, 2 * np.pi, n + 1)
        rr = np.broadcast_to(np.asarray(r, float), (len(p),))
        t = np.gradient(p, axis=0) if len(p) > 2 else np.repeat((p[1] - p[0])[None], 2, 0)
        up = A3(0, 0, 1) if abs(unit(p[-1] - p[0])[2]) < .9 else A3(1, 0, 0)
        P = []
        for a, d, q in zip(p, t, rr):
            d = unit(d); x = unit(np.cross(up, d)); y = np.cross(d, x)
            P.append(a + q * (x * np.cos(th)[:, None] + y * np.sin(th)[:, None]))
        P = np.array(P); v = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))])
        UV = np.stack([np.repeat((th * rr.max())[None], len(p), 0), np.repeat(v[:, None], n + 1, 1)], -1)
        self.add(key, P, grid_faces(len(p), n + 1), UV, UV, surf, None, scale, center=np.repeat(p[:, None], n + 1, 1), share=share)
        if caps and self.lod == 0:
            for e, d in ((0, -1), (-1, 1)):
                self.add(f'{key}_c{e}', P[e][:-1], [tuple(range(n))], np.stack([np.cos(th[:-1]), np.sin(th[:-1])], 1) * rr[e], None, surf, None, scale, ref=t[e] * d, share=share)


class _Set:
    def __init__(self, b, **kw): self.b, self.kw = b, kw
    def __enter__(self):
        self.old = {k: getattr(self.b, k) for k in self.kw}
        for k, v in self.kw.items(): setattr(self.b, k, v)
        return self.b
    def __exit__(self, *a):
        for k, v in self.old.items(): setattr(self.b, k, v)


def T(x=0, y=0, z=0):
    M = np.eye(4); M[:3, 3] = (x, y, z); return M


def Rot(axis, deg):
    a = math.radians(deg); c, s = math.cos(a), math.sin(a); M = np.eye(4)
    i, j = {'x': (1, 2), 'y': (2, 0), 'z': (0, 1)}[axis]
    M[i, i] = c; M[j, j] = c; M[i, j] = -s; M[j, i] = s
    return M


def R3(axis, deg): return Rot(axis, deg)[:3, :3]


# ------------------------------------------------------------------ mesh
FREE = ('glass', 'emissive')  # atlasa girmeyen yuzeyler


def to_mesh(name, patches, origin=(0, 0, 0), xfuv=None):
    V = []; F = []; UV = []; mats = []; off = 0; vc = []; hasvc = any(p.vc is not None for p in patches)
    for p in patches:
        V.append(p.V - origin); uv = p.UV * p.scale
        if xfuv is not None:
            if all(s in FREE for s in p.surf): uv = uv * 0
            else:
                a, b = xfuv[p.key]; z = (uv[:, 0] + 1j * uv[:, 1]) * a + b; uv = np.stack([z.real, z.imag], 1)
        for f, s in zip(p.F, p.surf):
            F.append(tuple(i + off for i in f)); UV.append(uv[list(f)])
            mats.append({'team': 1, 'glass': 2, 'emissive': 3}.get(s, 0))
            if hasvc: vc.append(p.vc[list(f)] if p.vc is not None else np.ones((len(f), 4)))
        off += len(p.V)
    me = bpy.data.meshes.new(name); me.from_pydata(np.concatenate(V).tolist(), [], F)
    l = me.uv_layers.new(name='UVMap'); l.data.foreach_set('uv', np.concatenate(UV).astype(np.float32).ravel())
    me.polygons.foreach_set('material_index', np.array(mats, dtype=np.int32))
    if hasvc:
        c = me.color_attributes.new('Color', 'FLOAT_COLOR', 'CORNER'); c.data.foreach_set('color', np.concatenate(vc).astype(np.float32).ravel())
        me.color_attributes.active_color = c
    me.update(); return me


def weld(me, angle=36):
    import bmesh
    bm = bmesh.new(); bm.from_mesh(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=2e-5)
    bmesh.ops.dissolve_degenerate(bm, edges=bm.edges, dist=1e-5)
    bm.to_mesh(me); bm.free()
    me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    me.set_sharp_from_angle(angle=math.radians(angle)); me.update()


def cutsec(secs, s0, s1):
    K = np.array([tuple(s) + (0,) * (5 - len(s)) for s in secs], float); ss = [s0] + [s for s in K[:, 0] if s0 + 1e-4 < s < s1 - 1e-4] + [s1]
    return [(s, *[float(np.interp(s, K[:, 0], K[:, i])) for i in range(1, 5)]) for s in ss]


def wheel(b, key, c, r, w, segs=(16, 9, 6), share=False, scale=.8, ax=(1, 0, 0)):
    b.lathe(key, [(-w * .28, 0), (-w * .3, r * .22), (-w * .22, r * .5), (-w * .4, r * .6), (-w * .5, r * .78), (-w * .38, r * .95), (-w * .2, r), (w * .2, r), (w * .38, r * .95), (w * .5, r * .78), (w * .4, r * .6), (w * .22, r * .5), (w * .3, r * .22), (w * .28, 0)]
            if b.lod == 0 else [(-w * .3, 0), (-w * .5, r * .78), (-w * .2, r), (w * .2, r), (w * .5, r * .78), (w * .3, 0)], O=c, ax=ax, segs=segs,
            surf=(['galv'] * 3 + ['rubber'] * 7 + ['galv'] * 3) if b.lod == 0 else 'sw:rubber', scale=scale, share=share)


def link(o): bpy.context.scene.collection.objects.link(o); return o


def select(objs):
    bpy.context.view_layer.update(); bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]


def pack(b, res):
    """L0 birincil yamalarini paketler -> key: (a, b) karmasik benzerlik donusumu, px/m."""
    prim = [p for p in b.patches if not p.dup and not all(s in FREE for s in p.surf)]
    me = to_mesh('pack', prim); o = link(bpy.data.objects.new('pack', me)); select([o])
    before = np.zeros(len(me.loops) * 2, np.float32); me.uv_layers[0].data.foreach_get('uv', before)
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.pack_islands(rotate=True, rotate_method='CARDINAL', scale=True, margin_method='FRACTION', margin=3.0 / res, shape_method='AABB' if os.environ.get('AIR_FAST') else os.environ.get('AIR_PACK', 'CONVEX'))
    bpy.ops.object.mode_set(mode='OBJECT')
    after = np.zeros_like(before); me.uv_layers[0].data.foreach_get('uv', after)
    z0 = before[0::2].astype(float) + 1j * before[1::2]; z1 = after[0::2].astype(float) + 1j * after[1::2]
    out = {}; i = 0; sc = []
    for p in prim:
        n = sum(len(f) for f in p.F); q0, q1 = z0[i:i + n], z1[i:i + n]; i += n
        m0, m1 = q0.mean(), q1.mean(); den = (abs(q0 - m0) ** 2).sum()
        a = ((q1 - m1) * np.conj(q0 - m0)).sum() / max(den, 1e-12); out[p.key] = (a, m1 - a * m0); sc.append(abs(a))
        err = abs(q0 * a + out[p.key][1] - q1).max()
        if err > 1e-3: print('UYARI pack hata', p.key, err)
    bpy.data.objects.remove(o); return out, float(np.median(sc)) * res, prim


def raster(prim, xfuv, res):
    me = to_mesh('ras', prim, xfuv=xfuv); me.calc_loop_triangles(); nt = len(me.loop_triangles)
    get = lambda c, a, n, t: (lambda x: (c.foreach_get(a, x), x)[1])(np.zeros(n, t))
    tv = get(me.loop_triangles, 'vertices', nt * 3, np.int32).reshape(-1, 3); tl = get(me.loop_triangles, 'loops', nt * 3, np.int32).reshape(-1, 3)
    tp = get(me.loop_triangles, 'polygon_index', nt, np.int32)
    co = get(me.vertices, 'co', len(me.vertices) * 3, np.float32).reshape(-1, 3).astype(float); vn = get(me.vertices, 'normal', len(me.vertices) * 3, np.float32).reshape(-1, 3)
    uv = get(me.uv_layers[0].data, 'uv', len(me.loops) * 2, np.float32).reshape(-1, 2).astype(float) * res
    AB = np.concatenate([p.AB for p in prim]); pf = np.concatenate([[k] * len(p.F) for k, p in enumerate(prim)]); sf = [s for p in prim for s in p.surf]
    surfs = sorted(set(sf)); si = np.array([surfs.index(s) for s in sf])
    # parametre gradyanlari
    X = co[tv]; e1, e2 = X[:, 1] - X[:, 0], X[:, 2] - X[:, 0]; m11, m12, m22 = (e1 * e1).sum(1), (e1 * e2).sum(1), (e2 * e2).sum(1); det = np.maximum(m11 * m22 - m12 ** 2, 1e-14)
    ab = AB[tv]; g = []
    for k in (0, 1):
        d1, d2 = ab[:, 1, k] - ab[:, 0, k], ab[:, 2, k] - ab[:, 0, k]
        g.append(np.sqrt(np.maximum((d1 * d1 * m22 - 2 * d1 * d2 * m12 + d2 * d2 * m11) / det, 1e-12)))
    tid = np.full((res, res), -1, np.int32); best = np.full((res, res), -1e9); Bc = np.zeros((res, res, 3), np.float32)
    for i in range(nt):
        a, b_, c = uv[tl[i]]; D = (b_[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b_[1] - a[1])
        if abs(D) < 1e-7: continue
        lo = np.floor(np.minimum(np.minimum(a, b_), c) - 1).astype(int); hi = np.ceil(np.maximum(np.maximum(a, b_), c) + 1).astype(int)
        x0, y0 = max(lo[0], 0), max(lo[1], 0); x1, y1 = min(hi[0], res), min(hi[1], res)
        if x1 <= x0 or y1 <= y0: continue
        xs = np.arange(x0, x1) + .5; ys = (np.arange(y0, y1) + .5)[:, None]
        w1 = ((xs - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (ys - a[1])) / D; w2 = ((b_[0] - a[0]) * (ys - a[1]) - (xs - a[0]) * (b_[1] - a[1])) / D; w0 = 1 - w1 - w2
        l = np.array([np.hypot(*(c - b_)), np.hypot(*(c - a)), np.hypot(*(b_ - a))]) / abs(D)  # 1/yukseklik
        md = np.minimum(np.minimum(w0 / l[0], w1 / l[1]), w2 / l[2])  # px cinsinden ic mesafe
        s = np.s_[y0:y1, x0:x1]; ok = (md > -1.0) & (md > best[s])
        if ok.any():
            best[s] = np.where(ok, md, best[s]); tid[s] = np.where(ok, i, tid[s]); Bc[s] = np.where(ok[..., None], np.stack([w0, w1, w2], -1), Bc[s])
    ok = tid >= 0; t = tid[ok]; w = Bc[ok][..., None]
    c = Ctx(); c.res = res; c.ok = ok; c.P = (X[t] * w).sum(1); n = (vn[tv[t]] * w).sum(1); c.N = n / (np.linalg.norm(n, axis=1, keepdims=True) + 1e-9)
    abt = (ab[t] * w).sum(1); c.a, c.b = abt[:, 0], abt[:, 1]; c.ga, c.gb = g[0][t], g[1][t]
    c.pid = pf[tp[t]]; c.sid = si[tp[t]]; c.surfs = surfs; c.prim = prim; bpy.data.meshes.remove(me)
    return c


def bake_ao(b, prim, xfuv, res, dist, samples):
    glass = lambda p: all(s in FREE for s in p.surf)
    me = to_mesh('ao', prim, xfuv=xfuv); o = link(bpy.data.objects.new('ao', me)); objs = [o]
    rest = [p for p in b.patches if p.dup and not glass(p)]
    if rest: objs.append(link(bpy.data.objects.new('ao2', to_mesh('ao2', rest))))
    me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    img = bpy.data.images.new('ao', res, res, float_buffer=True); img.colorspace_settings.name = 'Non-Color'
    m = bpy.data.materials.new('ao'); m.use_nodes = True; nd = m.node_tree.nodes.new('ShaderNodeTexImage'); nd.image = img; m.node_tree.nodes.active = nd
    for q in objs:
        q.data.materials.clear(); q.data.materials.append(m)
        q.data.polygons.foreach_set('material_index', np.zeros(len(q.data.polygons), np.int32))
    sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.samples = samples; sc.cycles.device = 'CPU'; sc.cycles.use_denoising = False
    w = sc.world or bpy.data.worlds.new('w'); sc.world = w; w.light_settings.distance = dist
    sc.render.bake.margin = 0; select([o])
    bpy.ops.object.bake(type='AO')
    px = np.zeros(res * res * 4, np.float32); img.pixels.foreach_get(px)
    for q in objs: bpy.data.objects.remove(q)
    bpy.data.images.remove(img)
    return px.reshape(res, res, 4)[..., 0]


# ------------------------------------------------------------------ boyama
_TAB = np.random.RandomState(7).rand(64, 64, 64).astype(np.float32)


def vnoise(P):
    i = np.floor(P).astype(np.int64); f = (P - i).astype(np.float32); f = f * f * (3 - 2 * f); i &= 63; j = (i + 1) & 63
    x0, y0, z0 = i.T; x1, y1, z1 = j.T; fx, fy, fz = f.T
    L = lambda a, b_, t: a + (b_ - a) * t
    return L(L(L(_TAB[x0, y0, z0], _TAB[x1, y0, z0], fx), L(_TAB[x0, y1, z0], _TAB[x1, y1, z0], fx), fy),
             L(L(_TAB[x0, y0, z1], _TAB[x1, y0, z1], fx), L(_TAB[x0, y1, z1], _TAB[x1, y1, z1], fx), fy), fz)


def fbm(P, oct=4):
    s = 0; a = .5; t = 0
    for k in range(oct): s = s + a * vnoise(P * 2 ** k + 17.3 * k); t += a; a *= .5
    return s / t


sm = lambda x, a, b_: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b_ - a), 0, 1))
hexc = lambda h: np.array([int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)])
frac = lambda x: x - np.floor(x)
hsh = lambda *k: frac(np.sin(sum(np.asarray(v, float) * c for v, c in zip(k, (12.9898, 78.233, 37.719, 9.131)))) * 43758.5453)

# renk, puruz, metal
SURF = {
    'skin': ('#808488', .52, .05), 'team': ('#f4f4f2', .5, .0), 'metal': ('#8d8f90', .36, .95), 'steel': ('#5f6264', .42, .85), 'dark': ('#26282a', .6, .35),
    'black': ('#0d0e0f', .85, 0), 'rubber': ('#1a1b1c', .92, 0), 'nozzle': ('#5d5650', .38, .9), 'hot': ('#1d1916', .7, .5), 'duct': ('#b9bcba', .5, 0),
    'cockpit': ('#3b4147', .7, 0), 'seat': ('#33372d', .85, 0), 'suit': ('#59603f', .9, 0), 'helmet': ('#c9cac6', .35, 0), 'visor': ('#15110b', .08, .3),
    'screen': ('#0f3b2b', .15, 0), 'white': ('#d9dad6', .45, 0), 'yellow': ('#d9a514', .5, 0), 'red': ('#a5261d', .5, 0), 'radome': ('#54585c', .6, 0),
    'window': ('#10181e', .08, .2), 'olive': ('#565b41', .62, 0), 'concrete': ('#a09c92', .9, 0), 'asphalt': ('#4a4b4c', .93, 0), 'bag': ('#a8956c', .96, 0),
    'bagu': ('#a8956c', .96, 0), 'wood': ('#80623c', .85, 0), 'brass': ('#a8803a', .35, .9), 'lens': ('#160d1c', .05, .4), 'tarp': ('#4c5138', .9, 0), 'galv': ('#9aa0a2', .5, .6), 'lamp': ('#e9d9a0', .3, 0),
    'tank': ('#5c6147', .8, 0), 'orange': ('#c2531a', .6, 0), 'blue': ('#2b4a72', .5, 0),
}


class Ctx:
    def sel(self, *names):
        ids = [self.surfs.index(n) for n in names if n in self.surfs]; return np.isin(self.sid, ids)

    def keys(self, pre):
        ids = [i for i, p in enumerate(self.prim) if p.key.startswith(pre)]; return np.isin(self.pid, ids)

    def noise(self, s, seed=0, st=(1, 1, 1), oct=4): return fbm(self.P * (s * np.array(st)) + 31.7 * seed + 100, oct)

    def mix(self, m, col, k=1.0):
        c = hexc(col) if isinstance(col, str) else np.asarray(col); m = (np.asarray(m, float) * k)[:, None]; self.col = self.col * (1 - m) + c * m

    def dark(self, m, k): self.col = self.col * (1 - (np.asarray(m, float) * k)[:, None])

    def base(self):
        n = len(self.P); self.col = np.zeros((n, 3)); self.rough = np.zeros(n); self.metal = np.zeros(n); self.h = np.zeros(n)
        for i, s in enumerate(self.surfs):
            m = self.sid == i; c, r, k = SURF[s]; self.col[m] = hexc(c); self.rough[m] = r; self.metal[m] = k

    def camo(self, cols, under=None, scale=.35, soft=.02, seed=0, surfs=('skin',), st=(1, .6, 1), under_z=-.35, bias=0.0):
        """cols: ana renk + lekeler; 3B konumdan, dikis izi yok."""
        m = self.sel(*surfs); P = self.P[m]; c = np.repeat(hexc(cols[0])[None], m.sum(), 0)
        for k, h in enumerate(cols[1:]):
            q = P * (scale * np.array(st)) + 50 + 23.1 * (k + seed); w = fbm(q * 1.7 + 9, 2)[:, None] * .5
            f = sm(fbm(q + w, 3), .52 - bias - soft, .52 - bias + soft)[:, None]; c = c * (1 - f) + hexc(h) * f
        if under:
            j = (fbm(P * .8 + 5, 3) - .5) * .5; f = sm(-(self.N[m, 2] + j * .6), -under_z - .06, -under_z + .06)[:, None]; c = c * (1 - f) + hexc(under) * f
        self.col[m] = c

    def panels(self, line=.46, rivet=.4, var=.05, depth=1.0, skip=(.05, .2)):
        px = 1 / self.pxm
        for pid, p in enumerate(self.prim):
            if not p.spec: continue
            m = (self.pid == pid) & self.sel('skin', 'team', 'radome', 'olive', 'white', 'galv')
            if not m.any(): continue
            s = p.spec; a, b_, ga, gb = self.a[m], self.b[m], self.ga[m], self.gb[m]
            la = np.sort(np.array(s.get('a', []), float)); lb = np.sort(np.array([x for x in s.get('b', []) if not isinstance(x, tuple)], float))
            d = np.full(len(a), 9.); al = np.zeros(len(a)); ca = np.zeros(len(a)); cb = np.zeros(len(a))
            box = []; ia = np.searchsorted(la, a) if len(la) else np.zeros(len(a), int); ib = np.searchsorted(lb, b_) if len(lb) else np.zeros(len(a), int)
            for q, (L, v, g, o, go, oi) in enumerate(((la, a, ga, b_, gb, ib), (lb, b_, gb, a, ga, ia))):
                if len(L):
                    kk = np.argmin(abs(v[:, None] - L), 1); dd = abs(v - L[kk]) / g; dd = np.where(hsh(kk * 1.7, oi, s.get('seed', 0) + pid * 3.7 + 9 + q) < s.get('skip', skip)[q], 9., dd)  # kesintili cizgi: sasirtmali panel al = np.where(dd < d, o / go, al); d = np.minimum(d, dd)
                i = np.searchsorted(L, v) if len(L) else np.zeros(len(v), int); E = np.concatenate([[v.min()], L, [v.max()]])
                lo, hi = E[i], E[i + 1]; box.append((i, (v - lo) / g, (hi - lo) / g))
            for x in s.get('b', []):
                if isinstance(x, tuple):
                    dd = np.where((a > x[1]) & (a < x[2]), abs(b_ - x[0]) / gb, 9); al = np.where(dd < d, a / ga, al); d = np.minimum(d, dd)
            w = s.get('w', .010); ln = np.clip((w / 2 + px - d) / px, 0, 1) * min(1, w * self.pxm + .35)
            i, u, U = box[0]; j, v, V = box[1]; sd = s.get('seed', 0) + pid * 3.7
            r1, r2, r3, r4 = hsh(i, j, sd), hsh(i, j, sd + 1), hsh(i, j, sd + 2), hsh(i, j, sd + 3)
            tone = (r1 - .5) * 2 * var; self.col[m] *= (1 + tone)[:, None]; self.rough[m] += (r2 - .5) * .1
            # erisim kapaklari
            hw = np.minimum(.10 + .2 * r3, U * .33); hh = np.minimum(.08 + .14 * r4, V * .33); cu = U * (.35 + .3 * r2); cv = V * (.35 + .3 * r3)
            q = np.maximum(abs(u - cu) - hw, abs(v - cv) - hh); on = (r4 < s.get('hatch', .35)) & (U > .35) & (V > .3)
            hl = np.where(on, np.clip((.004 + px - abs(q)) / px, 0, 1), 0) * .8; self.col[m] *= (1 + np.where(on & (q < 0), (r1 - .4) * .12, 0))[:, None]
            tot = np.maximum(ln, hl)
            grime = np.clip(1 - d / .07, 0, 1) ** 2 * .10 * sm(self.noise(1.3, 4)[m], .35, .7)
            self.col[m] *= (1 - line * tot - grime)[:, None]; self.h[m] -= tot * .006 * depth; self.rough[m] += tot * .15
            if rivet:
                sp = s.get('rv', .075); rd = s.get('ro', .032)
                rv = np.clip(1.25 - np.hypot(d - rd, (frac(al / sp) - .5) * sp) / max(px * .8, .008), 0, 1) * (ln < .1)
                self.h[m] += rv * .0022 * depth; self.col[m] *= (1 - rivet * .22 * rv)[:, None]

    def decal(self, f, c, n, up, size, col='#dcdcd6', alpha=.9, depth=.6, rough=None, metal=None, keys=None, facing=.35, h=0, surfs=None):
        """f(x,y)->0..1 maske, metre; c merkez, n yuzey normali, up yukari."""
        n = unit(n); up = unit(np.asarray(up, float) - n * np.dot(up, n)); r = np.cross(up, n); d = self.P - np.asarray(c, float)
        x, y = d @ r, d @ up; m = (abs(x) < size[0] / 2) & (abs(y) < size[1] / 2) & (abs(d @ n) < depth) & (self.N @ n > facing)
        if keys: m &= np.any([self.keys(k) for k in keys], 0)
        if surfs: m &= self.sel(*surfs)
        if not m.any(): return
        x, y = x[m], y[m]; o = (np.arange(3) - 1) / 3 / self.pxm; v = sum(f(x + i, y + j) for i in o for j in o) / 9.
        v = v * alpha * (1 - .35 * sm(self.noise(9, 3)[m], .58, .8)); c = hexc(col) if isinstance(col, str) else col
        self.col[m] = self.col[m] * (1 - v[:, None]) + c * v[:, None]
        if rough is not None: self.rough[m] = self.rough[m] * (1 - v) + rough * v
        if metal is not None: self.metal[m] = self.metal[m] * (1 - v) + metal * v
        self.h[m] += h * v

    def text(self, s, c, n, up, height, **kw):
        f, w = text_mask(s, height); self.decal(f, c, n, up, (w + .02, height * 1.5), **kw)

    def finish(self, ao, grime=.35, wear=.0, gs=1.0):
        """genel kir, AO, asinma"""
        g = self.noise(.9 * gs, 11, oct=5); st = self.noise(6 * gs, 12, (1, .08, 1), 3)
        self.col *= (1 - .16 * sm(g, .45, .75) - .10 * sm(st, .5, .8) + .06 * sm(1 - g, .5, .75))[:, None]
        fine = self.noise(38, 13, oct=2) - .5; self.col *= (1 + fine * .07)[:, None]; self.rough += (g - .5) * .16 + fine * .08
        a = ao[self.ok]; self.ao = np.where(self.keys('sw_'), 1, np.clip(a, 0, 1))
        dirt = (1 - self.ao) * grime; self.col *= (1 - dirt)[:, None]
        if wear:
            z = max(8, self.pxm / 9); q = sm(self.noise(z, 21, oct=4), .62, .68) * sm(self.noise(z / 9, 22), .5, .68) * self.sel('skin', 'olive') * wear
            self.mix(q, '#8b8d8c'); self.metal += q * .6; self.rough -= q * .1; self.h -= q * .0006


_TM = {}


def text_mask(s, height, font=None):
    if s in _TM: M, w1, asc = _TM[s]
    else:
        cu = bpy.data.curves.new('t', 'FONT'); cu.body = s; cu.resolution_u = 4
        try: cu.font = bpy.data.fonts.load('C:/Windows/Fonts/bahnschrift.ttf', check_existing=True)
        except Exception: pass
        o = link(bpy.data.objects.new('t', cu)); bpy.context.view_layer.update()
        me = o.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh(); me.calc_loop_triangles()
        V = np.array([v.co[:2] for v in me.vertices]); t = [tuple(x.vertices) for x in me.loop_triangles]
        lo, hi = V.min(0), V.max(0); q = 40 / .7; w, h = [int(math.ceil(x * q)) + 4 for x in hi - lo]; M = np.zeros((h, w), np.float32); V = (V - lo) * q + 2
        for a, b_, c in t:
            a, b_, c = V[a], V[b_], V[c]; D = (b_[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b_[1] - a[1])
            if abs(D) < 1e-9: continue
            x0, y0 = np.floor(np.min([a, b_, c], 0)).astype(int); x1, y1 = np.ceil(np.max([a, b_, c], 0)).astype(int) + 1
            X = np.arange(x0, x1) + .5; Y = (np.arange(y0, y1) + .5)[:, None]
            w1 = ((X - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (Y - a[1])) / D; w2 = ((b_[0] - a[0]) * (Y - a[1]) - (X - a[0]) * (b_[1] - a[1])) / D
            M[y0:y1, x0:x1] = np.maximum(M[y0:y1, x0:x1], (w1 >= -1e-3) & (w2 >= -1e-3) & (w1 + w2 <= 1.001))
        bpy.data.objects.remove(o); _TM[s] = (M, w, h); w1, asc = w, h
    k = asc / height
    def f(x, y):
        i = np.floor(x * k + w1 / 2).astype(int); j = np.floor(y * k + asc / 2).astype(int); ok = (i >= 0) & (j >= 0) & (i < w1) & (j < asc)
        return np.where(ok, M[np.clip(j, 0, asc - 1), np.clip(i, 0, w1 - 1)], 0)
    return f, w1 / k


rect = lambda w, h: (lambda x, y: ((abs(x) < w / 2) & (abs(y) < h / 2)).astype(float))
frame = lambda w, h, t: (lambda x, y: ((abs(x) < w / 2) & (abs(y) < h / 2) & ~((abs(x) < w / 2 - t) & (abs(y) < h / 2 - t))).astype(float))
disc = lambda r, r0=0: (lambda x, y: ((np.hypot(x, y) < r) & (np.hypot(x, y) >= r0)).astype(float))
stripes = lambda w, h, p: (lambda x, y: ((abs(x) < w / 2) & (abs(y) < h / 2) & (frac((x + y) / p) < .5)).astype(float))
tri = lambda s, t=0: (lambda x, y: (lambda d: ((d > 0) & ((d < t) if t else True)).astype(float))(np.minimum(y + s * .29, (s * .58 - y - abs(x) * 1.732) / 2)))


def dilate(img, ok, it=10):
    img = img.copy(); ok = ok.copy()
    for _ in range(it):
        s = np.zeros_like(img); c = np.zeros(ok.shape)
        for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0), (1, 1), (-1, -1), (1, -1), (-1, 1)):
            k = np.roll(ok, (dy, dx), (0, 1)); s += np.roll(img, (dy, dx), (0, 1)) * (k[..., None] if img.ndim == 3 else k); c += k
        n = (c > 0) & ~ok; img[n] = (s[n] / (c[n][:, None] if img.ndim == 3 else c[n])); ok |= n
    return img


def make_images(c, name):
    r = c.res
    def full(v, bg):
        A = np.zeros((r, r) + v.shape[1:], np.float32); A[:] = bg; A[c.ok] = v; return dilate(A, c.ok)
    col = full(np.clip(c.col, 0, 1), .35)
    orm = full(np.stack([c.ao, np.clip(c.rough, .05, 1), np.clip(c.metal, 0, 1)], 1), 0.8)
    H = full(c.h, 0) * c.pxm
    gx = (np.roll(H, -1, 1) - np.roll(H, 1, 1)) / 2; gy = (np.roll(H, -1, 0) - np.roll(H, 1, 0)) / 2
    n = np.stack([-gx, -gy, np.ones_like(gx)], -1); n /= np.linalg.norm(n, axis=-1, keepdims=True)
    out = []
    for s, a in (('color', col), ('normal', n * .5 + .5), ('orm', orm)):
        im = bpy.data.images.new(f'{name}_{s}', r, r); im.colorspace_settings.name = 'sRGB' if s == 'color' else 'Non-Color'
        px = np.ones((r, r, 4), np.float32); px[..., :3] = np.clip(a, 0, 1); im.pixels.foreach_set(px.ravel()); im.update(); im.pack(); out.append(im)
    return out


def materials(name, imgs):
    g = bpy.data.node_groups.get('glTF Material Output') or bpy.data.node_groups.new('glTF Material Output', 'ShaderNodeTree')
    if not len(g.interface.items_tree): g.interface.new_socket('Occlusion', in_out='INPUT', socket_type='NodeSocketFloat'); g.nodes.new('NodeGroupInput')
    out = []
    for n in (name, 'TeamColor'):
        m = bpy.data.materials.new(n); m.use_nodes = True; t = m.node_tree; b = next(x for x in t.nodes if x.type == 'BSDF_PRINCIPLED'); im = []
        for i in imgs: x = t.nodes.new('ShaderNodeTexImage'); x.image = i; im.append(x)
        t.links.new(im[0].outputs[0], b.inputs['Base Color'])
        nm = t.nodes.new('ShaderNodeNormalMap'); t.links.new(im[1].outputs[0], nm.inputs['Color']); t.links.new(nm.outputs[0], b.inputs['Normal'])
        sp = t.nodes.new('ShaderNodeSeparateColor'); t.links.new(im[2].outputs[0], sp.inputs[0]); t.links.new(sp.outputs[1], b.inputs['Roughness']); t.links.new(sp.outputs[2], b.inputs['Metallic'])
        o = t.nodes.new('ShaderNodeGroup'); o.node_tree = g; t.links.new(sp.outputs[0], o.inputs[0]); m.use_backface_culling = True; out.append(m)
    for n, col, al, ro, em in (('Glass', (.03, .045, .05), .38, .04, None), ('Emissive', (0, 0, 0), .99, 1, (1, .42, .12))):
        m = bpy.data.materials.new(n); m.use_nodes = True; b = next(x for x in m.node_tree.nodes if x.type == 'BSDF_PRINCIPLED')
        b.inputs['Base Color'].default_value = (*col, 1); b.inputs['Alpha'].default_value = al; b.inputs['Roughness'].default_value = ro
        if em: b.inputs['Emission Color'].default_value = (*em, 1); b.inputs['Emission Strength'].default_value = 1
        m.use_backface_culling = True; out.append(m)
    return out


def patch_glb(path, fn):
    d = open(path, 'rb').read(); n = struct.unpack('<I', d[12:16])[0]; j = json.loads(d[20:20 + n]); fn(j)
    s = json.dumps(j, separators=(',', ':')).encode(); s += b' ' * (-len(s) % 4); rest = d[20 + n:]
    open(path, 'wb').write(struct.pack('<4sII', b'glTF', 2, 20 + len(s) + len(rest)) + struct.pack('<I4s', len(s), b'JSON') + s + rest)


def run(name, build, paint, res=1024, ao_dist=1.2, ao_samples=48, emissive=(1, .42, .12), emis_k=4, emis_blend=True, quality=90):
    fast = os.environ.get('AIR_FAST'); res = 512 if fast else res
    t0 = time.time(); bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.data.fonts  # temiz sahne
    _TM.clear()
    L = [B(i) for i in range(3)]
    for b in L: build(b)
    xfuv, pxm, prim = pack(L[0], res)
    for b in L[1:]:
        miss = {p.key for p in b.patches if p.key not in xfuv and not all(s in FREE for s in p.surf)}
        if miss: raise SystemExit(f'{name} L{b.lod}: L0 da olmayan yamalar {sorted(miss)}')
    c = raster(prim, xfuv, res); c.pxm = pxm; print(f'[{name}] {len(prim)} ada, {pxm:.0f} px/m, doluluk %{100 * c.ok.mean():.0f}, {time.time() - t0:.1f}s', flush=True)
    ao = np.ones((res, res), np.float32) if fast else bake_ao(L[0], prim, xfuv, res, ao_dist, ao_samples)
    ao = dilate(ao, c.ok & (ao > 0), 2); k = c.ok.astype(np.float32); s = sum(np.roll(ao * k, (i, j), (0, 1)) for i in (-1, 0, 1) for j in (-1, 0, 1)); w = sum(np.roll(k, (i, j), (0, 1)) for i in (-1, 0, 1) for j in (-1, 0, 1)); ao = np.where(c.ok, s / np.maximum(w, 1), 1)
    c.base(); paint(c, ao); imgs = make_images(c, name); mats = materials(name, imgs)
    objs = []; stats = []
    for b in L:
        tris = 0; made = {}
        for pn, info in b.parts.items():
            ps = [p for p in b.patches if p.part == pn]
            if not ps and pn != 'body': continue
            me = to_mesh(f'L{b.lod}_{pn}', ps, info['origin'], xfuv); weld(me)
            used = sorted({p.material_index for p in me.polygons}); remap = {u: i for i, u in enumerate(used)}
            for u in used: me.materials.append(mats[u])
            me.polygons.foreach_set('material_index', np.array([remap[p.material_index] for p in me.polygons], np.int32))
            o = link(bpy.data.objects.new(f'L{b.lod}_{pn}', me)); made[pn] = o; objs.append(o); me.calc_loop_triangles(); tris += len(me.loop_triangles)
            par = info['parent']; o.location = info['origin'] - (b.parts[par]['origin'] if par else 0)
            o.rotation_euler[0] = math.radians(info.get('pitch', 0))
            if par: o.parent = made[par]
        for en, p, par in b.empties:
            o = link(bpy.data.objects.new(f'L0_{en}', None)); o.location = p - (b.parts[par]['origin'] if par else 0); objs.append(o)
            if par: o.parent = made[par]
        stats.append(tris)
    bpy.context.view_layer.update(); select(objs); os.makedirs(OUT, exist_ok=True); path = os.path.join(OUT, name + '.glb'); tmp = path + '.tmp.glb'
    bpy.ops.export_scene.gltf(filepath=tmp, export_format='GLB', use_selection=True, export_image_format='JPEG', export_image_quality=quality, export_jpeg_quality=quality,
                              export_yup=True, export_apply=False, export_animations=False, export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_active_vertex_color_when_no_material=True,
                              export_materials='EXPORT', export_extras=False, export_cameras=False, export_lights=False, export_skins=False, export_morph=False)
    def fix(j):
        for m in j.get('materials', []):
            if m['name'] == 'Glass': m['alphaMode'] = 'BLEND'; m['doubleSided'] = False
            elif m['name'] == 'Emissive':
                m['alphaMode'] = 'BLEND' if emis_blend else 'OPAQUE'; m['emissiveFactor'] = list(emissive); m['doubleSided'] = emis_blend
                m.setdefault('extensions', {})['KHR_materials_emissive_strength'] = {'emissiveStrength': emis_k}; e = j.setdefault('extensionsUsed', [])
                m['pbrMetallicRoughness']['baseColorFactor'] = [0, 0, 0, 1]
                if 'KHR_materials_emissive_strength' not in e: e.append('KHR_materials_emissive_strength')
            else: m['doubleSided'] = False; m['alphaMode'] = 'OPAQUE'
    patch_glb(tmp, fix); os.replace(tmp, path)
    print(f'[{name}] ucgen {stats} {os.path.getsize(path) / 1e6:.2f} MB {time.time() - t0:.1f}s', flush=True)
    if os.environ.get('AIR_TEX'):
        for i in imgs: i.filepath_raw = os.path.join(os.environ['AIR_TEX'], i.name + '.png'); i.file_format = 'PNG'; i.save()
