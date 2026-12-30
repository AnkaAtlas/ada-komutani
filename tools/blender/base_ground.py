# Zemin ve etki dokuları. Çalıştır: blender -b --factory-startup -P base_ground.py -- [ad ...]
import os
import sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from base_noise import band, worley, sstep, mix, normal_from, blur, save, rng

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(ROOT, 'client', 'public', 'textures')
N = 1024
C = lambda r, g, b: np.array([r, g, b], float) / 255


def put(name, color, height, rough, strength):
    save(os.path.join(OUT, name + '_color.jpg'), color, 90)
    save(os.path.join(OUT, name + '_normal.jpg'), normal_from(height, strength), 90)
    save(os.path.join(OUT, name + '_rough.jpg'), rough, 85)


def sand():
    lo = band(N, 2, 9, 1.0, 1)
    mid = band(N, 10, 60, 1.1, 2)
    grain = band(N, 170, 512, 0.2, 3)
    grain2 = band(N, 60, 220, 0.6, 4)
    x, y = np.meshgrid(np.arange(N) / N, np.arange(N) / N)
    # rüzgâr dalgacıkları: tam sayı frekans, gürültüyle bükülmüş
    ph = 2 * np.pi * (5 * x + 23 * y) + 1.5 * band(N, 1, 6, 1.4, 5) + .35 * mid
    s = np.sin(ph)
    rip = (np.where(s > 0, s ** 1.4 if False else np.abs(s) ** 1.3, -np.abs(s) ** .8)) * sstep(-1.2, 1.4, band(N, 1, 5, 1.0, 6))
    h = rip * 1.5 + mid * .9 + grain2 * .35 + grain * .28
    base = mix(C(214, 190, 146), C(226, 205, 163), sstep(-1.6, 1.6, lo + mid * .5))
    c = base * (1 + .030 * rip + .022 * mid)[..., None]
    c = c * (1 + .050 * grain + .030 * grain2)[..., None]
    # koyu/açık taneler ve ufak kabuk kırıkları
    r = rng(8)
    sp = r.random((N, N))
    c = mix(c, C(150, 118, 82), (sp < .010) * .55)
    c = mix(c, C(246, 236, 214), (sp > .990) * .6)
    f1, _, cid = worley(N, 60, 9)
    keep = rng(10).random(3600)[cid]
    sh = sstep(.16, .08, f1 * (1 + .25 * grain2)) * (keep > .93)
    c = mix(c, mix(C(236, 224, 202), C(168, 140, 108), (keep > .968) * 1.0), sh * .75)
    h = h + sh * 1.6
    put('sand', c, h, np.clip(.93 - .03 * grain - sh * .25, 0, 1), .55)


