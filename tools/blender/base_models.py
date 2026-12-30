# Bina modelleri. Çalıştır: blender -b --factory-startup -P base_models.py -- [ad ...] ; +Y ön yüz (oyunda -Z)
import math
import os
import sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from base_lib import *

PI = math.pi
WIN = (.225, .325, .775, .75)   # 'facade' karosundaki pencereyle aynı oran
TOP = {}


def sides(m, x0, y0, x1, y1, z0, z1, nx, ny, reg='conc', tint=WHITE, win=WIN, only='krfl', skip=None, **k):
    skip = skip or {}
    for f, a, b, n in (('k', (x0, y0), (x1, y0), nx), ('r', (x1, y0), (x1, y1), ny), ('f', (x1, y1), (x0, y1), nx), ('l', (x0, y1), (x0, y0), ny)):
        if f in only:
            m.bays(a, b, z0, z1, n, reg, tint, win, skip=skip.get(f, ()), **k)


def band(m, x0, y0, x1, y1, z0, z1, reg=TEAM, tint=WHITE, o=.03, only='krfl', cap=True):
    """Duvarı saran ince kuşak."""
    x0, y0, x1, y1 = x0 - o, y0 - o, x1 + o, y1 + o
    P = {'k': ((x0, y0), (x1, y0)), 'r': ((x1, y0), (x1, y1)), 'f': ((x1, y1), (x0, y1)), 'l': ((x0, y1), (x0, y0))}
    for f in only:
        a, b = P[f]
        m.panel((*a, z0), (*b, z0), (*b, z1), (*a, z1), reg, tint)
    if cap and o > .05:
        m.quad((x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1), reg if reg != TEAM else TEAM, tint)


def flatroof(m, x0, y0, x1, y1, z, par=.55, th=.35, reg='roofbit', wall='conc', tint=WHITE, rt=WHITE, cop=(.72, .71, .67)):
    """Çatı yüzeyi + parapet."""
    m.panel((x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z), reg, rt)
    e = .10 if m.lod == 0 else 0
    X0, Y0, X1, Y1 = x0 - e, y0 - e, x1 + e, y1 + e
    O = [(X0, Y0), (X1, Y0), (X1, Y1), (X0, Y1)]
    I = [(x0 + th, y0 + th), (x1 - th, y0 + th), (x1 - th, y1 - th), (x0 + th, y1 - th)]
    for i in range(4):
        j = (i + 1) % 4
        L = math.dist(O[i], O[j])
        k = max(1, round(L / 8)) if m.lod < 2 else 1
        for t in range(k):
            f = lambda P, u: (P[i][0] + (P[j][0] - P[i][0]) * u, P[i][1] + (P[j][1] - P[i][1]) * u)
            a, b, c, d = f(O, t / k), f(O, (t + 1) / k), f(I, (t + 1) / k), f(I, t / k)
            m.quad((*a, z - .25), (*b, z - .25), (*b, z + par), (*a, z + par), wall, tint, (0, .1, 1, .3))
            m.quad((*a, z + par), (*b, z + par), (*c, z + par), (*d, z + par), 'panelwhite', cop, (0, .1, 1, .24))
            if m.lod < 2:
                m.quad((*c, z), (*d, z), (*d, z + par), (*c, z + par), wall, tint, (0, .1, 1, .25))
                if e:
                    m.quad((*b, z - .25), (*a, z - .25), (*f((V(x0, y0, 0)[:2], V(x1, y0, 0)[:2], V(x1, y1, 0)[:2], V(x0, y1, 0)[:2]), t / k), z - .25),
                            (*f((V(x0, y0, 0)[:2], V(x1, y0, 0)[:2], V(x1, y1, 0)[:2], V(x0, y1, 0)[:2]), (t + 1) / k), z - .25), wall, (.6, .6, .6), (0, .1, 1, .12))


def prism(m, bot, top, z0, z1, reg, tint=WHITE, cap=None, ct=None, n=1):
    """Dışbükey çokgenden pahlı gövde (alt/üst köşe listeleri, SYT)."""
    k = len(bot)
    for i in range(k):
        j = (i + 1) % k
        m.panel((*bot[i], z0), (*bot[j], z0), (*top[j], z1), (*top[i], z1), reg, tint)
    if cap:
        w, h = REG[cap][4:] if cap != TEAM else (9, 9)
        xs, ys = [p[0] for p in top], [p[1] for p in top]
        W, H = max(max(xs) - min(xs), w * .5), max(max(ys) - min(ys), h * .5)
        m.poly([(*p, z1) for p in top], [uv_at(cap if cap != TEAM else 'white', (p[0] - min(xs)) / W * .98 + .01, (p[1] - min(ys)) / H * .98 + .01) for p in top], ct or tint, TEAM if cap == TEAM else None)


def octo(hx, hy, c):
    return [(-hx + c, -hy), (hx - c, -hy), (hx, -hy + c), (hx, hy - c), (hx - c, hy), (-hx + c, hy), (-hx, hy - c), (-hx, -hy + c)]


def gable(m, x0, y0, x1, y1, z, h, over=.5, reg='roofmetal', tint=WHITE, wall='conc', wt=WHITE, th=.16):
    """Mahyası x boyunca beşik çatı."""
    ym = (y0 + y1) / 2
    k = h / (ym - y0)
    a, b = x0 - over, x1 + over
    ye0, ye1, ze = y0 - over, y1 + over, z - over * k
    m.panel((a, ye0, ze), (b, ye0, ze), (b, ym, z + h), (a, ym, z + h), reg, tint)
    m.panel((b, ye1, ze), (a, ye1, ze), (a, ym, z + h), (b, ym, z + h), reg, tint)
    if m.lod < 2:
        for x, s in ((a, -1), (b, 1)):  # alın tahtaları
            for ye in (ye0, ye1):
                q = [(x, ye, ze - th), (x, ym, z + h - th), (x, ym, z + h), (x, ye, ze)]
                if (s > 0) != (ye == ye0):
                    q = [q[1], q[0], q[3], q[2]]
                m.quad(*q, TEAM)
        for ye, s in ((ye0, 1), (ye1, -1)):
            p, q = (a, b) if s > 0 else (b, a)
            m.panel((p, ye, ze - th), (q, ye, ze - th), (q, ye, ze), (p, ye, ze), 'steel', (.6, .6, .6))
            yw = y0 if s > 0 else y1
            m.quad((q, ye, ze - th), (p, ye, ze - th), (p, yw, z - th), (q, yw, z - th), 'steel', (.45, .45, .45))
        m.box(((x0 + x1) / 2, ym, z + h - .06), (b - a, .5, .14), reg, tint, skip='b', taper=(1, .5))
    m.tri((x0, y1, z), (x0, y0, z), (x0, ym, z + h), wall, wt)
    m.tri((x1, y0, z), (x1, y1, z), (x1, ym, z + h), wall, wt)


def insulator(m, x, y, z, h=.8, r=.13):
    if m.lod < 2:
        m.cyl((x, y, z), (x, y, z + h), r, r * .7, 8, 'insul')


def flood(m, x, y, z, rz=0):
    """Duvar/çatı projektörü."""
    if m.lod == 0:
        m.push(x, y, z, rz=rz, rx=-.45)
        m.box((0, 0, 0), (.42, .2, .3), 'steel', (.4, .4, .4), skip='')
        m.quad((.18, .11, .03), (-.18, .11, .03), (-.18, .11, .27), (.18, .11, .27), 'lamp_w')
        m.pop()


def whip(m, x, y, z, h, r=.03):
    if m.lod < 2:
        m.beam((x, y, z), (x, y, z + h), r * 2, tint=(.35, .36, .36), sides=3)


# ================================================================ binalar
def hq(m):
    z = m.platform(37, 37)
    X, Y0, Y1 = 16.4, -16.4, 14.6
    # 1. kat: pahlı kaide + pencereli beton
    prism(m, [(-X - .5, Y0 - .5), (X + .5, Y0 - .5), (X + .5, Y1 + .5), (-X - .5, Y1 + .5)], [(-X, Y0), (X, Y0), (X, Y1), (-X, Y1)], z, 1.1, 'conc2', (.78, .78, .76))
    sides(m, -X, Y0, X, Y1, 1.1, 5.0, 8, 8, skip={'f': (3, 4), 'k': (3,), 'l': (0, 7), 'r': (0, 7)}, frames=2)
    flatroof(m, -X, Y0, X, Y1, 5.0)
    band(m, -X, Y0, X, Y1, 4.05, 4.4, 'panelwhite', NAVY, .05, cap=False)
    # köşe payandaları
    if m.lod < 2:
        for sx in (-1, 1):
            for y in (Y0 + .1, Y1 - .1):
                m.box((sx * (X - .1), y, z), (1.5, 1.5, 5.6), 'conc', (.9, .9, .88), ch=.12, taper=(.8, .8))
    # giriş
    m.box((0, Y1 + 1.5, 3.55), (10.4, 3.4, .42), 'conc', ch=.08, skip='')
    band(m, -5.2, Y1 - .2, 5.2, Y1 + 3.2, 3.62, 3.9, TEAM, o=.02, only='rfl')
    for x in (-4.6, -1.9, 1.9, 4.6):
        m.box((x, Y1 + 2.75, z), (.55, .55, 3.45), 'conc', ch=.06, skip='bt')
    m.box((0, Y1 + 1.5, z), (10, 3.6, .16), 'conc2', ch=.05, skip='bk')
    m.plate((0, Y1 + .06, 1.62), 5.2, 3.0, 'steel', tint=(.5, .52, .52), t=.10)
    for x in (-1.15, 0, 1.15):
        m.plate((x, Y1 + .16, 1.45), 1.1, 2.4, 'door', t=.05)
    for x in (-3.6, 3.6):
        m.plate((x, Y1 + .02, 1.95), 1.5, 1.7, 'glasslit', t=.07)
    m.plate((0, Y1 + 3.22, 4.42), 4.4, 1.05, 's_hq', t=.10)
    if m.lod == 0:
        for x in (-4.6, 4.6):
            m.plate((x, Y1 + 3.04, 2.5), .3, .3, 'lamp_w', t=.12)
    for sx in (-1, 1):
        m.bagline((sx * 6.2, Y1 + 2.4), (sx * 9.4, Y1 + 2.4), 3, z)
    for sx in (-1, 1):  # devlet renginde flamalar
        m.plate((sx * 7.6, Y1 + .1, 3.0), 1.25, 3.5, TEAM, t=.08)
        m.box((sx * 7.6, Y1 + .12, 4.72), (1.6, .14, .1), 'steel', DGREY, skip='')
        if m.lod < 2:  # çatı köşesi mevzisi
            m.push(sx * 13.6, 11.8, 5.0)
            m.bagline((-1.7, 1.55), (1.7, 1.55), 4, 0, lo=True)
            m.bagline((-1.7 * sx, -1.2), (-1.7 * sx, 1.4), 4, 0, lo=True)
            m.cyl((0, .4, 0), (0, .4, .95), .08, n=6, reg='steel', tint=DGREY)
            m.box((0, .5, .95), (.16, .75, .18), 'steel', DGREY, skip='')
            m.beam((0, .8, 1.06), (0, 1.9, 1.06), .06, tint=DGREY, sides=3)
            m.pop()
    for x in (-8, -3.2, 3.2, 8):  # ışıklıklar
        m.box((x, 11.9, 5.0), (2.6, 1.5, .5), 'steel', (.5, .52, .52), 'winB', WHITE, taper=(.86, .8))
    # 2. kat
    x2, y0, y1 = 11.6, -11.4, 9.0
    sides(m, -x2, y0, x2, y1, 5.0, 8.7, 6, 5, tint=(.93, .94, .95), skip={'k': (2, 3)}, frames=2)
    flatroof(m, -x2, y0, x2, y1, 8.7, tint=(.93, .94, .95))
    band(m, -x2, y0, x2, y1, 8.05, 8.42, TEAM, o=.05, cap=False)
    # 3. kat: eğik camlı harekât katı
    a, b, c, d = 6.6, -5.6, 5.6, .75
    m.box((0, 0, 8.7), (a * 2, c * 2, 1.15), 'conc', (.9, .92, .93), ch=.06, skip='bt')
    B, T = [(-a, b), (a, b), (a, c), (-a, c)], [(-a - d, b - d), (a + d, b - d), (a + d, c + d), (-a - d, c + d)]
    nn = (6, 5)
    for i in range(4):
        j = (i + 1) % 4
        n = nn[i % 2] if m.lod < 2 else 2
        P = lambda Q, u: V(Q[i][0] + (Q[j][0] - Q[i][0]) * u, Q[i][1] + (Q[j][1] - Q[i][1]) * u, 0)
        for k in range(n):
            p, q, r, s = P(B, k / n) + V(0, 0, 9.85), P(B, (k + 1) / n) + V(0, 0, 9.85), P(T, (k + 1) / n) + V(0, 0, 12.0), P(T, k / n) + V(0, 0, 12.0)
            m.quad(p, q, r, s, 'glasslit' if (k * 7 + i) % 3 else 'glass')
            if m.lod < 2:
                m.beam(p, s, .16, .2, 'steel', DGREY)
    m.box((0, 0, 12.0), (a * 2 + 2.2, c * 2 + 2.2, .42), 'panelwhite', (.6, .63, .65), top='roofbit', ttop=WHITE, ch=.1, skip='')
    band(m, -a - 1.1, b - 1.1, a + 1.1, c + 1.1, 12.08, 12.26, TEAM, o=.02, cap=False)
    if m.lod < 2:
        m.box((0, 0, 9.83), (a * 2 + .25, c * 2 + .25, .08), 'steel', DGREY, skip='')
    # çatı donanımı
    m.ac(-3.8, -2.6, 12.42, 2.2, 1.6, 1.1)
    m.ac(-1.2, -2.6, 12.42, 2.2, 1.6, 1.1)
    m.lathe((3.6, -1.6, 12.42), [(.95, 0), (1.05, .5), (.8, 1.0), (.35, 1.28), (.0, 1.35)], 12, 'panelwhite')
    whip(m, 6.2, 5.2, 12.4, 1.6)
    whip(m, -6.2, 5.2, 12.4, 1.55)
    whip(m, 5.2, -5.2, 12.4, 1.5)
    m.truss((-13.6, -13.4, 5.0), (-13.6, -13.4, 13.4), 1.15, 7 if m.lod == 0 else 3, .1, (.62, .09, .06), w1=.45)
    if m.lod < 2:
        m.box((-13.6, -13.4, 13.4), (.3, .3, .35), 'lamp_r', skip='')
        for q, h in ((0, 10.4), (1.9, 11.4), (3.6, 9.6)):  # telsiz çanakları
            m.push(-13.6 + .75 * math.cos(q), -13.4 + .75 * math.sin(q), h, rz=q - PI / 2, rx=-PI / 2)
            m.lathe((0, 0, 0), [(.0, .0), (.35, .05), (.55, .22)], 10, 'panelwhite')
            m.cyl((0, 0, .2), (0, 0, .24), .55, n=10, reg='panelwhite', tint=(.8, .8, .8))
            m.pop()
        # 2. kat çatısı: uydu çanağı, havalandırma
        m.push(8.8, -8.2, 8.7)
        m.cyl((0, 0, 0), (0, 0, 1.2), .22, n=8, reg='steel')
        m.push(0, 0, 1.6, rz=-.7, rx=-.8)
        m.lathe((0, 0, 0), [(0, 0), (.7, .1), (1.25, .38)], 14, 'panelwhite')
        m.lathe((0, 0, .02), [(1.25, .38), (.7, .1), (0, 0)], 14, 'panelwhite', (.85, .85, .85))
        m.beam((0, 0, 0), (0, 0, .95), .07, sides=3)
        m.pop()
        m.pop()
    m.ac(-9.6, -9, 8.7, 2.0, 1.5, 1.2)
    m.ac(-9.6, -6.6, 8.7, 2.0, 1.5, 1.2)
    m.ac(13.9, -13.6, 5.0, 2.4, 1.8, 1.4)
    m.ac(13.9, -10.6, 5.0, 2.4, 1.8, 1.4)
    m.box((14.2, 2, 5.0), (2.2, 3.4, 2.3), 'corr', GREY, 'roofmetal', skip='b')
    m.box((-14.1, 6, 5.0), (2, 2, 1.4), 'conc', side={'f': 'louver', 'k': 'louver', 'l': 'louver', 'r': 'louver'}, top='steel')
    if m.lod < 2:
        m.plate((14.2, 3.7, 6.15), 1.0, 2.1, 'door', t=.05)
        m.rail([(-11.2, 8.5, 9.25), (11.2, 8.5, 9.25)], .55, 3.2, mid=False)
        m.rail([(-16, 14.2, 5.55), (16, 14.2, 5.55)], .55, 3.2, mid=False)
        # arka duvar: boru, kanal, pano
        for i, x in enumerate((-.9, -.4, .1)):
            m.pipe([(x, Y0 - .22, .1), (x, Y0 - .22, 5.9 + .1 * i), (x, y0 + .05, 5.9 + .1 * i)], .14, 6, tint=((.7, .7, .68), OCHRE, (.55, .58, .6))[i])
        m.box((2.6, Y0 - .35, z), (3.6, .7, 2.2), 'paint', (.42, .47, .42), ch=.05, side={'k': 'elec'})
        m.plate((-2.4, Y0 - .02, 1.3), 1.15, 2.3, 'door2', PI, t=.08)
        m.box((-2.4, Y0 - .5, 2.55), (1.9, 1.0, .12), 'conc', skip='')
        m.ladder((9.5, Y0 - .15, z), 6.1, rz=PI)
        m.ladder((x2 + .15, 0, 5.0), 4.4, rz=-PI / 2)
    if m.lod == 0:
        m.box((-13.4, Y1 + 2.0, z), (1.6, 1.6, .4), 'conc', ch=.06)
        for x in (-7.8, 7.8):
            flood(m, x, Y1 + .1, 5.65)
        for x, y in ((12.4, 16.6), (13.3, 16.9)):
            m.box((x, y, z), (.85, .85, .8), 'crate', rot=False)
        m.plate((X + .02, 12.6, 4.72), 2.6, .5, 's_askeri', -PI / 2, t=.12)
        m.cable((-13.6, -13.4, 12.8), (-6.4, -5.4, 12.3), .5)
    # bayrak direği
    px, py = -13.4, Y1 + 2.0
    m.cyl((px, py, z), (px, py, 13.8), .10, .055, 8, 'steel', (.85, .85, .85))
    if m.lod < 2:
        m.box((px, py, 13.78), (.2, .2, .2), 'panelwhite', (.9, .65, .15), skip='')
    m.empty('flag', (px + .06, py, 13.65))


