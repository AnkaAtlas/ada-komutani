# Bina/dekor ortak atlası (2048). Çalıştır: blender -b --factory-startup -P base_atlas.py
# base_lib.py bölge konumlarını REG'den okur (dosya okumaya gerek yok, yerleşim belirlenimci).
import os
import sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

SIZE = 2048
PAD = 8
# ad: (hücre genişliği, hücre yüksekliği, metre genişliği, metre yüksekliği)
CELLS = {
    'asphalt': (512, 512, 15, 15), 'rock': (512, 512, 6, 6), 'slab': (512, 512, 8, 8),
    'bigdoor': (512, 256, 7, 6), 'contside': (512, 256, 6.1, 2.6), 'bagwall': (512, 256, 4, 1.2),
    'conc': (256, 256, 4, 4), 'conc2': (256, 256, 4, 4), 'facade': (256, 256, 4, 4), 'facade2': (256, 256, 4, 4),
    'corr': (256, 256, 4, 4), 'corrwin': (256, 256, 4, 4), 'brick': (256, 256, 2.6, 2.6), 'plaster': (256, 256, 4, 4), 'roofmetal': (256, 256, 4, 4),
    'roofbit': (256, 256, 5, 5), 'paint': (256, 256, 2.5, 2.5), 'steel': (256, 256, 2.5, 2.5), 'rust': (256, 256, 2.5, 2.5),
    'wood': (256, 256, 2, 2), 'crate': (256, 256, 2, 2), 'burlap': (256, 256, 1, 1), 'contdoor': (256, 256, 2.5, 2.6),
    'gravel': (256, 256, 3, 3), 'winA': (256, 256, 3, 3), 'winB': (256, 256, 3, 3), 'panelwhite': (256, 256, 3, 3),
    'n36': (256, 256, 9, 9), 'n18': (256, 256, 9, 9), 'grate': (256, 256, 2, 2), 'camo': (256, 256, 4, 4),
    'door': (128, 256, 1.1, 2.2), 'door2': (128, 256, 1.1, 2.2), 'hazard': (256, 128, 2, 1), 'glass': (128, 128, 2, 2), 'glasslit': (128, 128, 2, 2),
    'louver': (128, 128, 1.2, 1.2), 'fan': (128, 128, 1.2, 1.2), 'elec': (128, 128, 1, 1), 'wline': (128, 128, 3, 3), 'yline': (128, 128, 3, 3),
    'num1': (128, 128, 2, 2), 'num2': (128, 128, 2, 2), 'pipe': (128, 128, 1, 1), 'insul': (128, 128, .5, .5),
    's_hq': (256, 64, 4, 1), 's_kisla': (256, 64, 4, 1), 's_askeri': (256, 64, 4, 1), 's_tehlike': (256, 64, 2, .5), 's_liman': (256, 64, 4, 1),
    's_fabrika': (256, 64, 4, 1), 's_yanici': (256, 64, 2, .5), 's_uydu': (256, 64, 4, 1),
    'lamp_w': (64, 64, 1, 1), 'lamp_r': (64, 64, 1, 1), 'lamp_g': (64, 64, 1, 1), 'lamp_a': (64, 64, 1, 1), 'lamp_b': (64, 64, 1, 1), 'black': (64, 64, 1, 1),
    'white': (64, 64, 1, 1), 'rubber': (64, 64, 1, 1),
}


def _pack():
    free = {512: [(x, y) for y in range(0, SIZE, 512) for x in range(0, SIZE, 512)], 256: [], 128: [], 64: []}

    def take(s):
        if not free[s]:
            x, y = take(s * 2)
            h = s
            free[s] = [(x, y), (x + h, y), (x, y + h), (x + h, y + h)]
        return free[s].pop(0)
    pos = {}
    half = {}
    for n in sorted(CELLS, key=lambda k: (-max(CELLS[k][:2]), -min(CELLS[k][:2]), k)):
        w, h = CELLS[n][:2]
        s = max(w, h)
        if w == h:
            pos[n] = take(s)
            continue
        key = (w, h)
        if not half.get(key):
            x, y = take(s)
            k = s // min(w, h)
            half[key] = [(x + i * w, y) if w < h else (x, y + i * h) for i in range(k)]
        pos[n] = half[key].pop(0)
    return pos


_P = _pack()
# ad -> (x0, y0, x1, y1 piksel, üstten; metre w, h)
REG = {n: (_P[n][0] + PAD, _P[n][1] + PAD, _P[n][0] + c[0] - PAD, _P[n][1] + c[1] - PAD, c[2], c[3]) for n, c in CELLS.items()}