def grass():
    r = rng(20)
    dens = band(N, 5, 26, .7, 21) * .6
    soil = mix(C(74, 62, 40), C(96, 82, 52), sstep(-2, 2, band(N, 20, 200, .7, 22)))
    col = soil.copy()
    H = band(N, 30, 200, .7, 23) * .02 + .05
    nb = 75000
    px, py = r.random(nb) * N, r.random(nb) * N
    d = dens[py.astype(int) % N, px.astype(int) % N]
    L = (13 + 17 * r.random(nb)) * (1 + .15 * d)
    a = r.random(nb) * 2 * np.pi
    bend = r.normal(0, .7, nb)
    tone = np.clip(.5 + .16 * d + r.normal(0, .2, nb), 0, 1)
    dry = (r.random(nb) < .20 + .05 * d)
    c1 = mix(np.tile(C(70, 88, 40), (nb, 1)), np.tile(C(136, 148, 78), (nb, 1)), tone[:, None])
    c2 = mix(np.tile(C(146, 134, 78), (nb, 1)), np.tile(C(184, 168, 108), (nb, 1)), tone[:, None])
    bc = np.where(dry[:, None], c2, c1)
    lvl = r.random(nb) * .55
    S = 34
    t = np.linspace(0, 1, S)
    ang = a[:, None] + bend[:, None] * t
    step = L[:, None] / S
    X = px[:, None] + np.cumsum(np.cos(ang) * step, 1)
    Y = py[:, None] + np.cumsum(np.sin(ang) * step, 1)
    z = lvl[:, None] + .45 * t * (1.4 - t)
    shade = .50 + .62 * t + .25 * (lvl[:, None] - .25)
    for off in (0, .8, -.8):  # sap kalınlığı, uca doğru incelir
        ox = X - np.sin(ang) * off * (1 - t * .8)
        oy = Y + np.cos(ang) * off * (1 - t * .8)
        ix, iy = ox.astype(int) % N, oy.astype(int) % N
        zz = (z - abs(off) * .02).ravel()
        o = np.argsort(zz, kind='stable')
        fi = (iy * N + ix).ravel()[o]
        cc = (bc[:, None, :] * (shade * (1.06 if off > 0 else .94 if off < 0 else 1))[..., None]).reshape(-1, 3)[o]
        hh = H.ravel()
        best = np.full(N * N, -1.0)
        best[fi] = zz[o]
        last = np.zeros((N * N, 3))
        last[fi] = cc
        m = best > hh
        hh = np.where(m, best, hh)
        H = hh.reshape(N, N)
        fc = col.reshape(-1, 3)
        fc[m] = last[m]
        col = fc.reshape(N, N, 3)
    ao = sstep(-.25, .35, H - blur(H, 7))
    col = col * (.62 + .5 * ao)[..., None]
    col = mix(col, blur(col, .7), .45)
    lo = band(N, 2, 7, 1, 25)
    col = col * (1 + .02 * lo)[..., None]
    put('grass', col, blur(H, .8) * 9, np.clip(.90 - .10 * sstep(.3, .9, H), 0, 1), .55)


def rock():
    w1 = [band(N, 2, 40, 1.7, 31) * .09, band(N, 2, 40, 1.7, 32) * .09]
    f1, f2, cid = worley(N, 7, 33, warp=w1)
    w2 = [band(N, 4, 80, 1.6, 34) * .10, band(N, 4, 80, 1.6, 35) * .10]
    g1, g2, gid = worley(N, 19, 36, warp=w2)
    facet = rng(37).random(49)[cid]
    facet2 = rng(38).random(361)[gid]
    x, y = np.meshgrid(np.arange(N) / N, np.arange(N) / N)
    strata = np.sin(2 * np.pi * (2 * x + 13 * y) + 2.2 * band(N, 1, 8, 1.3, 39))
    fb = band(N, 3, 400, 1.35, 40)
    fine = band(N, 120, 512, .5, 41)
    crack = sstep(.045, .0, (f2 - f1)) * sstep(-.9, .7, band(N, 3, 20, 1.2, 44))
    crack2 = sstep(.06, .0, (g2 - g1)) * .5 * sstep(-.5, 1.0, band(N, 3, 24, 1.2, 45))
    h = facet * 12 + facet2 * 6 + (1 - f1) * 9 + (1 - g1) * 4 + fb * 3.2 + strata * .9 + fine * .5 - crack * 9 - crack2 * 5
    hb = h - blur(h, 14)
    c = mix(C(118, 108, 94), C(168, 156, 136), sstep(-1.8, 1.8, fb + (facet - .5) * .9 + (facet2 - .5) * .8))
    c = mix(c, C(150, 126, 92), sstep(.4, 2.0, band(N, 3, 40, 1.2, 42)) * .5)
    c = c * (1 + .035 * strata + .05 * fine)[..., None]
    c = c * (1 + np.clip(hb * .030, -.38, .2))[..., None]
    c = mix(c, C(62, 55, 46), np.clip(crack * .75 + crack2 * .6, 0, 1))
    li = sstep(1.1, 2.0, band(N, 8, 120, 1.0, 43))
    c = mix(c, C(176, 172, 142), li * .3)
    put('rock', c, h, np.clip(.88 - .04 * fine + crack * .08, 0, 1), .55)