def barracks(m):
    z = m.platform(37, 17)
    X, Y0, Y1 = 16.3, -6.3, 4.9
    W1, W2 = (.90, .84, .68), (.88, .83, .70)
    prism(m, [(-X - .12, Y0 - .12), (X + .12, Y0 - .12), (X + .12, Y1 + .12), (-X - .12, Y1 + .12)], [(-X, Y0), (X, Y0), (X, Y1), (-X, Y1)], z, .75, 'conc2', (.55, .57, .52))
    dw = (1, 4, 5, 8)
    sides(m, -X, Y0, X, Y1, .75, 2.95, 10, 3, tint=W1, win=(.26, .22, .74, .84), skip={'f': dw, 'l': (1,), 'r': (1,)}, l2='facade')
    sides(m, -X, Y0, X, Y1, 2.95, 5.1, 10, 3, tint=W2, win=(.26, .22, .74, .84), skip={'f': dw}, l2='facade')
    band(m, -X, Y0, X, Y1, 2.72, 2.98, 'conc', (.8, .8, .76), .07, cap=False)
    gable(m, -X, Y0, X, Y1, 5.1, 1.75, .6, tint=(.36, .17, .12), wt=W2)
    bw = 2 * X / 10
    for i in dw:
        x = X - bw * (i + .5)
        for zz in (z, 2.97):
            m.plate((x, Y1, zz + (1.08 if zz < 1 else .95)), 1.15, 2.15 if zz < 1 else 1.88, 'door', t=.07)
            if m.lod == 0:
                m.plate((x + .95, Y1, zz + 1.75), .22, .28, 'lamp_w', t=.14)
    # önde balkon ve merdivenler
    m.box((0, Y1 + .95, 2.82), (2 * X, 1.9, .16), 'conc', (.85, .85, .82), skip='k')
    for i in range(0, 11, 1 if m.lod == 0 else 2):
        x = -X + .15 + (2 * X - .3) * i / 10
        m.box((x, Y1 + 1.75, z), (.2, .2, 2.75), 'conc', (.85, .85, .82), skip='bt')
        if m.lod < 2:
            m.box((x, Y1 + 1.75, 2.98), (.14, .14, 1.68), 'steel', (.5, .52, .5), skip='bt')
    band(m, -X, Y1, X, Y1 + 1.9, 2.8, 3.0, TEAM, o=.02, only='rfl', cap=False)
    m.rail([(-X + .1, Y1 + 1.8, 2.98), (X - 1.5, Y1 + 1.8, 2.98)], 1.0, 1.65)
    for q, s in (((4.93, 4.74), 1), ((4.83, 4.64), -1)):
        a, b = (X + .6, Y1 + .55, q[0]), (-X - .6, Y1 + .55, q[0])
        c, d = (-X - .6, Y1 + 2.15, q[1]), (X + .6, Y1 + 2.15, q[1])
        if s > 0:
            m.panel(d, c, b, a, 'roofmetal', (.36, .17, .12))
        elif m.lod < 2:
            m.panel(c, d, a, b, 'steel', (.4, .38, .36))
    m.quad((X + .6, Y1 + 2.15, 4.64), (-X - .6, Y1 + 2.15, 4.64), (-X - .6, Y1 + 2.15, 4.74), (X + .6, Y1 + 2.15, 4.74), TEAM)
    # yan demir merdiven
    if m.lod < 2:
        m.stairs((X + 1.0, -4.2, z), 1.0, 2.8, 5.6, 14, 0, 'grate', (.8, .8, .8))
        m.rail([(X + 1.5, -4.2, z), (X + 1.5, 1.4, 2.95), (X + 1.5, Y1 + 1.8, 2.95)], 1.0, 1.6)
        m.box((X + .95, 4.0, 2.82), (1.2, 5.3, .13), 'grate', (.8, .8, .8), skip='')
        for y in (2.0, 6.4):
            m.beam((X + 1.4, y, z), (X + 1.4, y, 2.85), .14)
        for sx in (-1, 1):  # yağmur iniş boruları
            m.pipe([(sx * (X - .3), Y0 - .12, .2), (sx * (X - .3), Y0 - .12, 4.8)], .08, 6)
        for x in (-10.5, -3.5, 3.5, 10.5):
            m.ac(x, Y0 - .5, 3.3, .95, .55, .75, PI)
        for x in (-12, -4, 6, 12):
            m.cyl((x, Y0 + 3.0, 5.9), (x, Y0 + 3.0, 6.85), .16, n=8, reg='pipe')
            if m.lod == 0:
                m.cyl((x, Y0 + 3.0, 6.85), (x, Y0 + 3.0, 6.98), .28, .1, 8, 'pipe')
        m.plate((-X, -.7, 1.25), 1.15, 2.2, 'door2', PI / 2, t=.07)
        m.plate((X, -.7, 5.75), 1.0, .8, 'louver', -PI / 2, t=.06)
        m.plate((-X, -.7, 5.75), 1.0, .8, 'louver', PI / 2, t=.06)
    m.plate((0, Y1 + 1.93, 3.52), 4.4, 1.0, 's_kisla', t=.08)
    if m.lod == 0:
        m.bagline((-3.4, 7.7), (-.9, 7.7), 3, z)
        m.bagline((.9, 7.7), (3.4, 7.7), 3, z)
        for x in (-9.8, 9.8):  # bank
            m.box((x, 7.35, .5), (2.4, .4, .07), 'wood', skip='')
            for q in (-1, 1):
                m.box((x + q, 7.35, z), (.1, .35, .4), 'steel', DGREY, skip='bt')
        for i, x in enumerate((-15.2, -14.5, -14.9)):
            m.drum(x, (-7.4, -7.5, -6.95)[i], z, (GREEN, GREEN, RED)[i])
        m.box((14.4, -7.3, z), (1.8, .9, 1.1), 'paint', (.2, .3, .2), 'paint', ch=.06)