# ---------------------------------------------------------------- çizim
FONT = {
    'A': [[(0, 0), (0, 4.4), (1.3, 6), (2.7, 6), (4, 4.4), (4, 0)], [(0, 2.6), (4, 2.6)]],
    'B': [[(0, 0), (0, 6), (3, 6), (3.8, 5), (3.8, 4), (3, 3.2), (0, 3.2)], [(3, 3.2), (4, 2.3), (4, .9), (3.1, 0), (0, 0)]],
    'C': [[(4, 5), (3, 6), (1, 6), (0, 5), (0, 1), (1, 0), (3, 0), (4, 1)]],
    'D': [[(0, 0), (0, 6), (2.8, 6), (4, 4.8), (4, 1.2), (2.8, 0), (0, 0)]],
    'E': [[(4, 6), (0, 6), (0, 0), (4, 0)], [(0, 3.1), (3.2, 3.1)]],
    'F': [[(4, 6), (0, 6), (0, 0)], [(0, 3.1), (3.2, 3.1)]],
    'G': [[(4, 5), (3, 6), (1, 6), (0, 5), (0, 1), (1, 0), (3, 0), (4, 1), (4, 2.8), (2.4, 2.8)]],
    'H': [[(0, 0), (0, 6)], [(4, 0), (4, 6)], [(0, 3.1), (4, 3.1)]],
    'I': [[(2, 0), (2, 6)]], 'K': [[(0, 0), (0, 6)], [(4, 6), (0, 2.6)], [(1.5, 3.8), (4, 0)]],
    'L': [[(0, 6), (0, 0), (4, 0)]], 'M': [[(0, 0), (0, 6), (2, 3), (4, 6), (4, 0)]], 'N': [[(0, 0), (0, 6), (4, 0), (4, 6)]],
    'O': [[(1, 0), (0, 1), (0, 5), (1, 6), (3, 6), (4, 5), (4, 1), (3, 0), (1, 0)]],
    'P': [[(0, 0), (0, 6), (3, 6), (4, 5), (4, 3.6), (3, 2.7), (0, 2.7)]],
    'R': [[(0, 0), (0, 6), (3, 6), (4, 5), (4, 3.8), (3, 2.9), (0, 2.9)], [(2, 2.9), (4, 0)]],
    'S': [[(4, 5), (3, 6), (1, 6), (0, 5), (0, 4), (1, 3.2), (3, 2.8), (4, 2), (4, 1), (3, 0), (1, 0), (0, 1)]],
    'T': [[(0, 6), (4, 6)], [(2, 6), (2, 0)]], 'U': [[(0, 6), (0, 1), (1, 0), (3, 0), (4, 1), (4, 6)]],
    'V': [[(0, 6), (2, 0), (4, 6)]], 'Y': [[(0, 6), (2, 3), (4, 6)], [(2, 3), (2, 0)]], 'Z': [[(0, 6), (4, 6), (0, 0), (4, 0)]],
    '0': [[(1, 0), (0, 1), (0, 5), (1, 6), (3, 6), (4, 5), (4, 1), (3, 0), (1, 0)]],
    '1': [[(.8, 4.8), (2.2, 6), (2.2, 0)]], '2': [[(0, 5), (1, 6), (3, 6), (4, 5), (4, 3.8), (0, 0), (4, 0)]],
    '3': [[(0, 5), (1, 6), (3, 6), (4, 5), (4, 4), (3, 3.1), (1.5, 3.1)], [(3, 3.1), (4, 2.2), (4, 1), (3, 0), (1, 0), (0, 1)]],
    '6': [[(4, 5), (3, 6), (1, 6), (0, 5), (0, 1), (1, 0), (3, 0), (4, 1), (4, 2.4), (3, 3.4), (0, 3.4)]],
    '8': [[(1, 3.2), (0, 4), (0, 5), (1, 6), (3, 6), (4, 5), (4, 4), (3, 3.2), (1, 3.2), (0, 2.2), (0, 1), (1, 0), (3, 0), (4, 1), (4, 2.2), (3, 3.2)]],
    ' ': [],
}
FONT['Â'] = FONT['A'] + [[(1, 6.9), (2, 7.7), (3, 6.9)]]
FONT['İ'] = FONT['I'] + [[(2, 7.3), (2, 7.5)]]
FONT['Ş'] = FONT['S'] + [[(2, 0), (2, -1.3)]]
FONT['Ü'] = FONT['U'] + [[(1.1, 7.2), (1.1, 7.4)], [(2.9, 7.2), (2.9, 7.4)]]
FONT['Ö'] = FONT['O'] + [[(1.1, 7.2), (1.1, 7.4)], [(2.9, 7.2), (2.9, 7.4)]]


def text_mask(w, h, s, x, y, ch, thick=.62, wide=1.0):
    """Çizgi yazı maskesi; (x,y) sol alt köşe piksel (alttan), ch harf yüksekliği piksel."""
    from base_noise import sstep
    k = ch / 6
    X, Y = np.meshgrid(np.arange(w) + .5, h - np.arange(h) - .5)
    d = np.full((h, w), 1e9)
    for i, c in enumerate(s):
        ox = x + i * 5.6 * k * wide
        for line in FONT[c]:
            for (ax, ay), (bx, by) in zip(line[:-1], line[1:]):
                a = np.array([ox + ax * k * wide, y + ay * k])
                b = np.array([ox + bx * k * wide, y + by * k])
                v = b - a
                t = np.clip(((X - a[0]) * v[0] + (Y - a[1]) * v[1]) / max(v @ v, 1e-9), 0, 1)
                d = np.minimum(d, np.hypot(X - a[0] - t * v[0], Y - a[1] - t * v[1]))
    return sstep(thick * k + .8, thick * k - .8, d)


def text_w(s, ch, wide=1.0):
    return (len(s) * 5.6 - 1.6) * ch / 6 * wide