def concrete():
    lo, mid = band(N, 2, 12, 1.1, 50), band(N, 12, 90, 1.1, 51)
    fine = band(N, 140, 512, .3, 52)
    c = mix(C(158, 154, 146), C(180, 176, 167), sstep(-2, 2, lo + .6 * mid))
    c = c * (1 + .028 * fine + .018 * mid)[..., None]
    f1, _, cid = worley(N, 80, 53)
    size = rng(54).random(6400)[cid]
    pore = sstep(.20, .10, f1 / (.3 + size)) * (size > .80)
    w = [band(N, 3, 80, 1.3, 55) * .35, band(N, 3, 80, 1.3, 56) * .35]
    e1, e2, _ = worley(N, 4, 57, warp=w)
    mask = sstep(.2, 1.1, band(N, 1, 5, 1, 58))
    cr = sstep(.013, .003, e2 - e1) * mask
    stain = sstep(.7, 2.4, band(N, 3, 30, 1.4, 59))
    c = mix(c, C(126, 118, 104), stain * .30)
    c = mix(c, C(96, 91, 84), pore * .55)
    c = mix(c, C(84, 79, 72), cr * .7)
    h = mid * .55 + fine * .30 - pore * 2.2 - cr * 3.0
    put('concrete', c, h, np.clip(.84 + .04 * mid - stain * .08, 0, 1), .5)


def asphalt():
    f1, f2, cid = worley(N, 150, 60, jitter=1)
    r = rng(61).random(22500)[cid]
    g1, g2, gid = worley(N, 260, 62, jitter=1)
    r2 = rng(63).random(67600)[gid]
    lo = band(N, 2, 14, 1.0, 64)
    stone = sstep(.52, .28, f1) * (r > .25)
    c = mix(C(56, 56, 57), C(68, 67, 66), sstep(-2, 2, lo))
    tone = mix(np.full((N, N, 3), C(74, 73, 72)), C(136, 131, 123), r ** 2.2)
    c = mix(c, tone, stone * .72)
    c = c * (.90 + .2 * r2)[..., None]
    w = [band(N, 3, 90, 1.3, 65) * .3, band(N, 3, 90, 1.3, 66) * .3]
    e1, e2, _ = worley(N, 4, 67, warp=w)
    cr = sstep(.014, .004, e2 - e1) * sstep(.5, 1.3, band(N, 1, 5, 1, 68))
    c = mix(c, C(34, 34, 35), cr * .75)
    h = stone * (.8 + r * 1.2) + r2 * .5 - cr * 3
    put('asphalt', c, h, np.clip(.90 - stone * .10 + .02 * lo, 0, 1), .6)


def water():
    # yönlü dalga tayfı: rüzgâr yönünde güçlü, periyodik
    n = 1024
    fy = np.fft.fftfreq(n)[:, None] * n
    fx = np.fft.fftfreq(n)[None, :] * n
    f = np.hypot(fx, fy)
    th = np.arctan2(fy, fx)
    amp = np.where((f >= 4) & (f < 230), f ** -1.75 * np.exp(-(f / 150.) ** 2), 0) * (.35 + np.abs(np.cos(th - .5)) ** 2)
    r = rng(70)
    ph = np.exp(2j * np.pi * r.random((n, n)))
    h = np.real(np.fft.ifft2(ph * amp))
    ph2 = np.exp(2j * np.pi * r.random((n, n)))
    # tepeleri keskinleştir
    h2 = np.real(np.fft.ifft2(ph2 * amp))
    h = h / h.std() - .35 * np.abs(h2 / h2.std())
    g = np.hypot(*[(np.roll(h, -1, a) - np.roll(h, 1, a)) / 2 for a in (0, 1)]).std()
    save(os.path.join(OUT, 'waternormals.jpg'), normal_from(h, .16 / g), 92)


def foam():
    n = 512
    w = [band(n, 2, 24, 1.8, 80) * .16, band(n, 2, 24, 1.8, 81) * .16]
    o = np.zeros((n, n))
    for g, s, k in ((6, 82, 1.0), (13, 83, .75), (27, 84, .5)):
        f1, f2, _ = worley(n, g, s, warp=[w[0] * g / 9, w[1] * g / 9])
        e = f2 - f1
        o = np.maximum(o, (sstep(.34, .0, e) * .85 + sstep(.10, .0, e) * .15) * k)
    pat = sstep(-1.3, 1.2, band(n, 2, 14, 1, 85))
    b1, _, bi = worley(n, 90, 86)
    bub = sstep(.42, .25, b1) * rng(87).random(8100)[bi]
    o = np.clip(o * (.25 + .85 * pat) + bub * .30 * o + .10 * pat * bub, 0, 1)
    save(os.path.join(OUT, 'foam.jpg'), blur(o, .6), 88)