def warfactory(m):
    z = m.platform(37, 37)
    X, Y0, Y1, H, D = 16.4, -16.4, 13.2, 7.0, 7.0
    CT = (.50, .58, .52)
    # duvarlar: beton kaide + oluklu sac
    for f in 'krl':
        sides(m, -X, Y0, X, Y1, z, 1.3, 8, 7, 'conc2', (.8, .8, .77), None, only=f)
    m.bays((X, Y1), (D, Y1), z, 1.3, 2, 'conc2', (.8, .8, .77))
    m.bays((-D, Y1), (-X, Y1), z, 1.3, 2, 'conc2', (.8, .8, .77))
    sides(m, -X, Y0, X, Y1, 1.3, H, 8, 7, 'corr', CT, (.12, .56, .88, .84), only='rl', inner=('winA', 'winB'), dep=.12, l2='corrwin', frames=0, sill=False)
    sides(m, -X, Y0, X, Y1, 1.3, H, 8, 7, 'corr', CT, None, only='k')
    m.panel((X, Y1, 1.3), (D, Y1, 1.3), (D, Y1, H), (X, Y1, H), 'corr', CT)
    m.panel((-D, Y1, 1.3), (-X, Y1, 1.3), (-X, Y1, H), (-D, Y1, H), 'corr', CT)
    m.panel((D, Y1, 6.4), (-D, Y1, 6.4), (-D, Y1, H), (D, Y1, H), 'panelwhite', NAVY)
    # testere dişi çatı
    nt = 4
    dy = (Y1 - Y0) / nt
    for i in range(nt):
        a, b = Y1 - dy * i, Y1 - dy * (i + 1)
        zt = H + 2.65
        n = 11 if m.lod < 2 else 4
        m.panel((X, a, H), (-X, a, H), (-X, a, H + .35), (X, a, H + .35), 'corr', CT, (8, 1))
        for k in range(n):
            p, q = X - 2 * X * k / n, X - 2 * X * (k + 1) / n
            m.quad((p, a, H + .35), (q, a, H + .35), (q, a, zt - .2), (p, a, zt - .2), 'winB' if (k * 5 + i) % 3 == 0 else 'winA')
        m.panel((-X - .3, b, H + .02), (X + .3, b, H + .02), (X + .3, a + .3, zt), (-X - .3, a + .3, zt), 'roofmetal', (.66, .68, .67))
        if m.lod < 2:
            m.quad((X + .3, a + .3, zt - .2), (-X - .3, a + .3, zt - .2), (-X - .3, a + .3, zt), (X + .3, a + .3, zt), TEAM if i == 0 else 'steel', WHITE if i == 0 else (.5, .5, .5))
            m.quad((-X - .3, a + .3, zt - .2), (X + .3, a + .3, zt - .2), (X, a, zt - .2), (-X, a, zt - .2), 'steel', (.4, .4, .4))
        m.tri((X, b, H), (X, a, H), (X, a, zt - .05), 'corr', CT)
        m.tri((-X, a, H), (-X, b, H), (-X, a, zt - .05), 'corr', CT)
    # payandalar
    if m.lod < 2:
        for sx in (-1, 1):
            for i in range(nt + 1):
                y = min(max(Y1 - dy * i, Y0 + .25), Y1 - .25)
                m.box((sx * (X + .18), y, z), (.36, .45, H - .1), 'steel', (.42, .45, .43), skip='b')
        for x in (-11, -5.5, 0, 5.5, 11):
            m.box((x, Y0 - .18, z), (.45, .36, H - .1), 'steel', (.42, .45, .43), skip='b')
    # büyük kapı: çerçeve, açık kanatlar, iç mekân
    for sx in (-1, 1):
        m.box((sx * (D + .3), Y1 + .3, z), (.6, .7, 6.5), 'hazard' if m.lod == 0 else 'conc', WHITE if m.lod == 0 else (.8, .6, .2), skip='bt')
    m.box((0, Y1 + .75, 6.45), (30, .5, .5), 'steel', (.45, .48, .46), skip='')
    if m.lod < 2:
        m.plate((D + 4.4, Y1 + .5, 3.2), 7.4, 6.2, 'bigdoor', tint=(.55, .63, .56), t=.22)
        m.plate((-D - 4.4, Y1 + .5, 3.2), 7.4, 6.2, 'bigdoor', tint=(.55, .63, .56), t=.22)
        m.plate((-D + 1.7, Y1 + .16, 3.2), 3.6, 6.2, 'bigdoor', tint=(.50, .58, .51), t=.16)
    else:
        m.plate((D + 4.4, Y1 + .1, 3.2), 7.4, 6.2, 'bigdoor', tint=(.55, .63, .56))
        m.plate((-D - 4.4, Y1 + .1, 3.2), 7.4, 6.2, 'bigdoor', tint=(.55, .63, .56))
    ib = Y1 - 11.5  # iç oda
    if m.lod < 2:
        m.panel((D, ib, z), (-D, ib, z), (-D, ib, 6.4), (D, ib, 6.4), 'corr', (.52, .54, .52))
        m.panel((-D, ib, z), (-D, Y1, z), (-D, Y1, 6.4), (-D, ib, 6.4), 'corr', (.5, .52, .5), rot=False)
        m.panel((D, Y1, z), (D, ib, z), (D, ib, 6.4), (D, Y1, 6.4), 'corr', (.5, .52, .5))
        m.panel((-D, ib, 6.4), (-D, Y1, 6.4), (D, Y1, 6.4), (D, ib, 6.4), 'steel', (.3, .31, .32))
        for y in (ib + 2.5, ib + 6, ib + 9.5):
            m.box((0, y, 6.15), (12.5, .3, .25), 'steel', (.35, .36, .36), skip='t')
            for x in (-4, 0, 4):
                m.box((x, y, 6.03), (1.7, .22, .11), 'lamp_w', skip='t')
        m.box((0, ib + 4.3, 5.1), (13.6, .55, .6), 'paint', YELLOW, skip='')  # köprülü vinç
        m.box((1.6, ib + 4.3, 4.65), (1.2, .9, .5), 'paint', YELLOW, skip='')
        # montajdaki tank
        m.push(.8, ib + 5.2, z)
        m.box((0, 0, .5), (2.3, 6.4, .95), 'paint', GREEN, skip='b', taper=(1, .92))
        for sx in (-1, 1):
            m.box((sx * 1.45, 0, .1), (.6, 6.6, .95), 'rubber', skip='b', taper=(1, .86))
            for i in range(6 if m.lod == 0 else 0):
                m.cyl((sx * 1.74, -2.5 + i, .5), (sx * 1.8, -2.5 + i, .5), .4, n=8, reg='steel', tint=(.4, .45, .35), caps='t' if sx > 0 else 't')
        m.box((0, -.5, 1.45), (2.4, 3.1, .75), 'paint', GREEN, skip='b', taper=(.75, .8), ch=.05)
        m.cyl((0, 1.0, 1.85), (0, 4.6, 1.9), .1, n=8, reg='steel', tint=GREEN)
        m.pop()
        m.box((-6.1, ib + 3, z), (1.2, 5.5, 1.0), 'steel', BLUE, 'wood', WHITE)
        m.box((5.6, ib + .8, z), (2.4, .9, 2.4), 'paint', RED, ch=.04)
        m.drum(5.9, ib + 3, z, YELLOW)
    else:
        m.quad((D, Y1 - .4, z), (-D, Y1 - .4, z), (-D, Y1 - .4, 6.4), (D, Y1 - .4, 6.4), 'steel', (.12, .13, .13))
    m.plate((0, Y1 + 1.02, 7.35), 5.6, 1.2, 's_fabrika', t=.1)
    band(m, -X, Y0, X, Y1, H - .75, H - .35, TEAM, o=.06, only='krl', cap=False)
    # çatı bacaları + havalandırma
    for x, y in ((-11, 3.2), (11, 3.2), (-11, -4.2), (11, -4.2)):
        m.cyl((x, y, 7.6), (x, y, 9.7), .55, n=10, reg='pipe', capreg='fan')
    if m.lod < 2:
        m.pipe([(13.5, Y0 - .35, .1), (13.5, Y0 - .35, 8.6)], .32, 8)
        m.pipe([(12.4, Y0 - .3, .1), (12.4, Y0 - .3, 5), (4, Y0 - .3, 5), (4, Y0 - .3, .1)], .13, 6, tint=OCHRE)
        m.plate((-12.6, Y0, 1.3), 1.15, 2.3, 'door2', PI, t=.08)
        m.box((-8.4, Y0 - .35, z), (2.4, .6, 2.0), 'paint', (.42, .47, .42), side={'k': 'elec'})
        m.ac(9.2, Y0 - .6, z, 1.9, .9, 1.3, PI)
    if m.lod == 0:
        for sx in (-1, 1):
            m.cyl((sx * 8.4, 16.4, z), (sx * 8.4, 16.4, 1.2), .14, n=8, reg='hazard')
            m.plate((sx * 11.4, Y1 + .74, 5.2), 1.5, 1.5, 'num1' if sx > 0 else 'num2', t=.05)
            flood(m, sx * 5, Y1 + 1.1, 7.0)
        for x, y, t in ((14.6, 15.7, BLUE), (15.3, 15.3, BLUE), (15.2, 16.1, RED), (14.4, 16.5, GREEN)):
            m.drum(x, y, z, t)
        for x, y, zz in ((-14.4, 15.9, z), (-13.2, 15.7, z), (-14.0, 15.8, 1.12)):
            m.box((x, y, zz), (1.05, 1.05, 1.0), 'crate')
        m.ladder((X + .4, -12.5, z), 7.4, rz=-PI / 2)


def tank_v(m, x, y, z, r, h, tint=WHITE, ring=True, reg='panelwhite'):
    """Dikey silindir tank: kubbe, kuşak, merdiven."""
    m.cyl((x, y, z), (x, y, z + h), r, n=18, reg=reg, tint=tint, caps='')
    m.lathe((x, y, z + h), [(r, 0), (r * .72, r * .17), (r * .3, r * .26), (0, r * .28)], 18, reg, tint)
    if ring and m.lod < 2:
        m.cyl((x, y, z + h * .78), (x, y, z + h * .78 + .4), r + .03, n=18, reg=TEAM, caps='')
        m.cyl((x, y, z), (x, y, z + .25), r + .15, n=18, reg='conc2', capreg='conc2')