def build():
    from base_noise import band, worley, sstep, mix, normal_from, blur, save, rng
    C = lambda r, g, b: np.array([r, g, b], float) / 255
    out = {}

    class T:  # bölge tuvali; satır 0 üst
        def __init__(s, name, color, rough=.8, metal=0., seed=1):
            x0, y0, x1, y1, s.mw, s.mh = REG[name]
            s.w, s.h = x1 - x0, y1 - y0
            s.n, s.seed = name, seed
            sh = (s.h, s.w)
            s.c = np.ones(sh + (3,)) * color
            s.z = np.zeros(sh)
            s.r = np.full(sh, rough)
            s.m = np.full(sh, metal)
            s.e = np.zeros(sh + (3,))
            s.o = np.ones(sh)
            s.X, s.Y = np.meshgrid((np.arange(s.w) + .5) / s.w, (np.arange(s.h) + .5) / s.h)
            s.edge = False
            out[name] = s

        def nz(s, f0, f1, beta=1., k=0, aniso=None):
            return band((s.h, s.w), f0, f1, beta, s.seed * 97 + k, aniso)

        def grain(s, a=.03, f0=40, k=50):
            g = s.nz(f0, 256, .4, k)
            s.c = s.c * (1 + a * g)[..., None]
            return g

        def paint(s, mask, col, rough=None, metal=None, z=None):
            s.c = mix(s.c, np.asarray(col), mask)
            if rough is not None:
                s.r = s.r * (1 - mask) + rough * mask
            if metal is not None:
                s.m = s.m * (1 - mask) + metal * mask
            if z is not None:
                s.z = s.z + z * mask

        def rect(s, x0, y0, x1, y1, soft=.7):
            """Metre cinsinden, sol alt köşe orijinli dikdörtgen maskesi."""
            X, Y = s.X * s.mw, (1 - s.Y) * s.mh
            p = s.mw / s.w * soft
            f = lambda a, lo, hi: np.clip((a - lo) / p + .5, 0, 1) * np.clip((hi - a) / p + .5, 0, 1)
            return f(X, x0, x1) * f(Y, y0, y1)

        def disc(s, x, y, r0, r1=0):
            X, Y = s.X * s.mw, (1 - s.Y) * s.mh
            d = np.hypot(X - x, Y - y)
            p = s.mw / s.w * .7
            return np.clip((r0 - d) / p + .5, 0, 1) * (np.clip((d - r1) / p + .5, 0, 1) if r1 else 1)

        def streaks(s, col, a=.5, k=70, f=30, top=0., ln=.6):
            """Yukarıdan sızan dikey lekeler."""
            one = band((1, s.w), 2, f, .6, s.seed * 13 + k)[0]
            ln2 = band((1, s.w), 2, f, .6, s.seed * 17 + k)[0]
            m = sstep(.3, 2.0, one)[None, :] * np.clip(1 - (s.Y - top) / (ln * (.55 + .25 * ln2[None, :]).clip(.1, 2)), 0, 1) * (s.Y > top)
            s.paint(np.clip(m * a * (1 + .2 * s.nz(4, 60, 1, k + 1)), 0, 1), col)

        def chips(s, base, lvl=1.5, rcol=C(112, 66, 40), k=80, edge=None):
            n = s.nz(6, 120, 1.1, k) + (0 if edge is None else edge * 1.4)
            s.paint(sstep(lvl - .35, lvl, n) * .75, mix(np.asarray(base), rcol, .45), rough=.85)
            s.paint(sstep(lvl + .05, lvl + .3, n), rcol, rough=.92, metal=.1, z=-.8)

    def concrete(name, base, seed, panel=True, stain=.5):
        t = T(name, base, .86, 0, seed)
        lo, mid = t.nz(1, 6, 1, 1), t.nz(6, 60, 1.2, 2)
        t.c = t.c * (1 + .045 * lo + .035 * mid)[..., None]
        t.grain(.03)
        t.z += mid * .35 + t.nz(60, 256, .4, 3) * .22
        p = sstep(.99, 1.0, rng(seed).random((t.h, t.w)))
        t.paint(p * .5, C(90, 86, 80), z=-1)
        if panel:  # kalıp derzleri ve bağ delikleri
            for y in (0, 2):
                j = t.rect(-1, y - .025, 9, y + .025) + (t.rect(-1, 3.975, 9, 9) if y == 0 else 0)
                t.paint(j * .55, C(92, 88, 82), z=-2.2)
            for x in (0, 2):
                j = t.rect(x - .025, -1, x + .025, 9) + (t.rect(3.975, -1, 9, 9) if x == 0 else 0)
                t.paint(np.clip(j, 0, 1) * .5, C(92, 88, 82), z=-2.2)
            for x in (.45, 1.55, 2.45, 3.55):
                for y in (.5, 1.5, 2.5, 3.5):
                    t.paint(t.disc(x, y, .045) * .8, C(76, 72, 66), z=-1.8)
        t.streaks(C(96, 88, 76), stain, 71, 26, 0, .8)
        t.paint(sstep(.80, 1.0, t.Y + .05 * mid) * stain * .55, C(122, 108, 86))  # dip kiri
        return t

    # ---- betonlar
    concrete('conc', C(176, 171, 160), 1, True, .35)
    t = concrete('conc2', C(150, 146, 136), 2, False, .75)
    w = [t.nz(2, 30, 1.4, 5) * .22, t.nz(2, 30, 1.4, 6) * .22]
    e1, e2, _ = worley((t.h, t.w), 3, 7, warp=w)
    t.paint(sstep(.03, .008, e2 - e1) * sstep(-.3, .8, t.nz(1, 5, 1, 8)) * .8, C(70, 66, 60), z=-2)
    t = concrete('slab', C(166, 162, 152), 3, False, 0)
    for k in range(3):
        a = 4 * k
        for m in (t.rect(a - .035, -1, a + .035, 9), t.rect(-1, a - .035, 9, a + .035)):
            t.paint(m * .75, C(78, 74, 68), z=-3)
    t.paint(sstep(1.2, 2.6, t.nz(6, 30, 1.0, 9)) * .16, C(110, 102, 92))
    for i, (x, y) in enumerate(((1.3, 2.6), (5.7, 6.6), (6.4, 1.6))):  # yağ lekeleri
        d = np.hypot(t.X * 8 - x, (1 - t.Y) * 8 - y) + .16 * t.nz(3, 30, 1.2, 20 + i)
        t.paint(sstep(.55, .1, d) * .16, C(84, 78, 72), rough=.75)

    def window(t, x, y, w, h, nx, ny, lit, frame=C(70, 74, 76), dep=3.5, fr=.05):
        """Çizilmiş pencere (metre)."""
        t.paint(t.rect(x - .09, y - .16, x + w + .09, y - .03), C(196, 192, 182), z=2.2)  # denizlik
        o = t.rect(x, y, x + w, y + h)
        t.z = t.z * (1 - o) - dep * o
        Y = ((1 - t.Y) * t.mh - y) / h
        X = (t.X * t.mw - x) / w
        g = mix(C(24, 33, 40), C(74, 92, 104), np.clip(Y * .8 + .18 * np.sin(X * 5 + Y * 4) + .05 * t.nz(2, 9, 1, 30), 0, 1))
        t.c = mix(t.c, g, o)
        t.r = t.r * (1 - o) + .12 * o
        t.m = t.m * (1 - o) + .35 * o
        sh = o * np.clip((Y - .80) * 5, 0, 1)
        t.c = t.c * (1 - .65 * sh)[..., None]
        f = np.zeros_like(o)
        for i in range(nx + 1):
            a = x + w * i / nx
            f = np.maximum(f, t.rect(a - fr / 2, y, a + fr / 2, y + h))
        for i in range(ny + 1):
            a = y + h * i / ny
            f = np.maximum(f, t.rect(x, a - fr / 2, x + w, a + fr / 2))
        if lit:
            glow = mix(C(255, 190, 110), C(255, 226, 170), np.clip(Y, 0, 1)) * (.45 + .55 * np.clip(Y, 0, 1))[..., None]
            blinds = .75 + .25 * np.sign(np.sin(Y * h * 60)) * (Y > .45)
            t.e = np.maximum(t.e, glow * (o * (1 - f) * blinds)[..., None] * .9)
        t.paint(f * o, frame, .5, .5, 2.5)

    # facade: L0 geometrik pencereyle aynı yer/ölçü (x .9..3.1, y 1.3..3.0)
    for nm, sd, lit in (('facade', 4, False), ('facade2', 5, True)):
        t = concrete(nm, C(176, 171, 160), 1, True, .35)
        window(t, .9, 1.3, 2.2, 1.7, 3, 1, lit)
        t.paint(t.rect(.95, .55, 1.0, 1.15) * .3 + t.rect(3.0, .3, 3.06, 1.15) * .35, C(104, 92, 74))

    # ---- metaller
    t = T('corr', C(204, 206, 202), .55, .25, 10)  # oluklu sac (renksiz: köşe rengiyle boyanır)
    ph = t.X * 16 * 2 * np.pi
    prof = np.clip(np.sin(ph) * 1.8, -1, 1)
    t.z += prof * 2.6
    t.c = t.c * (1 + .06 * prof)[..., None]
    t.o -= .22 * (prof < -.5)
    t.grain(.02)
    t.c = t.c * (1 + .03 * t.nz(1, 5, 1, 1))[..., None]
    j = t.rect(-1, 1.98, 9, 2.03)
    t.paint(j * .6, C(110, 110, 108), z=-1.5)
    for i in range(16):
        for y in (.12, 1.88, 2.14, 3.86):
            t.paint(t.disc((i + .25) / 4, y, .028), C(150, 150, 146), .4, .6, 1.5)
    t.streaks(C(140, 104, 74), .42, 5, 40, .0, .35)
    t.streaks(C(140, 104, 74), .38, 6, 40, .5, .35)
    t.paint(sstep(.86, 1.02, t.Y + .05 * t.nz(3, 60, 1, 8)) * .7, C(128, 98, 72), .85, .05)
    src = t
    t = T('corrwin', C(204, 206, 202), .55, .25, 10)
    for a in 'czrmo':
        setattr(t, a, getattr(src, a).copy())
    window(t, .35, 1.2, 3.3, 1.5, 5, 2, True, C(88, 92, 92), 3, .06)

    t = T('roofmetal', C(196, 198, 196), .5, .35, 12)  # kenetli çatı
    for i in range(9):
        x = i * .5
        t.paint(t.rect(x - .03, -1, x + .03, 9), C(222, 224, 222), z=4)
        t.paint(t.rect(x + .03, -1, x + .06, 9) * .5, C(120, 120, 118))
    t.grain(.025)
    t.c = t.c * (1 + .018 * t.nz(5, 30, .8, 1))[..., None]
    t.streaks(C(134, 108, 84), .25, 5, 30, 0, 1.0)
    t.paint(t.rect(-1, 1.97, 9, 2.02) * .5, C(120, 120, 118), z=-1.5)

    t = T('roofbit', C(140, 136, 126), .93, 0, 13)  # çakıllı çatı
    f1, _, cid = worley((t.h, t.w), 60, 14)
    r = rng(15).random(3600)[cid]
    t.c = t.c * (.80 + .45 * r * sstep(.6, .2, f1))[..., None]
    t.c = t.c * (1 + .03 * t.nz(4, 20, .8, 1))[..., None]
    t.z += sstep(.6, .1, f1) * r * 1.6
    for a in (0, 1.65, 3.33):
        t.paint(t.rect(a - .05, -1, a + .05, 9) * .55, C(64, 62, 58), z=1.2)
    t.paint(sstep(1.2, 2.4, t.nz(4, 20, 1.0, 5)) * .25, C(96, 92, 88), .8)

    def plate(name, base, rough, metal, seed, lvl, rcol=C(112, 66, 40)):
        t = T(name, base, rough, metal, seed)
        t.c = t.c * (1 + .02 * t.nz(3, 16, 1, 1))[..., None]
        t.grain(.018)
        e = np.zeros((t.h, t.w))
        for a in (0, 1.25, 2.5):
            for m in (t.rect(a - .014, -1, a + .014, 9), t.rect(-1, a - .014, 9, a + .014)):
                t.paint(m * .7, np.asarray(base) * .45, z=-2.2)
            for ax in (0, 1):
                q = (t.X if ax else 1 - t.Y) * 2.5
                e = np.maximum(e, np.exp(-np.abs(q - a) / .06))
        for i in range(10):
            for a in (.08, 1.17, 1.33, 2.42):
                for x, y in ((i * .25 + .125, a), (a, i * .25 + .125)):
                    t.paint(t.disc(x, y, .018) * .7, np.asarray(base) * 1.05, z=1.6)
        t.chips(base, lvl, rcol, 80, e)
        t.streaks(rcol * .9, .30, 6, 40, 0, .5)
        t.z += t.nz(3, 30, 1.4, 9) * .3
        return t
    plate('paint', C(206, 206, 200), .52, .15, 20, 2.3)
    plate('steel', C(150, 153, 154), .42, .75, 21, 2.9, C(118, 84, 60))
    t = T('rust', C(126, 78, 48), .92, .15, 22)
    n1, n2 = t.nz(2, 40, 1.1, 1), t.nz(20, 200, .7, 2)
    t.c = mix(C(84, 58, 44), C(146, 102, 72), sstep(-1.8, 1.8, n1 + .5 * n2))
    t.paint(sstep(1.0, 1.8, t.nz(3, 50, 1.2, 3)) * .6, C(110, 108, 104), .6, .5)
    t.z += n1 * .5 + n2 * .5
    t = plate('panelwhite', C(226, 227, 222), .45, .05, 23, 2.9)
    t.streaks(C(130, 122, 108), .35, 9, 30, 0, .7)

    # ---- konteyner
    t = T('contside', C(208, 208, 202), .55, .2, 25)
    ph = (t.X * t.mw - .2) / .285
    prof = np.clip(np.abs((ph % 1) - .5) * 8 - 1.2, -1, 1)
    inn = t.rect(.16, .18, 5.94, 2.44)
    t.z += prof * 2.4 * inn + (1 - inn) * 3
    t.c = t.c * (1 + .05 * prof * inn)[..., None]
    t.o -= .2 * (prof < -.5) * inn
    m = text_mask(t.w, t.h, 'ADA LİMAN', 78, 128, 40, .8)
    t.paint(m * .9, C(70, 72, 74))
    m = text_mask(t.w, t.h, '03 6128 1', 300, 34, 15, .7)
    t.paint(m * .85, C(84, 84, 84))
    e = np.maximum(np.exp(-(1 - t.Y) * 14), np.exp(-t.Y * 22))
    t.chips(C(208, 208, 202), 2.1, k=4, edge=e)
    t.streaks(C(120, 76, 50), .45, 5, 44, .08, .6)
    t.grain(.02)
    t = T('contdoor', C(208, 208, 202), .55, .2, 26)
    t.paint(t.rect(1.235, .1, 1.265, 2.5), C(70, 70, 68), z=-3)
    for x in (.12, 1.36):
        for y in (.18, .76, 1.34, 1.92):
            t.z += t.rect(x, y, x + 1.02, y + .46) * -2.5
            t.o -= .1 * t.rect(x, y + .40, x + 1.02, y + .46)
    for x in (.38, .92, 1.58, 2.12):
        t.paint(t.rect(x - .025, .08, x + .025, 2.52), C(186, 188, 186), .35, .7, 3)
        t.paint(t.rect(x - .06, .95, x + .22, 1.01), C(168, 170, 168), .35, .7, 3)
        for y in (.3, 1.25, 2.3):
            t.paint(t.rect(x - .07, y - .05, x + .07, y + .05), C(150, 150, 148), .5, .5, 2)
    m = text_mask(t.w, t.h, '6128', 146, 196, 16, .75)
    t.paint(m, C(70, 72, 74))
    t.chips(C(208, 208, 202), 2.1, k=4, edge=np.exp(-(1 - t.Y) * 10))
    t.streaks(C(120, 76, 50), .4, 5, 44, .05, .6)

    # ---- kapılar
    t = T('bigdoor', C(188, 190, 186), .55, .3, 30)
    for i in range(7):
        x = i + 0.
        t.paint(t.rect(x - .02, -1, x + .02, 9), C(70, 70, 68), z=-3)
        t.z += t.rect(x + .12, .35, x + .88, 1.9) * -2.6 + t.rect(x + .12, 2.1, x + .88, 3.7) * -2.6
        t.o -= .12 * (t.rect(x + .12, 1.84, x + .88, 1.9) + t.rect(x + .12, 3.64, x + .88, 3.7))
        window(t, x + .18, 4.2, .64, 1.0, 1, 2, True, C(96, 98, 98), 2, .05)
    hz = np.sign(np.sin((t.X * 7 + (1 - t.Y) * 6) * np.pi / .30))
    b = t.rect(-1, 0, 9, .28)
    t.paint(b, mix(C(34, 33, 32), C(216, 168, 34), (hz > 0) * 1.0), .6, .05)
    t.chips(C(188, 190, 186), 2.2, k=4, edge=np.exp(-(1 - t.Y) * 12))
    t.streaks(C(120, 92, 70), .35, 5, 50, .3, .5)
    t.grain(.02)
    for nm, col, sd in (('door', C(96, 108, 100), 31), ('door2', C(176, 60, 44), 32)):
        t = T(nm, col, .5, .2, sd)
        t.paint(1 - t.rect(.05, 0, 1.05, 2.15), C(66, 68, 66), z=2.5)
        t.z += t.rect(.2, .25, .9, .95) * -2.2
        if nm == 'door':
            window(t, .3, 1.35, .5, .5, 1, 1, True, C(60, 62, 62), 2, .05)
        else:
            t.z += t.rect(.2, 1.15, .9, 1.95) * -2.2
        t.paint(t.rect(.86, 1.0, .98, 1.06), C(200, 200, 196), .3, .8, 3)
        t.paint(t.rect(.12, .03, .98, .2), C(140, 142, 140), .4, .6, 1)
        t.chips(col, 2.2, k=4, edge=np.exp(-(1 - t.Y) * 14))
        t.grain(.02)

    # ---- tuğla, sıva, ahşap
    t = T('brick', C(150, 142, 130), .92, 0, 35)
    bx, by = t.X * t.mw / .26, (1 - t.Y) * t.mh / .10
    row = np.floor(by).astype(int)
    fx = bx + .5 * (row % 2)
    col = np.floor(fx).astype(int) % 10
    r = rng(36).random((26, 10))[row % 26, col]
    r2 = rng(37).random((26, 10))[row % 26, col]
    d = np.minimum(np.minimum(fx % 1, 1 - fx % 1) * .26, np.minimum(by % 1, 1 - by % 1) * .10) + .003 * t.nz(20, 160, .8, 3)
    m = sstep(.004, .012, d)
    t.paint(m, mix(mix(C(128, 82, 64), C(162, 112, 88), r), C(104, 66, 54), (r2 > .85) * .8), .88, z=3)
    t.grain(.05)
    t.c = t.c * (1 + .06 * t.nz(1, 7, 1, 5))[..., None]
    t.paint(sstep(1.0, 2.2, t.nz(2, 20, 1.2, 6)) * .35, C(190, 182, 168))
    t = T('plaster', C(206, 194, 170), .92, 0, 38)
    t.c = t.c * (1 + .05 * t.nz(1, 8, 1, 1) + .02 * t.nz(8, 100, 1, 2))[..., None]
    t.streaks(C(130, 118, 98), .5, 5, 26, 0, .8)
    hole = sstep(1.35, 1.5, t.nz(2, 40, 1.35, 3))
    br = out['brick'].c
    t.c = mix(t.c, br * .92, hole)
    t.z += (1 - hole) * 3 + hole * out['brick'].z * .6
    w = [t.nz(2, 40, 1.5, 7) * .16, t.nz(2, 40, 1.5, 8) * .16]
    e1, e2, _ = worley((t.h, t.w), 3, 39, warp=w)
    t.paint(sstep(.028, .006, e2 - e1) * .7, C(92, 80, 64), z=-2)
    for i in range(9):  # mermi izleri
        x, y = rng(40 + i).random(2) * 3.6 + .2
        t.paint(t.disc(x, y, .06), C(120, 108, 92), z=-3)
        t.paint(t.disc(x, y, .10, .06) * .5, C(228, 220, 202))
    t.paint(sstep(.78, 1.0, t.Y + .06 * t.nz(3, 40, 1, 9)) * .55, C(120, 104, 80))

    def planks(t, n, base, dark, horiz=True, k=0):
        q = ((1 - t.Y) if horiz else t.X) * n
        i = np.floor(q).astype(int) % n
        r = rng(t.seed + 5).random(n)[i]
        g = t.nz(1, 220, .9, 11, (.05, 1) if not horiz else None) if False else band((t.h, t.w), 2, 250, .9, t.seed + 9, (6, .6) if horiz else (.6, 6))
        t.c = mix(base, dark, np.clip(.35 * r + .16 * g + .2, 0, 1))
        d = np.minimum(q % 1, 1 - q % 1) / n
        gap = sstep(.012, .004, d)
        t.paint(gap * .85, dark * .35, z=-3)
        t.z += g * .5
        return i
    t = T('wood', C(150, 118, 80), .85, 0, 45)
    planks(t, 8, C(168, 138, 98), C(96, 72, 48))
    for i in range(8):
        for x in (.06, 1.0, 1.94):
            t.paint(t.disc(x, i * .25 + .125, .014), C(70, 58, 50), .6, .4, -1)
    t.paint(sstep(.9, 2.2, t.nz(2, 20, 1.2, 6)) * .35, C(120, 114, 104))
    t = T('crate', C(150, 118, 80), .85, 0, 46)
    planks(t, 7, C(158, 142, 98), C(98, 86, 56))
    fr = 1 - t.rect(.17, .17, 1.83, 1.83)
    X, Y = t.X * 2, (1 - t.Y) * 2
    diag = sstep(.10, .09, np.abs(X - Y) / 1.414) * t.rect(.17, .17, 1.83, 1.83)
    g = band((t.h, t.w), 2, 200, .9, 47)
    for m in (diag, fr):
        sh = np.clip(blur(m, 4) * 1.4, 0, 1) * (1 - m)
        t.c = t.c * (1 - .45 * sh)[..., None]
        t.c = mix(t.c, C(142, 126, 84) * (1 + .06 * g)[..., None], m)
        t.z = t.z * (1 - m) + (4 + g * .4) * m
    for a in (.085, 1.915):
        for b in np.linspace(.085, 1.915, 8):
            for x, y in ((a, b), (b, a)):
                t.paint(t.disc(x, y, .016), C(60, 52, 46), .5, .5, -1)
    t.paint(text_mask(t.w, t.h, '26', 150, 58, 34, .8) * .75 * (1 - diag), C(48, 46, 36))
    t.paint(sstep(.8, 1.05, t.Y + .06 * t.nz(3, 40, 1, 9)) * .5, C(92, 80, 60))

    # ---- kum torbası
    t = T('burlap', C(178, 156, 116), .95, 0, 48)
    wv = np.sin(t.X * 2 * np.pi * 60) * np.sin(t.Y * 2 * np.pi * 60)
    t.c = t.c * (1 + .10 * wv + .035 * t.nz(3, 24, 1, 1))[..., None]
    t.z += wv * 1.0 + t.nz(2, 16, 1.4, 2) * 1.5
    t.paint(sstep(.8, 2, t.nz(3, 20, 1.2, 3)) * .18, C(122, 102, 72))
    t = T('bagwall', C(178, 156, 116), .95, 0, 49)
    ry = (1 - t.Y) * 5
    row = np.floor(ry).astype(int)
    qx = t.X * 6 + .5 * (row % 2) + .06 * np.sin(row * 2.1)
    ci = np.floor(qx).astype(int)
    u, v = (qx % 1) * 2 - 1, (ry % 1) * 2 - 1
    d = np.clip(1 - (np.abs(u) ** 5 + np.abs(v) ** 2.6), 0, 1) ** .45
    r = rng(50).random((8, 9))[row % 8, ci % 9]
    t.c = mix(C(160, 138, 100), C(196, 174, 134), r) * (.35 + .70 * d)[..., None]
    t.o = .35 + .65 * d
    t.z += d * 9 + np.sin(t.X * 2 * np.pi * 150) * np.sin(t.Y * 2 * np.pi * 50) * .3
    t.grain(.05, 60)

    # ---- zeminler
    def asph(name, seed):
        t = T(name, C(66, 66, 66), .9, 0, seed)
        k = t.w / t.mw / 33.
        t.c = t.c * (1 + .16 * t.nz(60, 250, .1, 1) + .03 * t.nz(20, 60, .5, 2))[..., None]
        t.z += t.nz(50, 250, .1, 1) * .7
        return t
    t = asph('asphalt', 52)
    t.paint(sstep(.9, 2.6, t.nz(4, 24, 1.0, 3)) * .22, C(38, 38, 38))
    w = [t.nz(3, 60, 1.4, 5) * .2, t.nz(3, 60, 1.4, 6) * .2]
    e1, e2, _ = worley((t.h, t.w), 5, 53, warp=w)
    ed = np.minimum(np.minimum(t.X, 1 - t.X), np.minimum(t.Y, 1 - t.Y))
    t.paint(sstep(.018, .006, e2 - e1) * sstep(.7, 1.3, t.nz(2, 7, 1, 7)) * sstep(.02, .10, ed) * .7, C(36, 36, 37), z=-2)

    def line(name, col, seed, mask=None):
        t = asph(name, seed)
        wear = sstep(2.1, 1.2, t.nz(4, 120, .8, 8))
        m = (1.0 if mask is None else mask(t)) * wear * .92
        t.paint(np.ones((t.h, t.w)) * m, np.ones(3) * col * (1 + .05 * t.nz(30, 200, .4, 9))[..., None], .75, z=.6)
        return t
    line('wline', C(212, 210, 200), 54)
    line('yline', C(206, 158, 44), 55)
    for nm, s in (('n36', '36'), ('n18', '18')):
        line(nm, C(212, 210, 200), 56, lambda t, s=s: text_mask(t.w, t.h, s, (t.w - text_w(s, 180, .78)) / 2, 30, 180, .62, .78))
    t = T('gravel', C(158, 142, 116), .95, 0, 57)
    f1, f2, cid = worley((t.h, t.w), 17, 58, warp=[t.nz(3, 30, 1.2, 1) * .15, t.nz(3, 30, 1.2, 2) * .15])
    r = rng(59).random(289)[cid]
    t.c = mix(mix(C(120, 104, 84), C(196, 182, 156), r), mix(C(128, 108, 88), C(158, 138, 114), r), ((r * 7 % 1) > .85) * 1.0)
    t.c = t.c * (.45 + .75 * sstep(.02, .3, f2 - f1))[..., None]
    t.z += sstep(0, .5, f2 - f1) * 7 + t.nz(20, 200, .6, 3) * .6
    t.grain(.05)
    # kaya: zemin kayasıyla aynı dil
    t = T('rock', C(140, 130, 112), .9, 0, 60)
    fb, fine = t.nz(3, 250, 1.3, 1), t.nz(80, 250, .5, 2)
    f1, f2, cid = worley((t.h, t.w), 6, 61, warp=[t.nz(2, 40, 1.7, 3) * .06, t.nz(2, 40, 1.7, 4) * .06])
    fa = rng(62).random(36)[cid]
    st = np.sin(2 * np.pi * (t.X + 9 * t.Y) + 1.8 * t.nz(1, 7, 1.3, 5))
    t.c = mix(C(114, 104, 90), C(174, 162, 140), sstep(-1.9, 1.9, fb + (fa - .5) + .35 * st))
    t.paint(sstep(.5, 2, t.nz(3, 30, 1.2, 6)) * .45, C(150, 122, 84))
    t.c = t.c * (1 + .05 * fine)[..., None]
    cr = sstep(.05, .0, f2 - f1) * sstep(-.8, .6, t.nz(2, 14, 1.2, 7))
    t.paint(cr * .75, C(60, 53, 45))
    t.z += fa * 5 + fb * 1.6 + st * .5 + fine * .25 - cr * 4

    # ---- cam ve pencereler
    for nm, lit in (('winA', False), ('winB', True)):  # çok gözlü sanayi penceresi, dolu bölge
        t = T(nm, C(90, 94, 94), .5, .5, 65)
        window(t, 0, 0, 3, 3, 4, 4, lit, C(92, 96, 94), 3, .07)
        r = rng(66).random((4, 4))[(np.floor(t.Y * 4).astype(int)) % 4, (np.floor(t.X * 4).astype(int)) % 4]
        t.c = t.c * (.8 + .5 * r)[..., None]
        t.e = t.e * (.35 + .65 * (r > .35))[..., None]
        t.paint(sstep(.9, 2, t.nz(2, 30, 1.1, 5)) * .25, C(150, 144, 130), .7)
    for nm, lit in (('glass', False), ('glasslit', True)):
        t = T(nm, C(40, 54, 64), .10, .35, 67)
        g = np.clip((1 - t.Y) * .9 + .12 * np.sin(t.X * 7 - t.Y * 5), 0, 1)
        t.c = mix(C(22, 31, 38), C(86, 108, 122), g)
        t.paint(sstep(.6, 2.2, t.nz(2, 20, 1.1, 5)) * .10, C(150, 146, 134), .5)
        if lit:
            bl = .78 + .22 * np.sign(np.sin(t.Y * 60)) * (t.Y < .45)
            t.e = mix(C(200, 120, 60), C(255, 224, 168), sstep(1, .1, t.Y)) * bl[..., None] * .85
            t.c = mix(t.c, C(150, 128, 92), .25 * bl)

    # ---- küçük parçalar
    t = T('hazard', C(214, 166, 32), .6, .05, 70)
    s = np.sin((t.X * 2 + (1 - t.Y)) * 2 * np.pi / .5)
    t.paint(sstep(-.06, .06, s), C(32, 31, 30))
    t.chips(C(160, 130, 40), 1.9, C(120, 112, 100), 4)
    t.grain(.03)
    t = T('louver', C(150, 154, 152), .5, .5, 71)
    fr = 1 - t.rect(.09, .09, 1.11, 1.11)
    q = (1 - t.Y) * 1.2 / .102
    sl = (q % 1)
    t.c = t.c * np.where(fr > .5, 1, .30 + .75 * sl)[..., None]
    t.z += np.where(fr > .5, 6, sl * 6)
    t.o = np.where(fr > .5, 1, .4 + .6 * sl)
    t.streaks(C(112, 80, 56), .3, 5, 20, .1, .6)
    t = T('fan', C(158, 161, 158), .5, .4, 72)
    X, Y = t.X * 1.2 - .6, (1 - t.Y) * 1.2 - .6
    d, th = np.hypot(X, Y), np.arctan2(Y, X)
    hole = sstep(.52, .51, d)
    bl = np.clip(np.sin(th * 5 + d * 5) * 2.5, -1, 1)
    t.paint(hole, C(18, 19, 20), .8, .2, -6)
    t.paint(hole * (bl > 0) * .9, C(92, 96, 98), .5, .5, 2)
    ring = (np.abs((d / .085) % 1 - .5) < .10) * hole + hole * (np.minimum(np.abs(X), np.abs(Y)) < .012)
    t.paint(np.clip(ring, 0, 1), C(120, 123, 122), .4, .7, 5)
    t.paint(t.disc(.6, .6, .10), C(130, 132, 130), .4, .6, 6)
    t = T('elec', C(168, 172, 166), .5, .2, 73)
    t.paint(1 - t.rect(.04, .04, .96, .96), C(90, 92, 90), z=-3)
    t.paint(t.rect(.49, .04, .51, .96), C(60, 60, 58), z=-3)
    for x in (.12, .60):
        for i in range(4):
            t.paint(t.rect(x, .78 + i * .035, x + .28, .795 + i * .035), C(60, 60, 58), z=-2)
    X, Y = t.X, 1 - t.Y
    tri = (Y > .32) * (Y < .32 + .30 - np.abs(X - .26) * 1.75)
    tri2 = (Y > .35) * (Y < .32 + .24 - np.abs(X - .26) * 1.75)
    t.paint(tri * 1.0, C(28, 28, 26))
    t.paint(tri2 * 1.0, C(236, 186, 30))
    t.paint((np.abs(X - .26 - (Y - .43) * .25 * np.sign(Y - .43)) < .014) * (Y > .365) * (Y < .50) * 1.0, C(28, 28, 26))
    t.paint(t.rect(.53, .46, .56, .56), C(50, 50, 48), z=3)
    t.streaks(C(120, 84, 60), .3, 5, 20, .1, .6)
    for nm, s in (('num1', '1'), ('num2', '2')):
        t = T(nm, C(52, 58, 56), .6, .1, 74)
        t.paint(text_mask(t.w, t.h, s, (t.w - text_w(s, 78)) / 2 - (4 if s == '1' else 0), 17, 78, .75), C(226, 224, 212))
        t.paint(1 - t.rect(.08, .08, 1.92, 1.92), C(226, 224, 212))
        t.chips(C(52, 58, 56), 2.0, k=4)
    t = T('pipe', C(200, 202, 198), .45, .3, 75)
    for y in (0, 1):
        t.paint(t.rect(-1, y - .07, 2, y + .07), C(150, 152, 150), .4, .6, 3)
    for i in range(6):
        t.paint(t.disc(i / 6 + .08, .035, .02) + t.disc(i / 6 + .08, .965, .02), C(96, 98, 96), z=2)
    t.chips(C(200, 202, 198), 1.9, k=4)
    t.streaks(C(120, 84, 60), .3, 5, 20, .05, .8)
    t = T('insul', C(118, 62, 44), .2, 0, 76)
    q = np.sin((1 - t.Y) * 2 * np.pi * 5)
    t.c = t.c * (.65 + .45 * q)[..., None].clip(.1, 2)
    t.z += q * 5
    t.o = .6 + .4 * (q > -.3)
    t = T('grate', C(120, 123, 122), .5, .6, 77)
    q1, q2 = np.abs((t.X * 24) % 1 - .5), np.abs((t.Y * 8) % 1 - .5)
    b = np.maximum(sstep(.24, .30, q1), sstep(.40, .44, q2))
    t.c = mix(C(26, 27, 27), C(140, 143, 141), b)
    t.z += b * 4
    t.o = .4 + .6 * b
    t.paint(sstep(1, 2, t.nz(2, 30, 1, 4)) * .5 * b, C(118, 80, 54), .9)
    t = T('camo', C(104, 104, 70), .95, 0, 78)
    for k, col, lv in ((1, C(140, 126, 86), .3), (2, C(70, 76, 48), .5), (3, C(60, 52, 38), 1.05)):
        t.paint(sstep(lv - .05, lv + .05, t.nz(2, 12, 1.6, k)), col)
    f1, f2, _ = worley((t.h, t.w), 34, 79)
    t.c = t.c * (.55 + .6 * sstep(.05, .4, f2 - f1))[..., None]
    t.z += sstep(0, .5, f2 - f1) * 5

    def sign(name, s, bg, fg, ch=22, seed=80):
        t = T(name, bg, .55, .1, seed)
        while text_w(s, ch) > t.w - 26:
            ch -= 1
        t.paint(1 - t.rect(t.mw * .012, t.mh * .06, t.mw * .988, t.mh * .94), fg, z=1)
        t.paint(text_mask(t.w, t.h, s, (t.w - text_w(s, ch)) / 2, (t.h - ch) / 2 - 1, ch, .85), fg)
        t.streaks(C(110, 90, 70), .25, 5, 40, 0, .7)
        t.grain(.03)
    W, G = C(232, 230, 220), C(48, 60, 54)
    sign('s_hq', 'KARARGÂH', C(38, 50, 62), W, 24)
    sign('s_kisla', 'KIŞLA', G, W, 24)
    sign('s_askeri', 'ASKERİ BÖLGE', C(168, 40, 32), W, 20)
    sign('s_tehlike', 'TEHLİKE', C(226, 178, 34), C(30, 29, 28), 24)
    sign('s_liman', 'LİMAN', C(30, 66, 98), W, 24)
    sign('s_fabrika', 'TANK FABRİKASI', G, W, 18)
    sign('s_yanici', 'YANICI MADDE', C(226, 178, 34), C(30, 29, 28), 19)
    sign('s_uydu', 'UYDU MERKEZİ', C(38, 50, 62), W, 19)
    for nm, col, em in (('lamp_w', C(244, 240, 226), C(255, 240, 208)), ('lamp_r', C(196, 40, 30), C(255, 40, 24)), ('lamp_g', C(40, 168, 84), C(40, 255, 120)),
                        ('lamp_a', C(230, 160, 50), C(255, 170, 50)), ('lamp_b', C(50, 90, 200), C(50, 110, 255))):
        t = T(nm, col, .3, 0, 90)
        t.e = np.ones((t.h, t.w, 3)) * em
    T('black', C(20, 21, 22), .9, 0, 91).grain(.05, 4)
    T('white', C(224, 223, 216), .6, 0, 92).grain(.03, 4)
    T('rubber', C(38, 37, 36), .95, 0, 93).grain(.08, 4)

    # ---- birleştir
    A = {k: np.zeros((SIZE, SIZE, 3), np.float32) for k in 'cnoe'}
    A['c'] += .5
    A['n'] += np.array([.5, .5, 1], np.float32)
    for n, t in out.items():
        x0, y0, x1, y1 = REG[n][:4]
        wrap = n in ('conc', 'conc2', 'slab', 'corr', 'roofmetal', 'roofbit', 'paint', 'steel', 'rust', 'brick', 'plaster', 'wood', 'burlap', 'gravel', 'rock', 'asphalt',
                     'camo', 'grate', 'facade', 'facade2', 'corrwin', 'hazard', 'pipe', 'panelwhite')
        nm = normal_from(t.z, .55, wrap)
        orm = np.dstack([np.clip(t.o, 0, 1), np.clip(t.r, .04, 1), np.clip(t.m, 0, 1)])
        for k, a in (('c', t.c), ('n', nm), ('o', orm), ('e', t.e)):
            A[k][y0 - PAD:y1 + PAD, x0 - PAD:x1 + PAD] = np.pad(np.clip(a, 0, 1), ((PAD, PAD), (PAD, PAD), (0, 0)), mode='wrap' if wrap else 'edge')
    missing = set(CELLS) - set(out)
    assert not missing, missing
    root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    d = os.path.join(root, 'client', 'public', 'textures')
    save(os.path.join(d, 'base_color.jpg'), A['c'], 88)
    save(os.path.join(d, 'base_normal.jpg'), A['n'], 88)
    save(os.path.join(d, 'base_orm.jpg'), A['o'], 85)
    save(os.path.join(d, 'base_emit.jpg'), A['e'], 85)


if __name__ == '__main__':
    build()