def fx():
    n = 512
    y, x = np.mgrid[0:n, 0:n]
    x = (x + .5) / n * 2 - 1
    y = (y + .5) / n * 2 - 1
    r = np.hypot(x, y)
    # duman: kabarık yumaklar; renk açık gri (motor boyar), saydamlık yumuşak
    nz = band(n, 2, 90, 1.55, 90)
    nz2 = band(n, 4, 160, 1.3, 91)
    d = np.zeros((n, n))
    hgt = np.zeros((n, n))
    rr = rng(92)
    for i in range(46):
        a, q = rr.random() * 6.283, rr.random() ** .6 * .52
        cx, cy, cr = np.cos(a) * q, np.sin(a) * q, .16 + .20 * rr.random() * (1.15 - q)
        rd = np.hypot(x - cx, y - cy) / cr + .10 * nz + .05 * nz2
        dome = np.sqrt(np.clip(1 - rd ** 2, 0, 1))
        hgt = np.maximum(hgt, dome * cr * 2.2 + (.5 - q) * .5 * (dome > 0))
        d = 1 - (1 - d) * (1 - .55 * sstep(1.05, .15, rd))
    alpha = np.clip(d * (.86 + .10 * nz2), 0, 1) * sstep(.98, .50, r + .05 * nz)
    hs = blur(hgt, 2.5)
    nrm = normal_from(hs * n * .16, 1, False) * 2 - 1
    lit = np.clip(nrm @ np.array([-.35, .62, .70]), 0, 1)
    v = np.clip(.60 + .36 * lit + .03 * nz2, 0, 1)
    v = blur(v, 1.2)
    save(os.path.join(OUT, 'smoke.png'), np.dstack([v, v, v, blur(alpha, 1.5)]))
    # namlu alevi: düzensiz ışınlar + parlak çekirdek
    th = np.arctan2(y, x)
    ray = np.zeros((n, n))
    rr = rng(95)
    for i in range(15):
        a = i / 15 * 2 * np.pi + rr.normal(0, .16)
        ln = .42 + .54 * rr.random()
        wd = .07 + .11 * rr.random()
        da = np.abs((th - a + np.pi) % (2 * np.pi) - np.pi)
        t = np.clip(r / ln, 0, 1)
        ray = np.maximum(ray, np.exp(-(da / (wd * (1.25 - t) + .015)) ** 2) * (1 - t) ** 1.1)
    warp = 1 + .10 * band(n, 3, 40, 1.2, 96)
    core = np.exp(-(r * warp / .20) ** 2)
    halo = np.exp(-(r / .36) ** 2) * .42
    e = np.clip(ray * 1.15 * warp + core * 1.2 + halo, 0, 1.6) * sstep(1.0, .8, r)
    col = np.dstack([np.clip(e * 2.4, 0, 1), np.clip(e * 1.45 - .06, 0, 1) ** 1.05, np.clip(e * 1.25 - .42, 0, 1)])
    col = np.maximum(col, np.dstack([np.full((n, n), 1.0), np.full((n, n), .42), np.full((n, n), .08)]))
    save(os.path.join(OUT, 'flash.png'), np.dstack([col, np.clip(e * 1.15, 0, 1)]))
    # kıvılcım: yumuşak nokta, sıcak kenar
    n = 128
    y, x = np.mgrid[0:n, 0:n]
    r = np.hypot((x + .5) / n * 2 - 1, (y + .5) / n * 2 - 1)
    a = np.clip(np.exp(-(r / .16) ** 2) + .55 * np.exp(-(r / .38) ** 2), 0, 1) * sstep(1, .7, r)
    hot = np.exp(-(r / .24) ** 2)
    save(os.path.join(OUT, 'spark.png'), np.dstack([np.ones((n, n)), .55 + .45 * hot, .18 + .80 * hot, a]))


if __name__ == '__main__':
    args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    for f in (sand, grass, rock, concrete, asphalt, water, foam, fx):
        if not args or f.__name__ in args:
            f()