def industry(m):
    z = m.platform(37, 37)
    # ana bina: tuğla dolgulu, yüksek pencereli
    x0, x1, y0, y1, H = -16.4, 3.2, -15.6, 8.6, 7.4
    prism(m, [(x0 - .1, y0 - .1), (x1 + .1, y0 - .1), (x1 + .1, y1 + .1), (x0 - .1, y1 + .1)], [(x0 - .1, y0 - .1), (x1 + .1, y0 - .1), (x1 + .1, y1 + .1), (x0 - .1, y1 + .1)], z, 1.2, 'conc2', (.8, .8, .76))
    for f, n in (('k', 5), ('r', 6), ('f', 5), ('l', 6)):
        if m.lod < 2:
            sides(m, x0, y0, x1, y1, 1.2, H, n, n, 'brick', (.95, .92, .88), (.18, .22, .82, .86), only=f, inner=('winA', 'winB'), dep=.22, frames=0, skip={'f': (1, 2)})
        else:
            sides(m, x0, y0, x1, y1, 1.2, H, n, n, 'brick', (.62, .42, .34), WIN, only=f, l2='corrwin', skip={'f': (1, 2)})
    if m.lod < 2:  # betonarme kolon-kiriş
        for f, n, a, b in (('k', 5, (x0, y0), (x1, y0)), ('r', 6, (x1, y0), (x1, y1)), ('f', 5, (x1, y1), (x0, y1)), ('l', 6, (x0, y1), (x0, y0))):
            for i in range(n):
                p = V(*a) + (V(*b) - V(*a)) * i / n
                m.box((p[0], p[1], z), (.62, .62, H + .2 - z), 'conc', (.85, .85, .82), skip='bt')
        band(m, x0, y0, x1, y1, H - .5, H + .1, 'conc', (.85, .85, .82), .16, cap=False)
    band(m, x0, y0, x1, y1, H - .32, H - .06, TEAM, o=.19, cap=False)
    flatroof(m, x0, y0, x1, y1, H, wall='conc', tint=(.85, .85, .82))
    # fener çatı
    fx0, fx1, fy0, fy1 = -12.6, -.6, -13.2, 6.2
    n = 8
    for a, b in (((fx1, fy0), (fx1, fy1)), ((fx0, fy1), (fx0, fy0))):
        for i in range(n):
            f = lambda t: (a[0], a[1] + (b[1] - a[1]) * t)
            m.quad((*f(i / n), H), (*f((i + 1) / n), H), (*f((i + 1) / n), H + 1.7), (*f(i / n), H + 1.7), 'winB' if (i * 3) % 4 == 1 else 'winA')
    m.push(-6.6, -3.5, 0, rz=PI / 2)
    gable(m, fy0 + 3.5, -6.0, fy1 + 3.5, 6.0, H + 1.7, 1.9, .4, tint=(.62, .64, .64), wall='corr', wt=(.55, .6, .6))
    m.panel((fy1 + 3.5, -6, H), (fy1 + 3.5, 6, H), (fy1 + 3.5, 6, H + 1.7), (fy1 + 3.5, -6, H + 1.7), 'corr', (.55, .6, .6))
    m.panel((fy0 + 3.5, 6, H), (fy0 + 3.5, -6, H), (fy0 + 3.5, -6, H + 1.7), (fy0 + 3.5, 6, H + 1.7), 'corr', (.55, .6, .6))
    m.pop()
    # yükleme kapısı ve saçak
    dx = -4.65
    m.plate((dx, y1 + .02, 2.75), 7.0, 5.2, 'bigdoor', tint=(.45, .54, .62), t=.1)
    if m.lod < 2:
        m.box((dx, y1 + 1.5, 5.55), (8.4, 2.9, .22), 'roofmetal', (.62, .64, .64), skip='')
        band(m, dx - 4.2, y1, dx + 4.2, y1 + 2.95, 5.53, 5.8, TEAM, o=.02, only='rfl', cap=False)
        for sx in (-1, 1):
            m.beam((dx + sx * 4, y1, 7.0), (dx + sx * 4, y1 + 2.8, 5.75), .08, sides=3)
            m.box((dx + sx * 3.9, y1 + .35, z), (.45, .45, 1.2), 'hazard', skip='b')
    # bacalar
    for i, (x, y) in enumerate(((8.2, -12.4), (13.2, -12.4))):
        m.box((x, y, z), (3.6, 3.6, 1.6), 'conc', ch=.12)
        m.cyl((x, y, 1.6), (x, y, 10.4), 1.35, 1.02, 16, 'brick', (.95, .9, .86), caps='')
        m.cyl((x, y, 10.4), (x, y, 11.6), 1.02, .98, 16, 'panelwhite', (.86, .10, .07), caps='')
        m.cyl((x, y, 11.6), (x, y, 12.7), .98, .94, 16, 'panelwhite', caps='')
        m.cyl((x, y, 12.7), (x, y, 13.0), 1.14, 1.14, 16, 'conc', (.6, .6, .6), caps='', )
        m.cyl((x, y, 12.96), (x, y, 12.97), .95, .95, 16, 'black', capreg='black')
        if m.lod < 2:
            m.cyl((x, y, 5.8), (x, y, 6.05), 1.32, n=16, reg='steel', caps='t', tint=(.5, .5, .5))
            m.ladder((x, y + 1.32, 1.6), 11.2)
        m.empty('smoke' if i == 0 else 'smoke2', (x, y, 13.0))
    # baca kanalı
    m.box((5.4, -12.4, 3.0), (4.6, 1.3, 1.5), 'steel', (.72, .7, .66), skip='', ch=.05)
    # silolar + yatay tank
    for y in (-4.6, 1.2):
        tank_v(m, 12.6, y, z, 2.65, 7.6, (.93, .93, .9))
    if m.lod < 2:
        m.rail([(12.6 - 1.4, -4.6 + 2, 8.0), (12.6 - 1.4, 1.2 - 2, 8.0)], .9, 1.5)
        m.box((12.6, -1.7, 7.9), (1.2, 2.6, .1), 'grate', skip='')
        m.ladder((12.6 - 2.75, -4.6, z), 8.2, rz=PI / 2)
    for y in (8.6, 12.6):  # basınç tankları
        x = 9.8
        m.cyl((x - 3.8, y, 2.15), (x + 3.8, y, 2.15), 1.35, n=16, reg='panelwhite', tint=(.95, .95, .92), caps='tb' if m.lod == 2 else '')
        for sx in (-1, 1):
            if m.lod == 2:
                break
            m.push(x + sx * 3.8, y, 2.15, ry=sx * PI / 2)
            m.lathe((0, 0, 0), [(1.35, 0), (1.1, .5), (.6, .78), (0, .88)], 16, 'panelwhite', (.95, .95, .92))
            m.pop()
            m.box((x + sx * 2.5, y, z), (.7, 2.3, 1.1), 'conc', skip='b')
        if m.lod < 2:
            m.cyl((x - .3, y, 2.15), (x + .3, y, 2.15), 1.38, n=16, reg='paint', tint=RED, caps='')
            m.cyl((x + 1.4, y, 3.4), (x + 1.4, y, 3.85), .3, n=8, reg='steel')
    # boru köprüsü
    zz = 4.7
    if m.lod < 2:
        for x in (4.6, 9.4):
            for y in (5.6, 6.6):
                m.beam((x, y, z), (x, y, zz + 1.0), .18, tint=(.42, .45, .44), sides=4 if m.lod == 0 else 3)
            m.beam((x, 5.4, zz), (x, 6.8, zz), .18, tint=(.42, .45, .44), sides=3)
            m.beam((x, 5.4, zz + 1), (x, 6.8, zz + 1), .18, tint=(.42, .45, .44), sides=3)
        m.pipe([(3.2, 5.75, zz + .25), (10.4, 5.75, zz + .25), (10.4, 3.4, zz + .25)], .17, 8, tint=OCHRE)
        m.pipe([(3.2, 6.35, zz + .25), (8.6, 6.35, zz + .25), (8.6, 8.6, zz + .25), (8.6, 8.6, 3.4)], .17, 8)
        m.pipe([(3.2, 6.1, zz + 1.2), (14.9, 6.1, zz + 1.2), (14.9, 6.1, .3)], .12, 6, tint=(.4, .55, .42))
        m.pipe([(12.6, -4.6, 8.3), (12.6, -4.6, 9.4), (12.6, 1.2, 9.4), (12.6, 1.2, 8.3)], .16, 8, tint=OCHRE)
        m.pipe([(12.6, 1.2, 9.4), (2.2, 1.2, 9.4), (2.2, 1.2, 7.4)], .16, 8, tint=OCHRE)
    m.ac(-14.7, -10, H, 1.9, 2.6, 1.5)
    m.ac(-14.7, -5, H, 1.9, 2.6, 1.5)
    if m.lod < 2:
        m.plate((9.8, 14.02, 2.15), 2.4, .6, 's_yanici', t=.02)
        m.plate((-13.7, y1 + .05, 1.5), 1.2, 2.4, 'door', t=.06)
        m.box((x0 - .3, -4, z), (.6, 2.6, 2.1), 'paint', (.42, .47, .42), side={'l': 'elec'})
        m.box((-12.5, 14.0, z), (2.5, 6.1, 2.6), 'steel', BLUE, side={'l': 'contside', 'r': 'contside', 'f': 'contdoor', 'k': 'contdoor'})
    if m.lod == 0:
        m.rail([(5.4, 15.2, z), (15.2, 15.2, z), (15.2, 6.8, z)], 1.1, 2.4, YELLOW)
        for i in range(5):
            m.drum(-1.6 + (i % 3) * .66, 13.2 + (i // 3) * .7, z, (BLUE, BLUE, RED, GREEN, OCHRE)[i])
        for x, y, zz in ((-7.6, 13.6, z), (-6.4, 13.9, z), (-7.1, 13.7, 1.22)):
            m.box((x, y, zz), (1.1, 1.1, 1.1), 'crate')
        for x, y in ((8.2, -4.4), (8.2, 1.4)):
            m.cyl((x, y, z), (x, y, 1.1), .5, n=10, reg='steel', tint=(.3, .42, .5))
            m.pipe([(x, y, 1.0), (x + 1.8, y, 1.0)], .16, 6)


def oil(m):
    z = m.platform(17, 17)
    # pompa beygiri; salınan kiriş ayrı parça
    m.box((-1.6, .4, z), (3.0, 10.2, .42), 'conc', ch=.08)
    for x in (-2.4, -.8):
        m.beam((x, -4.4, .75), (x, 4.0, .75), .22, .4, 'paint', OCHRE)
    pz, py = 6.6, .6
    if m.lod < 2:  # samson direği
        for sx in (-1, 1):
            for dy in (-1, 1):
                m.beam((-1.6 + sx * 1.15, py + dy * 1.7, .9), (-1.6 + sx * .22, py + dy * .12, pz - .15), .26, .26, 'paint', OCHRE)
            m.beam((-1.6 + sx * .72, py - .95, 3.6), (-1.6 + sx * .72, py + .95, 3.6), .14, tint=OCHRE, reg='paint', sides=3)
        for dy in (-1, 1):
            m.beam((-1.6 - .9, py + dy * 1.25, 2.4), (-1.6 + .9, py + dy * 1.25, 2.4), .14, tint=OCHRE, reg='paint', sides=3)
    else:
        m.cyl((-1.6, py, .9), (-1.6, py, pz), 1.7, .3, 8, 'paint', OCHRE, caps='')
    m.box((-1.6, py, pz - .35), (.8, .7, .4), 'steel', DGREY, skip='')
    # motor, dişli kutusu, karşı ağırlık
    m.box((-1.6, -2.7, .95), (1.1, 1.5, 1.3), 'paint', (.2, .3, .36), ch=.08)
    m.box((-1.6, -4.3, .95), (1.0, 1.0, .85), 'steel', (.5, .5, .5), ch=.06, side={'k': 'fan'})
    for sx in (-1, 1):
        m.push(-1.6 + sx * .85, -2.7, 1.75, rx=.5)
        m.box((0, 0, -1.55), (.3, .75, 2.3), 'paint', DGREY, skip='', ch=.05)
        m.box((0, 0, -1.6), (.42, 1.5, 1.05), 'steel', (.38, .38, .38), skip='', ch=.08)
        m.pop()
    m.part('pump', (-1.6, py, pz))
    PT = (.62, .36, .10)
    m.box((-1.6, .1, pz), (.42, 7.6, .62), 'paint', PT, skip='', ch=.06)
    for sx in (-1, 1):  # biyel kolları
        m.beam((-1.6 + sx * .62, -3.4, pz + .1), (-1.6 + sx * .62, -3.0, 2.0), .15, .2, 'steel', (.5, .5, .5))
    m.beam((-2.5, -3.4, pz + .2), (-.7, -3.4, pz + .2), .22, reg='steel', tint=DGREY)
    # at başı: yay biçimli
    n = 6 if m.lod == 0 else 3 if m.lod == 1 else 2
    R = 4.1
    A = [(-.42 + .72 * i / n) for i in range(n + 1)]
    f = lambda a, r: (py + r * math.cos(a), pz + .3 + r * math.sin(a))
    for i in range(n):
        o0, o1, i0, i1 = f(A[i], R), f(A[i + 1], R), f(A[i], R - .85 + .2 * i / n), f(A[i + 1], R - .85 + .2 * (i + 1) / n)
        for sx in (-1, 1):
            x = -1.6 + sx * .3
            q = [(x, *i0), (x, *o0), (x, *o1), (x, *i1)]
            m.quad(*(q if sx > 0 else [q[1], q[0], q[3], q[2]]), 'paint', RED, (.1, .1 + .1 * i, .4, .2 + .1 * i))
        m.quad((-1.3, *o0), (-1.9, *o0), (-1.9, *o1), (-1.3, *o1), 'paint', RED, (.1, .1, .3, .3))
        m.quad((-1.9, *i0), (-1.3, *i0), (-1.3, *i1), (-1.9, *i1), 'paint', RED, (.1, .1, .3, .3))
    q = [f(A[-1], R - .65), f(A[-1], R)]
    m.quad((-1.9, *q[0]), (-1.3, *q[0]), (-1.3, *q[1]), (-1.9, *q[1]), 'paint', RED, (.1, .1, .3, .3))
    hy = py + R + .05
    if m.lod < 2:
        m.beam((-1.6, hy, pz - .6), (-1.6, hy, 2.3), .07, sides=3)
    m.part('body')
    # kuyu başı
    m.cyl((-1.6, hy, z), (-1.6, hy, 1.1), .42, n=10, reg='steel', tint=(.5, .5, .5))
    m.cyl((-1.6, hy, 1.1), (-1.6, hy, 2.3), .2, n=8, reg='paint', tint=RED)
    if m.lod < 2:
        m.cyl((-2.2, hy, 1.5), (-1.0, hy, 1.5), .15, n=8, reg='paint', tint=RED, caps='tb')
        m.cyl((-1.6, hy, 1.95), (-1.6, hy, 2.05), .36, n=10, reg='steel', caps='tb')
        m.pipe([(-1.0, hy, 1.5), (.9, hy, 1.5), (.9, hy, .6), (3.4, hy, .6), (3.4, 3.6, .6)], .11, 6, tint=(.6, .6, .58))
    # depo tankları
    tank_v(m, 3.9, 1.9, z, 1.95, 4.3, (.82, .84, .80))
    tank_v(m, 3.9, -2.6, z, 1.95, 4.3, (.82, .84, .80))
    if m.lod < 2:
        m.pipe([(3.9, 1.9, 4.9), (3.9, 1.9, 5.25), (3.9, -2.6, 5.25), (3.9, -2.6, 4.9)], .1, 6, tint=OCHRE)
        m.box((3.9, -.35, 4.35), (.9, 2.0, .08), 'grate', skip='')
        m.rail([(3.45, -1.2, 4.42), (3.45, .5, 4.42)], .9, 1.7)
        m.ladder((3.9 - 2.05, -.35 - 2.25, z), 4.5, rz=PI / 2)
        m.plate((5.88, 1.9, 2.2), 1.5, .4, 's_yanici', -PI / 2, t=.03)
    # alev bacası
    m.cyl((5.0, -5.4, z), (5.0, -5.4, 9.6), .16, .13, 8, 'steel', (.5, .5, .5), caps='')
    m.cyl((5.0, -5.4, 9.6), (5.0, -5.4, 10.3), .26, .2, 8, 'rust', caps='t', capreg='lamp_a')
    m.empty('smoke', (5.0, -5.4, 10.4))
    if m.lod < 2:
        m.pipe([(3.9, -2.6, .5), (3.9, -5.4, .5), (5.0, -5.4, .5)], .1, 6)
        for a in (0, 2.1, 4.2):
            m.cable((5.0, -5.4, 8), (5.0 + 1.6 * math.cos(a) - .4, -5.4 + 1.6 * math.sin(a) + .3, .2), 0, .02, 1)
        m.box((-4.7, -4.4, z), (1.2, .7, 1.9), 'paint', (.5, .54, .5), side={'f': 'elec', 'k': 'elec'}, ch=.04)
    if m.lod == 0:
        m.rail([(-3.6, 5.3, z), (-3.6, -5.2, z), (.5, -5.2, z)], 1.05, 2.1, YELLOW)
        m.rail([(.5, -5.2, z), (.5, 3.2, z)], 1.05, 2.1, YELLOW)
        for i, (x, y) in enumerate(((-4.8, 3.4), (-5.3, 2.8), (-4.7, 2.6))):
            m.drum(x, y, z, (OCHRE, BLUE, OCHRE)[i])
        m.lamp(-5.4, -.8, 5.5, -PI / 2)


def power(m):
    z = m.platform(17, 17)
    x0, x1, y0, y1, H = -6.9, .3, -6.8, 6.6, 5.2
    CT = (.52, .60, .66)
    sides(m, x0, y0, x1, y1, z, 1.2, 2, 3, 'conc2', (.8, .8, .77), None)
    sides(m, x0, y0, x1, y1, 1.2, H, 2, 4, 'corr', CT, (.12, .50, .88, .84), only='l', inner=('winA', 'winB'), dep=.12, frames=0, sill=False, l2='corrwin')
    sides(m, x0, y0, x1, y1, 1.2, H, 2, 4, 'corr', CT, None, only='krf')
    flatroof(m, x0, y0, x1, y1, H, .3, .2, 'roofmetal', 'steel', (.5, .54, .56), (.75, .76, .76))
    band(m, x0, y0, x1, y1, H - .5, H - .15, TEAM, o=.08, cap=False)
    m.plate((-3.3, y1, 2.0), 3.6, 3.7, 'bigdoor', tint=(.55, .6, .62), t=.12)
    m.plate((-6.1, y1, 1.25), 1.1, 2.2, 'door', t=.08)
    # hava girişi + egzoz bacası
    m.box((-3.3, 3.7, H), (4.8, 3.6, 2.3), 'paint', (.72, .74, .74), side={'f': 'louver', 'l': 'louver', 'r': 'louver'}, ch=.08)
    m.box((-3.3, -.4, H), (2.0, 4.6, 1.2), 'steel', (.75, .75, .75), ch=.06)
    m.box((-3.3, -4.3, H), (3.0, 3.0, 1.7), 'steel', (.7, .7, .7), ch=.06, taper=(.8, .8))
    m.cyl((-3.3, -4.3, 6.8), (-3.3, -4.3, 10.9), 1.02, .95, 16, 'panelwhite', (.88, .88, .86), caps='')
    m.cyl((-3.3, -4.3, 9.4), (-3.3, -4.3, 10.1), 1.04, 1.03, 16, 'panelwhite', (.86, .10, .07), caps='')
    m.cyl((-3.3, -4.3, 10.86), (-3.3, -4.3, 10.87), .95, n=16, reg='black', capreg='black')
    m.empty('smoke', (-3.3, -4.3, 10.95))
    if m.lod < 2:
        m.cyl((-3.3, -4.3, 8.2), (-3.3, -4.3, 8.3), 1.55, n=16, reg='steel', caps='tb', capreg='grate')
        m.ladder((-3.3, -3.3, 6.9), 1.4)
        m.ladder((x0 - .15, -5.6, z), 5.6, rz=PI / 2)
        m.pipe([(x1 + .2, -5.9, .3), (x1 + .2, -5.9, 4.2), (x1 + .2, 1.2, 4.2), (x1 + .2, 1.2, .3)], .15, 8, tint=OCHRE)
    # trafolar
    for i, y in enumerate((-4.4, .1)):
        m.push(4.2, y, z)
        m.box((0, 0, 0), (4.4, 3.4, .3), 'conc', ch=.05)
        m.box((0, 0, .3), (2.3, 1.7, 2.0), 'paint', (.42, .50, .46), ch=.07)
        for sx in (-1, 1):
            if m.lod == 0:
                for k in range(6):
                    m.box((sx * 1.55, -.7 + k * .28, .5), (.62, .09, 1.6), 'paint', (.46, .54, .50), skip='b')
            else:
                m.box((sx * 1.5, 0, .5), (.7, 1.6, 1.6), 'louver', (.8, .9, .85), skip='b')
        m.cyl((-1.0, .55, 2.75), (1.0, .55, 2.75), .27, n=10, reg='paint', tint=(.46, .54, .50), caps='tb')
        for x in (-.7, 0, .7):
            insulator(m, x, -.35, 2.3, .85)
        m.plate((0, .86, 1.3), .9, .9, 'elec', t=.03)
        m.pop()
    # şalt portalı + kablolar
    PX, PZ = (2.0, 6.5), 6.2
    for x in PX:
        m.truss((x, 5.6, z), (x, 5.6, PZ + .5), .5, 5 if m.lod == 0 else 2, .07, (.62, .64, .64), 'steel')
    m.truss((PX[0], 5.6, PZ), (PX[1], 5.6, PZ), .5, 5 if m.lod == 0 else 2, .07, (.62, .64, .64), 'steel')
    for i, x in enumerate((2.9, 4.25, 5.6)):
        insulator(m, x, 5.6, PZ - 1.05, .8, .11)
        if m.lod < 2:
            m.cable((x, 5.6, PZ - 1.05), (4.2 + (i - 1) * .7, -.25, 3.27), .35, .025, 5)
            m.cable((4.2 + (i - 1) * .7, -.25, 3.27), (4.2 + (i - 1) * .7, -4.75, 3.27), .25, .025, 4)
        if m.lod == 0:
            m.cable((x, 5.6, PZ - 1.05), (x1, 4.6 - i * .5, 4.6), .5, .025, 5)
    if m.lod < 2:
        m.rail([(1.4, 6.9, z), (6.9, 6.9, z), (6.9, -6.9, z), (1.4, -6.9, z)], 1.9, 2.3, (.6, .62, .6))
        if m.lod == 0:
            m.rail([(1.4, 6.9, z), (6.9, 6.9, z), (6.9, -6.9, z), (1.4, -6.9, z)], 1.45, 9, (.6, .62, .6), mid=True)
        m.plate((4.2, 6.93, 1.35), 1.7, .45, 's_tehlike', t=.04)
        m.plate((6.93, -2.0, 1.35), 1.7, .45, 's_tehlike', -PI / 2, t=.04)
    if m.lod == 0:
        for i, (x, y) in enumerate(((1.3, 3.0), (1.3, 3.75), (1.95, 3.35))):
            m.drum(x, y, z, (GREEN, OCHRE, GREEN)[i])
        flood(m, .3, 5.0, 5.7, -PI / 2)


def port(m):
    z = m.platform(37, 37)
    ye = 19.55  # rıhtım ön kenarı
    # rıhtım uzantısı ve su altına inen duvar
    n = 8 if m.lod < 2 else 3
    for i in range(n):
        a, b = 18.5 - 37 * i / n, 18.5 - 37 * (i + 1) / n
        m.quad((a, ye, -5.2), (b, ye, -5.2), (b, ye, -.55), (a, ye, -.55), 'conc2', (.62, .62, .56))
        m.quad((a, ye, -.55), (b, ye, -.55), (b, ye, z), (a, ye, z), 'conc', WHITE, (0, .1, 1, .25))
        m.quad((b, 18.2, z + .004), (a, 18.2, z + .004), (a, ye - .55, z + .004), (b, ye - .55, z + .004), 'slab', WHITE, (0, .02, .5, .15))
        m.quad((b, ye - .55, z + .004), (a, ye - .55, z + .004), (a, ye, z + .004), (b, ye, z + .004), 'hazard')
    for x, s in ((-18.5, -1), (18.5, 1)):
        q = [(x, ye, -5.2), (x, 18, -5.2), (x, 18, z), (x, ye, z)]
        m.quad(*(q if s < 0 else [q[1], q[0], q[3], q[2]]), 'conc2', (.7, .7, .66))
    if m.lod < 2:
        for i in range(7):  # lastik usturmaça
            x = -15.6 + 5.2 * i
            m.cyl((x, ye + .22, -1.9), (x, ye + .22, -.1), .32, n=8, reg='rubber', caps='tb')
            m.box((x, ye + .03, -2.1), (.5, .08, 2.3), 'steel', DGREY, skip='k')
        for x in (-13, -4.4, 4.4, 13):  # baba
            m.cyl((x, 19.0, z), (x, 19.0, z + .45), .22, .17, 8, 'paint', YELLOW, caps='')
            m.cyl((x, 19.0, z + .45), (x, 19.0, z + .62), .32, .28, 8, 'paint', YELLOW)
    # depo
    X, Y0, Y1, H = 16.4, -16.4, -2.6, 5.9
    CT = (.38, .50, .60)
    sides(m, -X, Y0, X, Y1, z, 1.1, 8, 3, 'conc2', (.8, .8, .77), None)
    sides(m, -X, Y0, X, Y1, 1.1, H, 8, 3, 'corr', CT, (.10, .56, .90, .86), only='krl', inner=('winA', 'winB'), dep=.12, frames=0, sill=False, l2='corrwin')
    sides(m, -X, Y0, X, Y1, 1.1, H, 8, 3, 'corr', CT, None, only='f')
    gable(m, -X, Y0, X, Y1, H, 2.5, .55, tint=(.60, .62, .62), wall='corr', wt=CT)
    band(m, -X, Y0, X, Y1, H - .62, H - .2, TEAM, o=.06, cap=False)
    for i, x in enumerate((-10.6, 0, 10.6)):
        m.plate((x, Y1, 2.45), 6.4, 4.5, 'bigdoor', tint=(.80, .82, .80), t=.12)
        if m.lod < 2:
            m.box((x, Y1 + .9, 4.85), (7.2, 1.7, .14), 'roofmetal', (.60, .62, .62), skip='')
            for sx in (-1, 1):
                m.box((x + sx * 3.55, Y1 + .3, z), (.36, .36, 1.1), 'hazard', skip='b')
    m.plate((0, Y1 + 1.72, 5.45), 4.6, 1.0, 's_liman', t=.1)
    if m.lod < 2:
        for x in (-8, 0, 8):
            m.cyl((x, -9.5, 8.2), (x, -9.5, 8.9), .5, n=10, reg='pipe', capreg='fan')
        for x in (-5.3, 5.3):
            m.plate((x, Y1, 1.2), 1.1, 2.2, 'door', t=.08)
    # vinç: portal ayaklar sabit, üst yapı döner (crane)
    cx, cy, cz = 8.4, 10.4, 4.0
    for sx in (-1, 1):
        for sy in (-1, 1):
            m.box((cx + sx * 2.3, cy + sy * 2.3, z), (.55, .55, cz - .4 - z), 'paint', YELLOW, skip='bt')
            if m.lod < 2:
                m.box((cx + sx * 2.3, cy + sy * 2.3, z), (.8, 1.3, .55), 'paint', DGREY, ch=.05)
        m.box((cx + sx * 2.3, cy, 1.5), (.3, 4.4, .35), 'paint', YELLOW, skip='')
        if m.lod < 2:
            m.beam((cx + sx * 2.3, cy - 2.2, 1.9), (cx + sx * 2.3, cy + 2.2, 3.5), .16, tint=YELLOW, reg='paint', sides=3)
            m.panel((cx + sx * 2.3 - .15, -1.0, z + .02), (cx + sx * 2.3 + .15, -1.0, z + .02), (cx + sx * 2.3 + .15, 18.8, z + .02), (cx + sx * 2.3 - .15, 18.8, z + .02), 'steel', (.4, .38, .36))
    m.box((cx, cy, cz - .45), (5.3, 5.3, .45), 'paint', YELLOW, 'grate', WHITE, skip='', ch=.05)
    m.rail([(cx - 2.6, cy - 2.6, cz), (cx + 2.6, cy - 2.6, cz), (cx + 2.6, cy + 2.6, cz), (cx - 2.6, cy + 2.6, cz), (cx - 2.6, cy - 2.6, cz)], .9, 2.6)
    m.ladder((cx - 2.9, cy, z), 3.9, rz=PI / 2)
    m.part('crane', (cx, cy, cz))
    m.cyl((cx, cy, cz), (cx, cy, cz + .5), 1.25, n=14, reg='steel', tint=(.4, .4, .4), caps='')
    m.box((cx, cy - .6, cz + .5), (2.5, 4.4, 1.9), 'paint', YELLOW, ch=.1, side={'l': 'louver', 'r': 'louver'} if m.lod else None)
    m.box((cx, cy - 3.0, cz + .55), (2.7, 1.0, 1.7), 'conc', (.6, .6, .6), ch=.1, skip='')
    m.box((cx + 1.75, cy + 1.2, cz + .55), (1.15, 1.6, 1.8), 'paint', (.85, .85, .82), ch=.06, side={'f': 'glass', 'r': 'glass', 'l': 'glass'})
    jx, jz = cy + 1.5, cz + 1.0
    tip = (cx, cy + 8.4, 9.75)
    m.truss((cx, jx, jz), tip, 1.0, 8 if m.lod == 0 else 3, .1, YELLOW, w1=.4)
    m.beam((cx - .5, cy - .9, cz + 2.4), (cx, cy - 1.5, 9.0), .16, tint=YELLOW, reg='paint')
    m.beam((cx + .5, cy - .9, cz + 2.4), (cx, cy - 1.5, 9.0), .16, tint=YELLOW, reg='paint')
    if m.lod < 2:
        m.cable((cx, cy - 1.5, 9.0), tip, 0, .03, 1)
        m.cable((cx, cy - 1.5, 9.0), (cx, cy - 3.0, cz + 2.2), 0, .03, 1)
        m.cable(tip, (tip[0], tip[1], 5.2), 0, .03, 1)
        m.box((tip[0], tip[1], 4.6), (.45, .3, .65), 'hazard', skip='')
        m.box((tip[0], tip[1], tip[2]), (.18, .18, .2), 'lamp_r', skip='')
    m.part('body')
    # konteyner yığını
    for x, y, zz, t in ((-13.4, 8.4, z, RED), (-10.7, 8.4, z, BLUE), (-13.4, 8.4, z + 2.62, OCHRE), (-13.4, 14.9, z, GREEN), (-10.7, 14.9, z, (.7, .7, .68))):
        m.box((x, y, zz), (2.5, 6.1, 2.6), 'steel', t, side={'l': 'contside', 'r': 'contside', 'f': 'contdoor', 'k': 'contdoor'}, top='corr', skip='b')
    if m.lod < 2:
        # forklift
        m.push(-3.2, 6.0, z, rz=.5)
        m.box((0, 0, .35), (1.2, 2.0, .9), 'paint', YELLOW, ch=.1)
        m.box((0, -.7, 1.25), (1.1, .6, .4), 'paint', DGREY)
        for sx in (-1, 1):
            m.beam((sx * .5, -.8, 1.2), (sx * .5, -.7, 2.2), .07, tint=DGREY, sides=3)
            m.beam((sx * .35, 1.15, .1), (sx * .35, 1.15, 2.6), .1, tint=(.4, .4, .4), sides=3)
            m.box((sx * .3, 1.75, .12), (.13, 1.2, .06), 'steel', DGREY, skip='')
            for y in (-.65, .65):
                m.cyl((sx * .45, y, .32), (sx * .66, y, .32), .32, n=8, reg='rubber')
        m.box((0, -.1, 2.2), (1.15, 1.4, .08), 'paint', YELLOW, skip='')
        m.pop()
    if m.lod == 0:
        m.lamp(-17.2, 1.5, 7.5, 0)
        m.lamp(17.2, 1.5, 7.5, 0)
        for x, y, zz in ((-5.8, 14.8, z), (-4.5, 14.6, z), (-5.2, 14.7, z + 1.2)):
            m.box((x, y, zz), (1.2, 1.2, 1.2), 'crate')
        for i in range(4):
            m.drum(1.2 + (i % 2) * .65, 15.6 + (i // 2) * .65, z, (BLUE, RED, BLUE, OCHRE)[i])
        m.plate((X, -9.5, 3.0), 3.0, .75, 's_askeri', -PI / 2, t=.05)


def bunker(m):
    z = m.platform(17, 17)
    CT = (.80, .80, .72)
    # toprak set + pahlı beton gövde
    prism(m, octo(5.5, 5.5, 1.9), octo(5.0, 5.0, 1.8), z, .8, 'gravel', (.95, .88, .72))
    prism(m, octo(5.0, 5.0, 1.8), octo(5.0, 5.0, 1.8), .8, .82, 'gravel', (.9, .85, .7), 'gravel', (.95, .88, .72)) if False else None
    prism(m, octo(5.05, 5.05, 1.8), octo(4.55, 4.55, 1.7), .78, 1.95, 'conc', CT)
    prism(m, octo(4.8, 4.8, 1.75), octo(4.8, 4.8, 1.75), 1.95, 2.25, 'conc', (.72, .72, .66))
    prism(m, octo(4.8, 4.8, 1.75), octo(4.3, 4.3, 1.6), 2.25, 2.4, 'conc', CT, 'conc2', CT)
    # mazgallar
    for rz, w in ((0, 3.4), (PI / 2, 2.6), (-PI / 2, 2.6)) + ((PI / 4, 1.5), (-PI / 4, 1.5)):
        m.push(0, 0, 0, rz=rz)
        yy = 4.78 if abs(abs(rz) - PI / 4) > .1 else 5.55
        h, d = .42, .35
        m.box((0, yy + .02, 1.62), (w + .5, .55, .16), 'conc', (.9, .9, .82), skip='bk' if m.lod else 'k')
        m.box((0, yy + .02, 1.08), (w + .5, .45, .12), 'conc', (.9, .9, .82), skip='k')
        m.quad((w / 2, yy + .06, 1.2), (-w / 2, yy + .06, 1.2), (-w / 2, yy + .06, 1.62), (w / 2, yy + .06, 1.62), 'black')
        if m.lod < 2:
            for sx in (-1, 1):
                m.box((sx * (w / 2 + .12), yy + .02, 1.2), (.25, .5, .42), 'conc', (.9, .9, .82), skip='bt')
            if rz == 0:
                for x in (-.9, .9):
                    m.beam((x, yy - .1, 1.4), (x, yy + 1.0, 1.42), .07, tint=DGREY)
        m.pop()
    # arka giriş
    m.box((0, -4.7, z), (2.6, 1.6, 2.1), 'conc', CT, skip='b', ch=.1)
    m.plate((0, -5.5, 1.15), 1.1, 2.0, 'door', PI, t=.06)
    if m.lod < 2:
        for sx in (-1, 1):
            m.bagline((sx * 1.7, -5.4), (sx * 3.4, -5.4), 4, z)
        m.plate((0, -5.52, 2.33), 1.3, .3, 's_askeri', PI, t=.05) if m.lod == 0 else None
        for x, y in ((-2.6, -2.4), (2.6, -2.4)):
            m.cyl((x, y, 2.35), (x, y, 2.85), .16, n=8, reg='steel', tint=(.4, .44, .36), caps='')
            m.cyl((x, y, 2.85), (x, y, 3.02), .3, .12, 8, 'steel', (.4, .44, .36))
        whip(m, -3.4, 1.0, 2.35, 1.6)
        # kamuflaj ağı: sol yan
        ny = 4 if m.lod == 0 else 2
        S = [(-6.9, .14), (-6.0, 1.35), (-4.95, 2.42), (-3.1, 2.62)]
        g = lambda k, j: (S[k][0] + .22 * math.sin(j * 2.3 + k), -3.4 + 6.2 * j / ny, S[k][1] + .12 * math.sin(j * 1.9 + k * 1.3) * (0 < k) + .05)
        for j in range(ny):
            for k in range(3):
                a, b, c, d = g(k, j + 1), g(k, j), g(k + 1, j), g(k + 1, j + 1)
                m.quad(a, b, c, d, 'camo', WHITE, (.05 + .3 * k, .2 * j, .3 + .3 * k, .2 * j + .2))
                m.quad(b, a, d, c, 'camo', (.4, .4, .4), (.05 + .3 * k, .2 * j, .3 + .3 * k, .2 * j + .2))
        for y in (-3.3, -.3, 2.7):
            m.beam((-6.75, y, .1), (-5.9, y, 1.5), .07, tint=GREEN, sides=3)
    for a, b in (((-3.5, 5.15), (-.9, 5.75)), ((.9, 5.75), (3.5, 5.15))):
        m.bagline(a, b, 3, z)
    band(m, -1.3, -5.5, 1.3, -3.9, 1.95, 2.12, TEAM, o=.02, only='krl', cap=False)
    # döner kule
    tz = 2.38
    m.part('turret', (0, .3, tz))
    m.push(0, .3, tz)
    m.cyl((0, 0, 0), (0, 0, .16), 1.55, n=18, reg='steel', tint=(.35, .38, .32), capreg=None)
    m.lathe((0, 0, .16), [(1.32, 0), (1.28, .55), (1.0, .95), (.5, 1.16), (0, 1.2)], 18, 'paint', GREEN)
    m.box((0, 1.05, .12), (1.15, .75, .62), 'paint', GREEN, ch=.06, taper=(.85, .8))
    m.cyl((-.5, -.35, 1.05), (-.5, -.35, 1.25), .32, n=10, reg='steel', tint=(.3, .36, .24))
    if m.lod < 2:
        for a in (.7, -.7):
            m.push(0, 0, 0, rz=a)
            m.box((0, 1.12, .55), (.34, .14, .13), 'glass', skip='k')
            m.pop()
        m.cyl((0, 0, .5), (0, 0, .64), 1.315, 1.29, 18, TEAM, caps='')
    m.pop()
    m.part('barrel', (0, 1.55, 2.72), 'turret')
    m.push(0, 1.55, 2.72)
    m.box((0, 0, -.16), (.75, .45, .34), 'steel', (.3, .33, .28), skip='', ch=.04)
    for x in (-.17, .17):
        m.cyl((x, .1, 0), (x, 1.05, 0), .065, n=8, reg='steel', tint=(.24, .25, .25), caps='')
        m.cyl((x, .9, 0), (x, 1.75, 0), .038, n=6, reg='steel', tint=(.2, .2, .21), caps='t', capreg='black')
        if m.lod == 0:
            m.cyl((x, 1.62, 0), (x, 1.82, 0), .058, n=8, reg='steel', tint=(.2, .2, .21), caps='t', capreg='black')
    m.pop()
    m.empty('muzzle', (0, 3.4, 2.72), 'barrel')
    m.part('body')


def coastgun(m):
    z = m.platform(17, 17)
    n = 20 if m.lod == 0 else 12 if m.lod == 1 else 8
    # dairesel siper: arkada açıklık
    gap = .42
    a0, a1 = -PI / 2 + gap, 1.5 * PI - gap
    prof = [(5.5, z), (5.2, 1.35), (5.05, 1.55), (4.35, 1.55), (4.2, 1.35), (4.2, z)]
    if m.lod == 2:
        prof = [(5.5, z), (5.1, 1.55), (4.3, 1.55), (4.2, z)]
    for i in range(n):
        a, b = a0 + (a1 - a0) * i / n, a0 + (a1 - a0) * (i + 1) / n
        for k in range(len(prof) - 1):
            (r0, z0), (r1, z1) = prof[k], prof[k + 1]
            P = lambda r, q, zz: (r * math.cos(q), r * math.sin(q), zz)
            m.quad(P(r0, a, z0), P(r0, b, z0), P(r1, b, z1), P(r1, a, z1), 'conc', (.84, .84, .78), ((i % 3) / 3, .05 + .16 * k, (i % 3 + 1) / 3, .05 + .16 * k + (.3 if k in (0, len(prof) - 2) else .1)))
    for a, s in ((a0, 1), (a1, -1)):
        q = [(r * math.cos(a), r * math.sin(a), h) for r, h in ((4.2, z), (5.5, z), (5.1, 1.55), (4.3, 1.55))]
        m.quad(*(q if s > 0 else [q[1], q[0], q[3], q[2]]), 'conc', (.84, .84, .78), (.1, .1, .4, .5))
    if m.lod < 2:
        m.cyl((0, 0, z), (0, 0, z + .06), 4.15, n=24, reg='steel', tint=(.5, .5, .48), capreg='conc2', tctint=(.85, .85, .8), caps='t')
        for k in range(8 if m.lod == 0 else 0):  # mühimmat nişleri
            a = a0 + .35 + (a1 - a0 - .7) * k / 7
            m.push(4.2 * math.cos(a), 4.2 * math.sin(a), 0, rz=a + PI / 2)
            m.quad((.45, .03, .35), (-.45, .03, .35), (-.45, .03, 1.15), (.45, .03, 1.15), 'black')
            for x in (-.24, 0, .24):
                m.cyl((x, .1, .36), (x, .1, .95), .08, .05, 6, 'paint', OCHRE, caps='')
            m.pop()
    for (a, b) in (((-4.0, 4.35), (-1.7, 5.45)), ((1.7, 5.45), (4.0, 4.35))):
        m.bagline(a, b, 2, 1.55 if False else z)
    # kaide
    m.cyl((0, 0, z), (0, 0, 1.55), 1.75, 1.45, 18, 'conc', (.8, .8, .75), caps='')
    m.cyl((0, 0, 1.55), (0, 0, 1.8), 1.95, n=20, reg='steel', tint=(.4, .42, .42))
    m.part('turret', (0, 0, 1.8))
    TT = (.44, .49, .50)
    # taret kabini: eğik zırh
    zb, zt = 1.8, 4.65
    bot, top = octo(1.95, 2.35, .7), [(x * .78, y * .72 - .25) for x, y in octo(1.95, 2.35, .7)]
    prism(m, bot, [(x * 1.0, y * 1.0) for x, y in bot], zb, zb + .9, 'paint', TT)
    prism(m, bot, top, zb + .9, zt, 'paint', TT, 'paint', TT)
    m.box((0, 2.1, 2.75), (.95, .7, 1.5), 'paint', (.36, .40, .41), ch=.06, skip='bk', taper=(.9, .7))
    if m.lod < 2:
        m.plate((0, -2.35, 2.32), .8, .95, 'door', PI, t=.05)
        m.cyl((-.7, -.6, zt), (-.7, -.6, zt + .28), .38, n=10, reg='steel', tint=TT)
        m.box((.8, .1, zt - .02), (.45, .55, .36), 'paint', TT, ch=.04, side={'f': 'glass'})
        for sx in (-1, 1):
            m.plate((sx * 1.97, -.2, 2.3), .95, .5, 'louver', -sx * PI / 2, t=.04)
            m.rail([(sx * 2.15, -1.2, 2.7), (sx * 2.15, 1.2, 2.7)], .02, 2.4, mid=False)
        whip(m, 1.2, -1.3, 4.4, .6)
        m.ladder((-2.02, -1.0, 1.9), 1.1, rz=PI / 2)
        m.cyl((-1.55, -1.2, 3.9), (1.55, -1.2, 3.9), .18, n=8, reg='paint', tint=TT, caps='tb')
    b2 = [(x * 1.012, y * 1.012) for x, y in bot]
    prism(m, b2, b2, 2.5, 2.68, TEAM)
    m.part('barrel', (0, 1.9, 3.5), 'turret')
    m.push(0, 1.9, 3.5)
    BT = (.40, .44, .45)
    m.cyl((0, -.2, 0), (0, 1.5, 0), .34, .28, 14, 'paint', BT, caps='tb')
    m.cyl((0, 1.4, 0), (0, 3.2, 0), .21, .19, 12, 'paint', BT, caps='t')
    m.cyl((0, 3.2, 0), (0, 6.2, 0), .15, .12, 12, 'paint', BT, caps='')
    if m.lod < 2:
        m.cyl((0, 3.9, 0), (0, 4.5, 0), .21, .21, 10, 'paint', BT, caps='tb')
        for sx in (-1, 1):
            m.cyl((sx * .24, .2, .3), (sx * .24, 1.9, .3), .09, n=8, reg='steel', tint=(.6, .6, .6))
    m.cyl((0, 6.1, 0), (0, 6.65, 0), .2, .2, 12, 'steel', (.3, .31, .32), caps='tb')
    m.cyl((0, 6.655, 0), (0, 6.66, 0), .1, n=10, reg='black', capreg='black')
    m.pop()
    m.empty('muzzle', (0, 8.6, 3.5), 'barrel')
    m.part('body')
    # arkada mühimmat
    if m.lod < 2:
        m.box((-3.0, -6.6, z), (1.9, 1.0, .55), 'crate', side=None)
        m.box((-2.8, -6.6, z + .55), (1.5, .8, .5), 'crate')
        m.box((3.2, -6.5, z), (2.2, 1.4, 1.5), 'conc', (.8, .8, .75), ch=.08, side={'k': 'conc'})
        m.plate((3.2, -7.2, .85), 1.0, 1.2, 'door2', PI, t=.05)
    if m.lod == 0:
        for i in range(5):
            m.cyl((-.9 + i * .26, -6.2, z), (-.9 + i * .26, -6.2, z + .75), .09, .04, 8, 'paint', OCHRE)
        m.plate((3.2, -7.2, 1.62), 1.4, .34, 's_yanici', PI, t=.05)


def satellite(m):
    z = m.platform(37, 37)
    X, Y0, Y1, H = 16.4, -16.4, -5.2, 5.2
    WT = (.92, .94, .96)
    prism(m, [(-X - .3, Y0 - .3), (X + .3, Y0 - .3), (X + .3, Y1 + .3), (-X - .3, Y1 + .3)], [(-X, Y0), (X, Y0), (X, Y1), (-X, Y1)], z, .9, 'conc2', (.7, .72, .74))
    sides(m, -X, Y0, X, Y1, .9, H, 8, 3, 'conc', WT, WIN, skip={'f': (3, 4), 'l': (1,), 'r': (1,)})
    flatroof(m, -X, Y0, X, Y1, H, tint=WT)
    band(m, -X, Y0, X, Y1, H - .75, H - .35, TEAM, o=.05, cap=False)
    m.box((0, Y1 + .55, z), (8.2, 1.9, 3.7), 'panelwhite', NAVY, 'roofbit', WHITE, ch=.1, skip='bk')
    m.plate((0, Y1 + 1.5, 1.75), 4.8, 2.9, 'glasslit', t=.05)
    for x in (-.62, .62):
        m.plate((x, Y1 + 1.55, 1.4), 1.15, 2.4, 'door', t=.06)
    m.plate((0, Y1 + 1.5, 3.35), 4.8, .75, 's_uydu', t=.12)
    # büyük çanak: kaide sabit, `radar` döner
    cx, cy, pz = 0, 6.4, 3.6
    prism(m, [(x + cx, y + cy) for x, y in octo(4.3, 4.3, 1.3)], [(x + cx, y + cy) for x, y in octo(4.0, 4.0, 1.2)], z, 1.0, 'conc', WHITE, 'conc2')
    m.cyl((cx, cy, 1.0), (cx, cy, pz), 2.05, 1.6, 20, 'panelwhite', caps='')
    m.cyl((cx, cy, pz - .25), (cx, cy, pz), 2.0, n=20, reg='steel', caps='tb', capreg='grate')
    if m.lod < 2:
        m.plate((cx, cy + 1.95, 2.0), 1.0, 1.9, 'door', t=.12)
        m.stairs((cx, cy + 5.2, z), 1.3, .88, 1.1, 4, PI)
        m.rail([(cx - 3.8, cy + 3.8, 1.0), (cx - .8, cy + 3.8, 1.0)], 1, 1.5)
        m.rail([(cx + .8, cy + 3.8, 1.0), (cx + 3.8, cy + 3.8, 1.0)], 1, 1.5)
        m.pipe([(cx - 1.2, cy - 1.2, 1.2), (cx - 1.2, Y1 + .4, 1.2)], .22, 8, tint=(.5, .55, .58))
        m.pipe([(cx - 1.65, cy - .9, 1.2), (cx - 1.65, Y1 + .4, 1.2)], .16, 8, tint=OCHRE)
    m.part('radar', (cx, cy, pz))
    m.push(cx, cy, pz)
    m.cyl((0, 0, 0), (0, 0, .5), 1.7, n=20, reg='steel', tint=(.55, .58, .6))
    for sx in (-1, 1):
        m.box((sx * 1.55, -.35, .5), (.6, 2.2, 3.3), 'panelwhite', (.85, .87, .88), ch=.1, taper=(1, .5), skip='b')
    m.box((0, -.4, .5), (2.4, 1.6, 1.1), 'paint', (.5, .55, .58), ch=.08, side={'k': 'louver'})
    m.cyl((-1.95, -.35, 3.4), (1.95, -.35, 3.4), .38, n=12, reg='steel', tint=(.5, .52, .54), caps='tb')
    m.push(0, -.35, 3.4, rx=-.86)  # yükseliş ~41 derece
    R, dp = 5.7, 1.65
    pr = [(R * math.sqrt(t), dp * t) for t in ((0, .04, .16, .36, .64, 1) if m.lod == 0 else (0, .1, .4, 1) if m.lod == 1 else (0, .3, 1))]
    b0 = 1.0
    ns = 30 if m.lod == 0 else 26
    m.lathe((0, 0, b0), pr, ns, 'panelwhite', (.93, .94, .95))          # arka yüz
    m.lathe((0, 0, b0 + .1), pr[::-1], ns, 'panelwhite', (.98, .98, .97))  # iç yüz
    m.lathe((0, 0, b0), [(R, dp - .02), (R + .06, dp + .05), (R, dp + .12)], ns, TEAM if False else 'steel', (.6, .62, .64))
    m.box((0, 0, -.4), (2.6, 1.5, 1.5), 'panelwhite', (.8, .82, .84), ch=.1, skip='')
    if m.lod < 2:
        k = 12 if m.lod == 0 else 6
        for i in range(k):  # arka kaburgalar
            a = 2 * PI * i / k
            c, s = math.cos(a), math.sin(a)
            q = [(c * R * t, s * R * t, b0 + dp * t * t - .16) for t in ((.16, .5, .84) if m.lod == 0 else (.2, .8))]
            q = [(x, y, h - (.12 if m.lod else 0)) for x, y, h in q]
            for p0, p1 in zip(q[:-1], q[1:]):
                m.beam(p0, p1, .12, .2, 'steel', (.6, .63, .65), sides=3)
        fz = b0 + 4.9
        for i in range(4):
            a = PI / 4 + PI / 2 * i
            c, s = math.cos(a), math.sin(a)
            m.beam((c * R * .72, s * R * .72, b0 + dp * .55), (c * .25, s * .25, fz), .11, .11, 'steel', (.7, .72, .74), sides=3)
        m.cyl((0, 0, fz - .25), (0, 0, fz + .45), .42, .3, 12, 'panelwhite', (.7, .73, .75), caps='tb')
        m.cyl((0, 0, b0 + .1), (0, 0, b0 + 1.5), .42, .2, 10, 'steel', (.6, .62, .64))
    m.pop()
    m.pop()
    m.part('body')
    # çatı: radom, küçük çanaklar, klima
    for x, r in ((-12.5, 1.9), (12.6, 1.5)):
        m.cyl((x, -11, H), (x, -11, H + .7), r * .82, n=16, reg='conc', caps='')
        m.lathe((x, -11, H + .6), [(r * .82, 0), (r, r * .55), (r * .92, r * 1.0), (r * .62, r * 1.4), (r * .25, r * 1.58), (0, r * 1.6)], 16, 'panelwhite')
    for x in (-5.5, -2.6, 5.0):
        m.ac(x, -13.4, H, 2.3, 1.7, 1.3)
    if m.lod < 2:
        m.truss((8.6, -8.4, H), (8.6, -8.4, 12.6), .8, 6 if m.lod == 0 else 3, .08, (.62, .09, .06), w1=.35)
        m.box((8.6, -8.4, 12.6), (.25, .25, .3), 'lamp_r', skip='')
        for x, y, rz in ((1.6, -8, .5), (-7.8, -8.2, -.4)):
            m.push(x, y, H, rz=rz)
            m.cyl((0, 0, 0), (0, 0, 1.0), .15, n=8, reg='steel')
            m.push(0, 0, 1.3, rx=-.8)
            m.lathe((0, 0, 0), [(0, 0), (.65, .1), (1.1, .34)], 14, 'panelwhite')
            m.lathe((0, 0, .03), [(1.1, .34), (.65, .1), (0, 0)], 14, 'panelwhite')
            m.beam((0, 0, 0), (0, 0, .9), .06, sides=3)
            m.pop()
            m.pop()
        for x in (-11, 11):
            m.box((x, Y0 - .35, z), (3.0, .7, 2.1), 'paint', (.5, .55, .55), side={'k': 'elec'}, ch=.04)
        m.plate((0, Y0, 1.3), 1.15, 2.3, 'door2', PI, t=.08)
        m.ladder((6, Y0 - .15, z), 5.9, rz=PI)
    # ön saha: yakıt/jeneratör, çit, aydınlatma
    m.box((-13, 4, z), (4.6, 2.6, 2.5), 'corr', (.42, .5, .46), 'roofmetal', (.6, .62, .6), side={'l': 'louver', 'r': 'louver'}, ch=.05)
    if m.lod < 2:
        m.cyl((-11.6, 4, 2.5), (-11.6, 4, 3.6), .16, n=8, reg='pipe')
        m.cyl((-15, 8.4, 1.2), (-11, 8.4, 1.2), .75, n=12, reg='panelwhite', caps='tb', tint=(.85, .87, .85))
        for x in (-14.2, -11.8):
            m.box((x, 8.4, z), (.4, 1.4, .8), 'conc', skip='b')
        for sx in (-1, 1):
            m.rail([(sx * 3.5, 16.6, z), (sx * 16.6, 16.6, z), (sx * 16.6, -4.4, z)], 1.7, 3.4, (.6, .62, .62))
        m.lamp(12.6, 13.6, 6, PI * .75)
        m.lamp(-12.6, 13.6, 6, -PI * .75)
    if m.lod == 0:
        m.plate((9.5, 16.66, 1.2), 2.8, .7, 's_askeri', t=.04)
        m.box((12.6, 2.4, z), (2.5, 6.1, 2.6), 'steel', (.75, .77, .77), side={'l': 'contside', 'r': 'contside', 'f': 'contdoor', 'k': 'contdoor'}, top='corr')


def scaffold(m):
    z = m.platform(19, 19, .1)
    if m.lod < 2:  # çakıl ve kum yığınları
        m.lathe((-7.2, 6.0, z), [(1.5, 0), (1.1, .45), (.45, .85), (0, .95)], 9, 'gravel')
        m.lathe((6.9, -6.6, z), [(1.7, 0), (1.2, .5), (.5, .95), (0, 1.05)], 9, 'burlap', (1, .95, .85))
    H = 7.4
    xs, ys = (-5.8, 0, 5.8), (-5.8, 0, 5.8)
    # betonarme iskelet
    for i, x in enumerate(xs):
        for j, y in enumerate(ys):
            if x == 0 and y == 0:
                continue
            h = (H if (i + j) % 2 == 0 else 5.6) if m.lod < 2 else 6
            m.box((x, y, z), (.6, .6, h - z), 'conc', skip='b')
            if m.lod == 0:
                for sx in (-.18, .18):
                    for sy in (-.18, .18):
                        m.beam((x + sx, y + sy, h), (x + sx * 1.1, y + sy * 1.1, h + .75), .035, reg='rust', sides=3)
    m.box((0, 0, 3.5), (12.6, 12.6, .3), 'conc', skip='', ch=.04)
    m.panel((-5.6, -5.6, z), (5.6, -5.6, z), (5.6, -5.6, 1.9), (-5.6, -5.6, 1.9), 'brick')
    m.panel((5.6, -5.4, z), (-5.6, -5.4, z), (-5.6, -5.4, 1.9), (5.6, -5.4, 1.9), 'brick')
    m.panel((-5.6, -5.4, 1.9), (-5.6, -5.6, 1.9), (5.6, -5.6, 1.9), (5.6, -5.4, 1.9), 'conc') if m.lod == 0 else None
    m.panel((5.6, -5.6, 3.8), (5.6, 1.4, 3.8), (5.6, 1.4, 5.2), (5.6, -5.6, 5.2), 'brick')
    m.panel((5.4, 1.4, 3.8), (5.4, -5.6, 3.8), (5.4, -5.6, 5.2), (5.4, 1.4, 5.2), 'brick')
    # boru iskele: dört yüz
    ST = (.72, .60, .30)
    if m.lod < 2:
        nb = 5 if m.lod == 0 else 2
        for k in range(4):
            m.push(0, 0, 0, rz=k * PI / 2)
            y0, y1 = 7.1, 8.3
            for i in range(nb + 1):
                x = -7.6 + 15.2 * i / nb
                for y in (y0, y1):
                    m.beam((x, y, z), (x, y, 7.6), .09, tint=ST, sides=3)
                if m.lod == 0:
                    for zz in (2.4, 4.8):
                        m.beam((x, y0, zz), (x, y1, zz), .07, tint=ST, sides=3)
            for zz in (2.4, 4.8, 7.0) if m.lod == 0 else (4.8,):
                m.beam((-7.6, y1, zz + .95 if zz < 6 else zz), (7.6, y1, zz + .95 if zz < 6 else zz), .07, tint=ST, sides=3)
            for i in range(0, nb, 2):
                a, b = -7.6 + 15.2 * i / nb, -7.6 + 15.2 * (i + 1) / nb
                m.beam((a, y1, z), (b, y1, 4.8), .06, tint=ST, sides=3)
                if m.lod == 0:
                    m.beam((b, y1, 4.8), (a, y1, 7.6), .06, tint=ST, sides=3)
            for zz in (2.45, 4.85):
                if (k + (zz > 3)) % 4 != 3:
                    m.box((0, 7.7, zz), (15.2, 1.1, .07), 'wood', skip='')
            m.pop()
        m.panel((8.4, 8.42, 4.9), (.6, 8.42, 4.9), (.6, 8.42, 7.4), (8.4, 8.42, 7.4), 'camo', (.45, .62, .42))
        m.panel((.6, 8.38, 4.9), (8.4, 8.38, 4.9), (8.4, 8.38, 7.4), (.6, 8.38, 7.4), 'camo', (.4, .55, .38))
        m.push(-3.0, 8.0, z, ry=0)
        m.ladder((0, .5, 0), 5.8, tint=ST)
        m.pop()
    else:
        for k in range(4):
            m.push(0, 0, 0, rz=k * PI / 2)
            for x in (-7.6, 0):
                m.beam((x, 8, z), (x, 8, 7.6), .14, tint=ST, sides=3)
            m.box((0, 7.7, 4.85), (15.2, 1.1, .1), 'wood', skip='')
            m.pop()
    if m.lod == 0:
        m.box((-2.2, 1.4, z), (2.2, 1.2, .9), 'brick')
        m.box((2.4, 2.2, z), (1.7, 1.1, .5), 'burlap', (.85, .85, .85), ch=.12)
        m.box((2.4, 2.2, z + .5), (1.5, .9, .35), 'burlap', (.85, .85, .85), ch=.12)
        for i in range(6):
            m.beam((-1.5 + i * .18, -3.8, .25), (-1.3 + i * .18, 1.0, .25), .07, reg='rust', sides=3)
        m.push(1.4, -2.2, z)  # beton mikseri
        m.push(0, 0, .95, rx=-.6)
        m.lathe((0, 0, 0), [(0, -.5), (.5, -.35), (.62, .1), (.34, .7)], 12, 'paint', OCHRE)
        m.cyl((0, 0, .66), (0, 0, .67), .33, n=12, reg='black', capreg='black')
        m.pop()
        for sx in (-1, 1):
            m.beam((sx * .7, -.4, 0), (sx * .66, 0, 1.0), .08, tint=DGREY, sides=3)
            m.beam((sx * .7, .5, 0), (sx * .66, 0, 1.0), .08, tint=DGREY, sides=3)
        m.pop()
    if m.lod < 2:
        m.plate((3.6, 8.46, 3.4), 2.4, .6, 's_tehlike', t=.05)


def airbase(m):
    z = (.05, .10, .30)[m.lod]
    Y = 118.0
    rows = 24 if m.lod == 0 else 16 if m.lod == 1 else 12
    dy = 2 * Y / rows
    ys = [-Y + dy * i for i in range(rows + 1)]

    def cell(x0, x1, a, b, reg, box=None, tint=WHITE, flip=False):
        """Düz zemin karosu; doku gerçek ölçekte."""
        sw, sh = REG[reg][4:]
        if box is None:
            if reg == 'slab':
                box = (0, 0, min(1, round((x1 - x0) / 4) / 2) or .5, min(1, round((b - a) / 4) / 2) or .5)
            else:
                fu, fv = min(1, (x1 - x0) / sw), min(1, (b - a) / sh)
                ou, ov = m.r.random() * (1 - fu), m.r.random() * (1 - fv)
                box = (ou, ov, ou + fu, ov + fv)
        if flip:
            box = (box[2], box[3], box[0], box[1])
        m.quad((x0, a, z), (x1, a, z), (x1, b, z), (x0, b, z), reg, tint, box)
    RX = -12.
    cols = [(-28.5, -27, 'slab'), (-27, -26.5, 'asphalt'), (-26.5, -25.6, 'wline'), (-25.6, -12.45, 'asphalt'), (-12.45, -11.55, 'mid'), (-11.55, 1.6, 'asphalt'), (1.6, 2.5, 'wline'), (2.5, 3, 'asphalt'),
            (3, 5.4, 'asphalt'), (5.4, 5.8, 'yline'), (5.8, 8.6, 'asphalt'), (8.6, 15.2, 'slab'), (15.2, 21.8, 'slab'), (21.8, 28.5, 'slab')]
    if m.lod > 0:
        cols = [(-28.5, -27, 'slab'), (-27, -26.5, 'asphalt'), (-26.5, -25.6, 'wline'), (-25.6, -12.6, 'asphalt'), (-12.6, -11.4, 'mid'), (-11.4, 1.6, 'asphalt'), (1.6, 2.5, 'wline'), (2.5, 8.6, 'asphalt'), (8.6, 18.5, 'slab'), (18.5, 28.5, 'slab')]
    for i in range(rows):
        a, b = ys[i], ys[i + 1]
        e = min(i, rows - 1 - i)  # uçtan kaçıncı sıra
        south = i < rows / 2
        for x0, x1, reg in cols:
            r = reg
            if reg == 'mid':
                r = 'wline' if e >= 3 and i % 2 == 1 else 'asphalt'
            if x0 in (-25.6, -11.55, -11.4) and e < 3 and m.lod < 2:
                lft = x0 < -20
                if e == 0:  # eşik çizgileri
                    n = 4
                    w = (x1 - x0) / n
                    c0, c1 = (a + 2.2, b) if south else (a, b - 2.2)
                    if south:
                        cell(x0, x1, a, c0, 'asphalt')
                    else:
                        cell(x0, x1, c1, b, 'asphalt')
                    for k in range(n):
                        p = x0 + w * k
                        cell(p, p + w * .28, c0, c1, 'asphalt')
                        cell(p + w * .28, p + w * .86, c0, c1, 'wline')
                        cell(p + w * .86, p + w, c0, c1, 'asphalt')
                    continue
                if e == 1:  # pist numarası: ortada tek karo, iki yarım
                    nw = 9.0
                    q = 'n36' if south else 'n18'
                    p0, p1 = (x1 - nw / 2, x1) if lft else (x0, x0 + nw / 2)
                    if lft:
                        cell(x0, p0, a, b, 'asphalt')
                    else:
                        cell(p1, x1, a, b, 'asphalt')
                    left_half = lft if south else not lft
                    bx = (0, 0, .5, 1) if left_half else (.5, 0, 1, 1)
                    cell(p0, p1, a, b, q, bx, flip=not south)
                    continue
                if e == 2:  # nişan blokları
                    p0, p1 = (x1 - 6.2, x1 - 3.0) if lft else (x0 + 3.0, x0 + 6.2)
                    cell(x0, p0, a, b, 'asphalt')
                    cell(p0, p1, a, b, 'wline')
                    cell(p1, x1, a, b, 'asphalt')
                    continue
            cell(x0, x1, a, b, r)
    for a, b in ((-Y - .5, -Y), (Y, Y + .5)):
        m.quad((-28.5, a, z), (28.5, a, z), (28.5, b, z), (-28.5, b, z), 'conc2', WHITE, (0, .1, 1, .2))
    B = [(-28.5, -Y - .5), (28.5, -Y - .5), (28.5, Y + .5), (-28.5, Y + .5)]
    for k in range(4):  # kenar eteği
        a, b = B[k], B[(k + 1) % 4]
        o = V(*unit(V(b[1] - a[1], a[0] - b[0]))) * .35
        n = 1 if k % 2 == 0 else (12 if m.lod == 0 else 4)
        for i in range(n):
            p, q = V(*a) + (V(*b) - V(*a)) * i / n, V(*a) + (V(*b) - V(*a)) * (i + 1) / n
            m.quad((*(p + o), -.3), (*(q + o), -.3), (*q, z), (*p, z), 'conc2', WHITE, (0, .1, 1, .2))
    # kenar ışıkları
    if m.lod < 2:
        st = 14 if m.lod == 0 else 7
        for sx, x in ((-1, -27.7), (1, 3.35)):
            for i in range(st):
                y = -Y + 3 + (2 * Y - 6) * i / (st - 1)
                m.box((x, y, z), (.22, .22, .28), 'lamp_w' if 1 < i < st - 2 else 'lamp_a', skip='b')
        for x in np.linspace(-26, 2, 8 if m.lod == 0 else 4):
            m.box((x, -Y - .2, z), (.3, .16, .12), 'lamp_g', skip='b')
            m.box((x, Y + .2, z), (.3, .16, .12), 'lamp_r', skip='b')
    if m.lod == 0:
        for k in range(4):  # PAPI
            m.box((4.4 + k * .9, -72, z), (.5, .6, .35), 'paint', (.85, .3, .06), skip='b', side={'k': 'lamp_r' if k < 2 else 'lamp_w'})
    for hy, num in ((-55, 'num1'), (-5, 'num2')):
        hangar(m, hy, z, num)
    tower(m, 21, 45, z)
    # rüzgâr tulumu
    wx, wy = 24.5, 78
    m.cyl((wx, wy, z), (wx, wy, 7), .11, .07, 8, 'panelwhite', caps='')
    if m.lod < 2:
        prev = V(wx + .35, wy, 6.75)
        for i in range(5):
            nx = prev + V(.75, .10, -.05 * (i + 1))
            m.cyl(prev, nx, .48 - .06 * i, .48 - .06 * (i + 1), 10, 'panelwhite', (.95, .22, .05) if i % 2 == 0 else WHITE, caps='')
            prev = nx
        m.beam((wx, wy, 6.95), (wx + .4, wy, 6.75), .05, sides=3)
        m.box((wx, wy, z), (1.0, 1.0, .25), 'conc', ch=.05)
        for y in (22, 66, 90):
            m.lamp(26.8, y, 8, PI / 2)
    if m.lod == 0:
        # yer hizmet malzemesi
        m.push(12.5, 27.5, z, rz=.4)
        m.box((0, 0, .45), (1.6, 3.0, .7), 'paint', YELLOW, ch=.08)
        m.box((0, -.7, 1.15), (1.4, 1.1, .75), 'paint', YELLOW, side={'f': 'glass', 'l': 'glass', 'r': 'glass'})
        for sx in (-1, 1):
            for y in (-1, 1):
                m.cyl((sx * .6, y, .38), (sx * .84, y, .38), .38, n=10, reg='rubber')
        m.pop()
        for x, y, zz in ((26, 27, z), (24.7, 27.2, z), (25.4, 27.1, z + 1.2)):
            m.box((x, y, zz), (1.2, 1.2, 1.2), 'crate')


def hangar(m, hy, z, num):
    """20 x 44 m kemer çatılı hangar; açık ağzı -X (pist) yönünde."""
    m.push(0, hy, 0)
    x0, x1, W, ez, cz = 9.4, 28.3, 21.8, 4.4, 9.9
    n = 12 if m.lod == 0 else 8 if m.lod == 1 else 6
    A = [(W * math.sin(-PI / 2 + PI * i / n), ez + (cz - ez) * (math.cos(-PI / 2 + PI * i / n)) ** .85) for i in range(n + 1)]
    A = [(W * (2 * i / n - 1), 0) for i in range(n + 1)]
    A = [(y, ez + (cz - ez) * (1 - abs(y / W) ** 2.2)) for y, _ in A]
    RT, CT = (.55, .60, .58), (.52, .58, .55)
    dw, dh = 16.6, 6.5  # kapı yarı genişliği, yüksekliği
    gx = 4 if m.lod == 0 else 2 if m.lod == 1 else 1
    ov = .6
    for i in range(n):
        (a, za), (b, zb) = A[i], A[i + 1]
        nl = [unit(V(0, (cz - ez) * 2.2 * np.sign(y) * abs(y / W) ** 1.2 / W, 1)) for y in (a, b)]
        for k in range(gx):
            p, q = x0 - ov + (x1 + ov - x0) * k / gx, x0 - ov + (x1 + ov - x0) * (k + 1) / gx
            m.quad((p, b, zb), (p, a, za), (q, a, za), (q, b, zb), 'roofmetal', RT, (0, 0, 1, 1), [nl[1], nl[0], nl[0], nl[1]])
        if m.lod < 2:  # iç tavan ve alın kuşağı
            m.quad((x0, a, za - .25), (x0, b, zb - .25), (x1, b, zb - .25), (x1, a, za - .25), 'corr', (.62, .64, .62), (0, 0, 1, 1))
        m.quad((x0 - ov, b, zb - .45), (x0 - ov, a, za - .45), (x0 - ov, a, za), (x0 - ov, b, zb), TEAM)
        # arka alın
        m.quad((x1, a, z), (x1, b, z), (x1, b, zb), (x1, a, za), 'corr', CT, (0, 0, 1, 1))
        # ön alın: kapı üstü ve yanları
        ya, yb = a, b
        if m.lod < 2:
            m.quad((x0, b, max(dh, z)), (x0, a, max(dh, z)), (x0, a, max(za, dh)), (x0, b, max(zb, dh)), 'corr', CT, (0, .1, 1, .6))
        else:
            m.quad((x0, b, dh), (x0, a, dh), (x0, a, max(za, dh)), (x0, b, max(zb, dh)), 'corr', CT, (0, .1, 1, .6))
    # yan duvarlar
    m.panel((x0, -W, z), (x1, -W, z), (x1, -W, ez), (x0, -W, ez), 'corr', CT)
    m.panel((x1, W, z), (x0, W, z), (x0, W, ez), (x1, W, ez), 'corr', CT)
    # ön yan parçalar + kayar kanatlar
    for sy in (-1, 1):
        ya, yb = (dw, W) if sy > 0 else (-W, -dw)
        m.panel((x0, yb, z), (x0, ya, z), (x0, ya, dh), (x0, yb, dh), 'corr', CT) if m.lod == 9 else None
        # kemerin altında kalan beşgen: iki dörtgen
        ye = W - .01
        h1 = ez
        q = [(x0, sy * dw, z), (x0, sy * ye, z), (x0, sy * ye, h1), (x0, sy * dw, dh)]
        if sy > 0:
            q = [q[1], q[0], q[3], q[2]]
        m.quad(*q, 'corr', CT, (0, 0, 1, 1))
        if m.lod < 2:
            m.plate((x0 - .12, sy * (dw + 1.2), 3.25), 6.6, 6.2, 'bigdoor', PI / 2, (.62, .70, .66), .2)
            m.plate((x0 - .36, sy * (dw + .2), 3.25), 5.0, 6.2, 'bigdoor', PI / 2, (.55, .63, .60), .18)
            m.box((x0 - .3, sy * (dw - 2.45), z), (.35, .35, dh), 'hazard', skip='bt')
    m.box((x0 - .3, 0, dh - .1), (.6, 2 * W - 1.6, .45), 'steel', (.42, .45, .44), skip='')
    m.plate((x0 - .62, 0, 7.9), 1.9, 1.9, num, PI / 2, t=.08) if m.lod < 2 else None
    if m.lod < 2:
        # iç yüzler
        m.panel((x1 - .15, W - .1, z), (x1 - .15, -W + .1, z), (x1 - .15, -W + .1, ez), (x1 - .15, W - .1, ez), 'corr', (.6, .62, .6), (8, 1))
        for i in range(n):
            (a, za), (b, zb) = A[i], A[i + 1]
            m.quad((x1 - .15, b, ez), (x1 - .15, a, ez), (x1 - .15, a, max(ez, za - .2)), (x1 - .15, b, max(ez, zb - .2)), 'winB' if 2 <= i < n - 2 and i % 3 == 0 else 'corr', (.6, .62, .6) if not (2 <= i < n - 2 and i % 3 == 0) else WHITE, (0, 0, 1, 1))
        m.panel((x1, -W + .15, z), (x0, -W + .15, z), (x0, -W + .15, ez), (x1, -W + .15, ez), 'corr', (.6, .62, .6))
        m.panel((x0, W - .15, z), (x1, W - .15, z), (x1, W - .15, ez), (x0, W - .15, ez), 'corr', (.6, .62, .6))
        nr = 4 if m.lod == 0 else 2
        for k in range(nr):  # kemer kaburgaları + lambalar
            x = x0 + 2.2 + (x1 - x0 - 4) * k / (nr - 1)
            for i in range(0, n):
                (a, za), (b, zb) = A[i], A[i + 1]
                m.beam((x, a, za - .45), (x, b, zb - .45), .22, .35, 'steel', (.62, .64, .62), sides=4 if m.lod == 0 else 3)
            if m.lod == 0 and k in (1, 2):
                for y in (-12, -4, 4, 12):
                    zz = ez + (cz - ez) * (1 - abs(y / W) ** 2.2) - 1.0
                    m.box((x, y, zz), (.5, 1.8, .14), 'lamp_w', skip='t')
        if m.lod == 0:  # tezgâh, dolap, takım arabası
            m.box((x1 - 1.0, -8, z), (1.1, 6, 1.0), 'steel', BLUE, 'wood', WHITE)
            m.box((x1 - .8, 6, z), (.9, 3.6, 2.2), 'paint', RED, ch=.04)
            m.box((x1 - 5, 17.5, z), (1.6, 1.0, 1.0), 'paint', YELLOW, ch=.05)
            m.box((x1 - 1.2, 14, z), (1.3, 1.3, 1.2), 'crate')
            for i in range(3):
                m.drum(x1 - 1 - .65 * i, -18.8, z, (BLUE, OCHRE, BLUE)[i])
    else:
        m.quad((x0 + .2, dw, z), (x0 + .2, -dw, z), (x0 + .2, -dw, dh), (x0 + .2, dw, dh), 'steel', (.10, .11, .11))
        m.box((x0 - .3, W - 4, z), (.3, 6.4, 6.2), 'steel', (.5, .56, .53), skip='brk')
        m.box((x0 - .3, -W + 4, z), (.3, 6.4, 6.2), 'steel', (.5, .56, .53), skip='brk')
    # yan dış ayrıntı
    if m.lod < 2:
        for sy in (-1, 1):
            for x in (12.5, 18.8, 25):
                m.box((x, sy * (W + .05), z), (.4, .4, ez), 'steel', (.42, .45, .44), skip='bt')
        m.box((x1 + .02, 10, z), (.3, 2.0, 2.0), 'paint', (.42, .47, .42), side={'r': 'elec'}, skip='bl')
        m.plate((x1, -10, 1.3), 1.15, 2.3, 'door', -PI / 2, t=.06)
        for y in (-7, 7):
            zz = ez + (cz - ez) * (1 - abs(y / W) ** 2.2)
            m.cyl((19, y, zz - .2), (19, y, zz + .35), .55, n=10, reg='pipe', capreg='fan')
    m.pop()


def tower(m, x, y, z):
    m.push(x, y, 0)
    WT = (.93, .94, .94)
    # alt bina
    sides(m, -4.4, -4.4, 4.4, 4.4, z, 3.9, 2, 2, 'conc', WT, WIN, skip={'l': (0,)})
    flatroof(m, -4.4, -4.4, 4.4, 4.4, 3.9, .35, .25, tint=WT)
    band(m, -4.4, -4.4, 4.4, 4.4, 3.25, 3.55, TEAM, o=.05, cap=False)
    m.plate((-4.4, 2.2, 1.25), 1.2, 2.3, 'door', PI / 2, t=.07)
    # gövde
    s = 2.6
    zs = (3.9, 7.4, 10.9, 14.0)
    for k in range(3):
        sides(m, -s, -s, s, s, zs[k], zs[k + 1], 1, 1, 'conc', WT, (.36, .3, .64, .68), only='lf' if k % 2 == 0 else 'rk', sill=False, frames=2, l2='conc')
        sides(m, -s, -s, s, s, zs[k], zs[k + 1], 1, 1, 'conc', WT, None, only='rk' if k % 2 == 0 else 'lf')
    if m.lod < 2:
        for sx in (-1, 1):
            for sy in (-1, 1):
                m.box((sx * s, sy * s, 3.9), (.5, .5, 10.1), 'conc', (.8, .82, .83), skip='bt')
        m.ladder((0, -s - .15, 4), 10, rz=PI)
    # seyir balkonu + kabin
    prism(m, octo(2.7, 2.7, .8), octo(4.4, 4.4, 1.5), 13.4, 14.3, 'conc', (.85, .87, .88))
    prism(m, octo(4.4, 4.4, 1.5), octo(4.4, 4.4, 1.5), 14.3, 14.5, 'conc', (.85, .87, .88), 'conc2')
    o = octo(4.3, 4.3, 1.5)
    m.rail([(*p, 14.5) for p in o + o[:1]], 1.0, 2.0)
    B, T = octo(3.2, 3.2, 1.05), octo(3.95, 3.95, 1.35)
    prism(m, B, B, 14.5, 15.3, 'panelwhite', NAVY)
    for i in range(8):
        j = (i + 1) % 8
        k = 2 if m.lod == 0 and math.dist(B[i], B[j]) > 2 else 1
        for t in range(k):
            f = lambda Q, u: (Q[i][0] + (Q[j][0] - Q[i][0]) * u, Q[i][1] + (Q[j][1] - Q[i][1]) * u)
            m.quad((*f(B, t / k), 15.3), (*f(B, (t + 1) / k), 15.3), (*f(T, (t + 1) / k), 17.3), (*f(T, t / k), 17.3), 'glasslit' if (i + t) % 2 else 'glass')
            if m.lod < 2:
                m.beam((*f(B, t / k), 15.3), (*f(T, t / k), 17.3), .14, tint=DGREY, sides=3)
    R = octo(4.35, 4.35, 1.5)
    prism(m, R[::-1], T[::-1], 17.3, 17.3, 'steel') if False else None
    prism(m, T, R, 17.3, 17.42, 'steel', (.4, .42, .43))
    prism(m, R, R, 17.42, 17.75, TEAM)
    prism(m, R, octo(4.1, 4.1, 1.4), 17.75, 17.9, 'panelwhite', (.7, .73, .75), 'roofbit', WHITE)
    m.ac(-1.6, -1.6, 17.9, 1.7, 1.3, .9)
    m.cyl((1.0, 1.0, 17.9), (1.0, 1.0, 18.5), .25, n=8, reg='steel')
    m.box((1.0, 1.0, 18.5), (2.6, .35, .5), 'panelwhite', skip='', ch=.05)
    if m.lod < 2:
        whip(m, -3, 3, 17.9, 2.0)
        whip(m, 3, -3, 17.9, 1.9)
        whip(m, -3.2, -3.0, 17.9, 1.5)
        m.box((3.0, 3.0, 17.9), (.25, .25, .4), 'lamp_r', skip='b')
        m.ac(2.9, -2.9, 3.9, 1.6, 1.2, 1.0)
    m.pop()


BUILD = {'b_hq': hq, 'b_barracks': barracks, 'b_warfactory': warfactory, 'b_industry': industry, 'b_oil': oil, 'b_power': power, 'b_port': port,
         'b_bunker': bunker, 'b_coastgun': coastgun, 'b_satellite': satellite, 'b_scaffold': scaffold, 'b_airbase': airbase}


def run(table):
    a = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    ao = '-noao' not in a
    a = [x for x in a if x[0] != '-']
    for i, (name, fn) in enumerate(table.items()):
        if a and name not in a:
            continue
        m = Model(name, 100 + i)
        for lod in range(3):
            m.r = np.random.default_rng(100 + i)
            m.begin(lod)
            fn(m)
        m.write(ao)


if __name__ == '__main__':
    run(BUILD)
