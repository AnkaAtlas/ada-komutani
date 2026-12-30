# Gelir binaları ve nükleer santral. Çalıştır: blender -b --factory-startup -P base_econ.py -- [ad ...] ; +Y ön yüz
import math
import os
import sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from base_models import *
from base_models import run

GOLD = (.78, .52, .10)
POOL = (.05, .42, .55)
ROOF = (.55, .20, .12)


def awning(m, x0, x1, y, z, d, drop, tints):
    """Çizgili tente: duvardan öne iner."""
    n = len(tints) if m.lod == 2 else max(4, round((x1 - x0) / .8))
    for i in range(n):
        a, b = x0 + (x1 - x0) * i / n, x0 + (x1 - x0) * (i + 1) / n
        t = tints[i % len(tints)]
        m.quad((b, y, z), (a, y, z), (a, y + d, z - drop), (b, y + d, z - drop), 'paint', t)
        if m.lod < 2:
            m.quad((a, y, z - .05), (b, y, z - .05), (b, y + d, z - drop - .05), (a, y + d, z - drop - .05), 'paint', tuple(c * .6 for c in t))
            m.quad((b, y + d, z - drop - .3), (a, y + d, z - drop - .3), (a, y + d, z - drop), (b, y + d, z - drop), 'paint', t)


def parasol(m, x, y, z, r, tint, h=2.3):
    if m.lod == 2:
        return
    m.cyl((x, y, z), (x, y, z + h), .05, n=5, reg='steel', caps='')
    m.lathe((x, y, z + h - .35), [(r, 0), (.02, .5)], 8, 'paint', tint)
    m.lathe((x, y, z + h - .37), [(.02, .5), (r, 0)], 8, 'paint', tuple(c * .6 for c in tint))


def market(m):
    z = m.platform(18, 18)
    x0, x1, y0, y1, H = -8.0, 8.0, -7.8, 1.6, 4.4
    sides(m, x0, y0, x1, y1, z, H, 5, 3, 'panelwhite', (.92, .84, .68), (.2, .3, .8, .8), only='krl', inner=('winA', 'winB'), frames=0)
    sides(m, x0, y0, x1, y1, z, H, 5, 3, 'panelwhite', (.92, .84, .68), (.08, .06, .92, .66), only='f', inner=('glasslit', 'glass'), frames=2, sill=False)
    flatroof(m, x0, y0, x1, y1, H, .7, .3, tint=(.9, .82, .66))
    band(m, x0, y0, x1, y1, H - .25, H + .3, TEAM, o=.12, cap=False)
    awning(m, x0 + .2, x1 - .2, y1 + .1, 3.5, 2.4, .8, ((.72, .08, .06), (.9, .88, .82)))
    # ışıklıklı orta kubbe
    m.box((0, -3.2, H), (6.0, 4.4, 1.2), 'panelwhite', (.86, .78, .62), side={k: 'winB' for k in 'krfl'})
    m.push(0, -3.2, 0)
    gable(m, -3.0, -2.2, 3.0, 2.2, H + 1.2, 1.3, .4, tint=ROOF, wall='panelwhite', wt=(.86, .78, .62))
    m.pop()
    m.ac(-6, -5.6, H, 1.7, 1.3, 1.0)
    m.ac(6, -5.6, H, 1.7, 1.3, 1.0)
    # tezgâhlar
    for i, (x, t) in enumerate(((-6.0, (.10, .36, .20)), (-1.9, (.10, .28, .50)), (2.2, (.80, .46, .05)), (6.2, (.62, .10, .08)))):
        y = 6.5
        m.box((x, y, z), (2.9, 1.3, .95), 'wood', (.8, .66, .48), ch=.03)
        for sx in (-1, 1):
            if m.lod < 2:
                for dy in (-.75, .85):
                    m.beam((x + sx * 1.45, y + dy, z), (x + sx * 1.45, y + dy, 2.6 if dy > 0 else 2.95), .09, reg='wood', sides=3)
        m.quad((x - 1.7, y + 1.1, 2.5), (x + 1.7, y + 1.1, 2.5), (x + 1.7, y - 1.0, 3.05), (x - 1.7, y - 1.0, 3.05), 'paint', t)
        m.quad((x + 1.7, y + 1.1, 2.46), (x - 1.7, y + 1.1, 2.46), (x - 1.7, y - 1.0, 3.01), (x + 1.7, y - 1.0, 3.01), 'paint', tuple(c * .6 for c in t))
        if m.lod == 0:
            for k in range(4):
                m.box((x - 1.05 + k * .7, y + .1, z + .95), (.58, .9, .22), 'crate', ((1, .5, .2), (.6, .9, .3), (1, .85, .3), (.9, .3, .25))[(k + i) % 4], skip='b')
    if m.lod < 2:
        for x in (-8.3, 8.3):
            m.lamp(x, 4.4, 4.2, rz=0 if x < 0 else PI)
    if m.lod == 0:
        for x, y in ((-8.0, 3.2), (-7.0, 3.0), (7.6, 3.1)):
            m.box((x, y, z), (.9, .9, .9), 'crate')


def fishery(m):
    z = m.platform(17.5, 14, y=-1.8)
    # kıyı iskelesi
    n = 5 if m.lod < 2 else 1
    for i in range(n):
        a, b = -8.4 + 16.8 * i / n, -8.4 + 16.8 * (i + 1) / n
        m.box(((a + b) / 2, 7.4, -.1), ((b - a) - (.06 if n > 1 else 0), 4.6, .36), 'wood', (.70, .60, .46), skip='')
    for x in (-8.0, -2.7, 2.7, 8.0):
        m.cyl((x, 9.4, -4.5), (x, 9.4, 1.0), .24, n=7, reg='wood', tint=(.42, .34, .26))
    # soğuk hava deposu
    x0, x1, y0, y1, H = -8.2, 1.4, -8.4, .4, 4.2
    m.box(((x0 + x1) / 2, (y0 + y1) / 2, z), (x1 - x0 + .2, y1 - y0 + .2, .7), 'conc2', skip='b')
    sides(m, x0, y0, x1, y1, .8, H, 4, 3, 'corr', (.32, .52, .62), (.2, .4, .8, .82), only='kl', inner=('winA', 'winB'), dep=.12, frames=0, sill=False, l2='corrwin')
    sides(m, x0, y0, x1, y1, .8, H, 4, 3, 'corr', (.32, .52, .62), None, only='rf')
    gable(m, x0, y0, x1, y1, H, 2.4, .5, tint=(.70, .72, .72), wall='corr', wt=(.32, .52, .62))
    band(m, x0, y0, x1, y1, H - .5, H - .12, TEAM, o=.07, only='krfl', cap=False)
    m.plate((-3.4, y1 + .02, 2.1), 4.2, 3.2, 'bigdoor', tint=(.8, .84, .84), t=.1)
    # buz silosu
    tank_v(m, 5.0, -5.4, z, 2.1, 5.4, (.90, .93, .95))
    # ağ kurutma askısı
    if m.lod < 2:
        for x in (3.0, 5.6, 8.1):
            m.beam((x, -.6, z), (x, -.6, 3.0), .13, reg='wood', sides=3)
        m.beam((3.0, -.6, 2.95), (8.1, -.6, 2.95), .12, reg='wood', sides=3)
        m.beam((3.0, -.6, 1.7), (8.1, -.6, 1.7), .08, reg='wood', sides=3)
        for a, b, t in ((3.1, 5.5, (.12, .36, .34)), (5.7, 8.0, (.50, .30, .10))):
            for s in (1, -1):
                q = [(a, -.6 + s * .03, 1.0), (b, -.6 + s * .03, 1.0), (b, -.6 + s * .03, 2.95), (a, -.6 + s * .03, 2.95)]
                m.quad(*(q[::-1] if s > 0 else q), 'burlap', t)
    # iskele vinci
    m.cyl((6.6, 7.0, z), (6.6, 7.0, 3.6), .28, .22, 8, 'paint', YELLOW)
    m.beam((6.6, 7.0, 3.4), (6.6, 9.8, 5.2), .22, reg='paint', tint=YELLOW)
    if m.lod < 2:
        m.beam((6.6, 9.7, 5.1), (6.6, 9.7, 2.4), .05, tint=DGREY, sides=3)
        m.box((6.6, 9.4, 1.9), (1.0, .8, .5), 'crate', skip='')
    # sandal
    m.push(-3.6, 7.2, .3, rz=.12)
    hull = [(-2.6, -.75), (1.6, -.85), (3.0, 0), (1.6, .85), (-2.6, .75)]
    keel = [(-2.3, -.3), (1.3, -.35), (2.2, 0), (1.3, .35), (-2.3, .3)]
    prism(m, keel, hull, 0, .9, 'paint', (.80, .82, .80), 'wood', (.6, .46, .3))
    prism(m, hull, [(x * 1.02, y * 1.04) for x, y in hull], .9, 1.05, TEAM)
    if m.lod < 2:
        m.box((-1.2, 0, .9), (1.5, 1.1, 1.3), 'panelwhite', (.9, .9, .88), side={'l': 'glass', 'r': 'glass', 'f': 'glass'})
    m.pop()
    if m.lod == 0:
        for i in range(7):
            m.box((-7.4 + (i % 4) * 1.0, 3.0 + (i // 4) * .95, z), (.9, .8, .55), 'crate', (.55, .75, .95), skip='b')
        for x, y in ((2.9, 3.2), (3.7, 3.4), (3.2, 4.0)):
            m.drum(x, y, z, BLUE)


def bank(m):
    z = m.platform(18, 18)
    ST = (.90, .86, .76)
    m.box((0, -.6, z), (16.2, 15.0, .9), 'conc', ST, ch=.08)
    if m.lod < 2:
        m.stairs((0, 8.9, z), 8.0, .3, .45, 3, rz=0, reg='conc', tint=ST)
    x0, x1, y0, y1, a, H = -7.2, 7.2, -7.4, 3.6, 1.0, 7.0
    for s, e in ((a, 4.0), (4.0, H)):
        sides(m, x0, y0, x1, y1, s, e, 5, 4, 'panelwhite', ST, (.28, .2, .72, .82), only='krl', inner=('winA', 'winB'), frames=0)
    m.panel((x1, y1, a), (x0, y1, a), (x0, y1, H), (x1, y1, H), 'panelwhite', ST)
    m.plate((0, y1 + .04, 2.7), 3.0, 3.4, 'door', tint=(.72, .5, .2), t=.12)
    for x in (-4.6, 4.6):
        m.plate((x, y1 + .03, 3.4), 2.0, 3.4, 'glasslit', t=.08)
    # sütunlu giriş
    for x in (-6.2, -3.7, -1.9, 1.9, 3.7, 6.2):
        m.cyl((x, 5.7, a), (x, 5.7, H - .5), .46, .38, 12 if m.lod == 0 else 8 if m.lod == 1 else 5, 'panelwhite', (.96, .93, .86), caps='')
        if m.lod < 2:
            m.box((x, 5.7, a), (1.2, 1.2, .28), 'conc', ST, skip='b')
            m.box((x, 5.7, H - .5), (1.1, 1.1, .3), 'conc', ST, skip='')
    m.box((0, 4.9, H - .2), (14.8, 3.2, .9), 'conc', ST, skip='')
    band(m, -7.4, 3.3, 7.4, 6.5, H - .02, H + .5, TEAM, o=.03, only='rfl', cap=False)
    # alınlık
    m.push(0, 0, 0, rz=PI / 2)
    gable(m, 3.3, -7.4, 6.5, 7.4, H + .7, 1.9, .25, tint=(.40, .52, .46), wall='panelwhite', wt=ST)
    m.pop()
    m.cyl((0, 6.5, 8.35), (0, 6.68, 8.35), .62, n=16 if m.lod == 0 else 8, reg='steel', tint=GOLD, caps='tb')
    flatroof(m, x0, y0, x1, y1, H, .8, .4, tint=ST)
    # bakır kubbe
    k = 20 if m.lod == 0 else 12 if m.lod == 1 else 8
    m.cyl((0, -2.6, H), (0, -2.6, H + .9), 3.0, n=k, reg='panelwhite', tint=ST, caps='')
    m.lathe((0, -2.6, H + .9), [(3.1, 0), (2.75, .8), (1.9, 1.45), (.7, 1.8), (0, 1.86)], k, 'steel', (.38, .62, .54))
    m.box((-5.4, -5.6, H), (1.9, 1.4, 1.1), 'louver', skip='b')
    if m.lod < 2:
        for x in (-7.9, 7.9):
            m.lamp(x, 7.6, 3.6, rz=0 if x < 0 else PI)
    if m.lod == 0:
        for x in (-6.6, 6.6):
            m.box((x, 7.9, z), (1.6, 1.0, .6), 'conc', ST, top='gravel', ttop=(.2, .4, .12))


def hotel(m):
    z = m.platform(37, 37)
    WT = (.94, .92, .86)
    x0, x1, y0, y1 = -16.0, 16.0, -16.4, -6.6
    # zemin kat: lobi
    sides(m, x0 - .6, y0 - .4, x1 + .6, y1 + 2.0, z, 3.6, 8, 3, 'panelwhite', (.86, .74, .56), (.06, .06, .94, .84), only='f', inner=('glasslit', 'glass'), frames=0, sill=False)
    sides(m, x0 - .6, y0 - .4, x1 + .6, y1 + 2.0, z, 3.6, 8, 3, 'panelwhite', (.86, .74, .56), only='krl', frames=0)
    flatroof(m, x0 - .6, y0 - .4, x1 + .6, y1 + 2.0, 3.6, .4, .3, tint=(.86, .74, .56))
    # odalar: 4 kat, önde balkon
    F, fh = 4, 2.75
    for k in range(F):
        a, b = 3.6 + k * fh, 3.6 + (k + 1) * fh
        in_ = 0 if k < 2 else (k - 1) * 2.0  # üst katlar yanlardan geri çekilir
        X0, X1 = x0 + in_, x1 - in_
        n = 8 if k < 2 else 7 if k == 2 else 6
        sides(m, X0, y0, X1, y1, a, b, n, 2, 'panelwhite', WT, (.14, .02, .86, .82), only='f', inner=('glasslit', 'winA'), frames=0, sill=False)
        sides(m, X0, y0, X1, y1, a, b, n, 2, 'panelwhite', WT, only='krl', frames=0)
        m.box(((X0 + X1) / 2, y1 + .75, a - .12), (X1 - X0 + .3, 1.6, .2), 'conc', (.95, .94, .9), skip='')
        if m.lod < 2:
            m.box(((X0 + X1) / 2, y1 + 1.5, a + .08), (X1 - X0 + .3, .07, .85), 'glass', (.7, .9, .95), skip='b')
            for i in range(n + 1):
                x = X0 + (X1 - X0) * i / n
                m.box((x, y1 + .75, a + .08), (.16, 1.5, fh - .2), 'panelwhite', WT, skip='b')
        if k in (1, 2, 3):
            nx = 0 if k == 1 and F > 2 else 2.0
            flatroof(m, X0, y0, X1, y1, b, .35, .25, tint=WT) if k == 3 or nx == 0 or k == 2 else None
    top = 3.6 + F * fh
    m.box((0, -11.5, top), (7.0, 5.0, 1.3), 'panelwhite', WT, 'roofbit', WHITE, side={'f': 'winB'})
    band(m, -12.0, y0, 12.0, y1, top - .42, top - .05, TEAM, o=.1, cap=False)
    m.box((0, y1 + 3.6, 3.0), (8.0, 3.4, .35), 'conc', WT, skip='')
    band(m, -4, y1 + 1.9, 4, y1 + 5.3, 3.02, 3.33, TEAM, o=.02, only='rfl', cap=False)
    for x in (-3.4, 3.4):
        m.cyl((x, y1 + 4.9, z), (x, y1 + 4.9, 3.0), .2, n=8, reg='steel', caps='')
    m.ac(-8.2, -13, top, 2.2, 1.6, 1.1)
    m.ac(8.2, -13, top, 2.2, 1.6, 1.1)
    # havuz
    A = [(-12, 4.0), (4.0, 4.0), (7.0, 7.0), (7.0, 11.0), (4.0, 14.0), (-12, 14.0), (-14.5, 11.5), (-14.5, 6.5)]
    c = (sum(p[0] for p in A) / 8, sum(p[1] for p in A) / 8)
    prism(m, [(c[0] + (x - c[0]) * 1.1, c[1] + (y - c[1]) * 1.14) for x, y in A], [(c[0] + (x - c[0]) * 1.09, c[1] + (y - c[1]) * 1.12) for x, y in A], z, .34, 'conc', (.95, .9, .78), 'slab', (1, .96, .84))
    prism(m, A, A, .34, .37, 'panelwhite', (.8, .95, 1), 'panelwhite', POOL)
    m.quad((-9, 5.2, .39), (1, 5.2, .39), (1, 5.7, .39), (-9, 5.7, .39), 'panelwhite', (.12, .55, .66))
    # güneşlik ve şezlong
    cols = ((.80, .12, .08), (.92, .9, .84), (.05, .35, .5), (.85, .55, .08))
    for i, (x, y) in enumerate(((-12, 16.6), (-7.5, 16.6), (-3, 16.6), (1.5, 16.6), (10.4, 5), (10.4, 9), (10.4, 13))):
        parasol(m, x, y, z, 1.45, cols[i % 4])
        if m.lod == 0:
            for s in (-1, 1):
                m.push(x + s * .75, y, z, rz=0 if i < 4 else PI / 2)
                m.box((0, 0, .25), (.6, 1.6, .1), 'panelwhite', (.95, .93, .88), skip='')
                m.pop()
    # bar
    m.cyl((14.4, 14.4, z), (14.4, 14.4, 1.2), 1.7, n=12 if m.lod < 2 else 6, reg='wood', tint=(.7, .5, .3))
    m.lathe((14.4, 14.4, 2.4), [(3.0, 0), (.1, 1.8)], 12 if m.lod < 2 else 6, 'burlap', (.80, .62, .30))
    if m.lod < 2:
        m.lathe((14.4, 14.4, 2.38), [(.1, 1.8), (3.0, 0)], 12, 'burlap', (.45, .34, .18))
        for q in range(4):
            m.beam((14.4 + 2.2 * math.cos(q * PI / 2 + .8), 14.4 + 2.2 * math.sin(q * PI / 2 + .8), z), (14.4 + 2.2 * math.cos(q * PI / 2 + .8), 14.4 + 2.2 * math.sin(q * PI / 2 + .8), 2.9), .14, reg='wood', sides=3)
        for x in (-17, 17):
            m.lamp(x, -2.5, 4.5, rz=0 if x < 0 else PI)


def mine(m):
    z = m.platform(37, 37)
    # kaya tepesi ve tünel ağzı
    P = [(-17.6, -17.6), (-1.0, -17.6), (.5, -11), (-1.5, -5.2), (-9.5, -3.6), (-17.6, -4.6)]
    c = (-9.5, -11.0)
    f = lambda k, dx=0, dy=0: [(c[0] + (x - c[0]) * k + dx, c[1] + (y - c[1]) * k + dy) for x, y in P]
    prism(m, f(1), f(.82, -.4), z, 3.0, 'rock', (.62, .54, .44))
    prism(m, f(.82, -.4), f(.55, .5, -.6), 3.0, 5.4, 'rock', (.70, .62, .50))
    prism(m, f(.55, .5, -.6), f(.2, 0, -.4), 5.4, 7.0, 'rock', (.66, .60, .50), 'rock', (.6, .6, .45))
    m.push(-8.4, -3.7, z)
    m.box((0, -.9, 0), (5.2, 2.6, 4.0), 'conc', (.8, .78, .72), ch=.1)
    m.plate((0, .42, 1.6), 3.4, 3.1, 'black', t=.04)
    for sx in (-1, 1):
        m.box((sx * 1.95, .55, 0), (.4, .4, 3.4), 'wood', (.6, .45, .3), skip='b')
    m.box((0, .55, 3.3), (4.9, .45, .45), 'wood', (.6, .45, .3), skip='')
    m.plate((0, .82, 3.75), 3.4, .5, TEAM, t=.05)
    m.pop()
    # ray ve vagonlar
    for x in (-9.0, -7.8):
        m.box((x, 5.8, z), (.12, 18.6, .14), 'steel', (.5, .42, .36), skip='b')
    if m.lod < 2:
        for i in range(12 if m.lod == 0 else 6):
            m.box((-8.4, -2.8 + i * (1.55 if m.lod == 0 else 3.1), z), (2.0, .28, .08), 'wood', (.5, .4, .3), skip='b')
    for y in (3.4, 6.2):
        m.push(-8.4, y, .5)
        prism(m, [(-.6, -.9), (.6, -.9), (.6, .9), (-.6, .9)], [(-.85, -1.1), (.85, -1.1), (.85, 1.1), (-.85, 1.1)], 0, 1.1, 'rust', (.8, .7, .6))
        m.lathe((0, 0, 1.0), [(.85, 0), (.45, .45), (0, .55)], 7, 'gravel', GOLD)
        m.pop()
    # kuyu kulesi
    tx, ty = 7.5, -9.5
    for sx in (-1, 1):
        for sy in (-1, 1):
            m.truss((tx + sx * 3.0, ty + sy * 3.0, z), (tx + sx * .9, ty + sy * .9, 11.6), .5, 6 if m.lod == 0 else 2, .11, (.50, .10, .07), 'paint')
    for h, r in ((4.4, 2.25), (8.2, 1.55)):
        for q in range(4):
            a, b = q * PI / 2 + PI / 4, (q + 1) * PI / 2 + PI / 4
            k = r * math.sqrt(2)
            if m.lod < 2:
                m.beam((tx + k * math.cos(a), ty + k * math.sin(a), h), (tx + k * math.cos(b), ty + k * math.sin(b), h), .18, tint=(.50, .10, .07), reg='paint', sides=3)
    m.box((tx, ty, 11.5), (3.4, 3.4, .25), 'grate', skip='')
    for s in (-1, 1):
        k = 18 if m.lod == 0 else 10 if m.lod == 1 else 6
        m.cyl((tx + s * .6 - .1, ty, 12.6), (tx + s * .6 + .1, ty, 12.6), 1.25, n=k, reg='steel', tint=(.24, .25, .26), caps='tb')
        m.cyl((tx + s * .6 - .14, ty, 12.6), (tx + s * .6 + .14, ty, 12.6), .35, n=8, reg='paint', tint=YELLOW, caps='tb')
        if m.lod < 2:
            m.beam((tx + s * .6, ty + 1.2, 12.6), (tx + s * .6, 3.2, 3.2), .06, tint=DGREY, sides=3)
    # vinç evi
    x0, x1, y0, y1, H = 3.0, 12.0, 2.4, 8.6, 4.4
    sides(m, x0, y0, x1, y1, z, H, 4, 3, 'corr', (.56, .50, .38), (.2, .4, .8, .8), only='rl', inner=('winA', 'winB'), dep=.12, frames=0, sill=False, l2='corrwin')
    sides(m, x0, y0, x1, y1, z, H, 4, 3, 'corr', (.56, .50, .38), None, only='kf')
    gable(m, x0, y0, x1, y1, H, 1.9, .5, tint=(.52, .30, .22), wall='corr', wt=(.56, .50, .38))
    m.plate((7.5, y1 + .02, 1.8), 3.6, 3.2, 'bigdoor', tint=(.6, .5, .4), t=.1)
    # konveyör ve cevher yığını
    m.beam((tx + 2.6, ty + 1.5, 2.6), (15.4, 11.6, 6.4), 1.1, .5, 'steel', (.42, .44, .44))
    if m.lod < 2:
        for t in (.45, .85):
            px, py, pz = tx + 2.6 + (15.4 - tx - 2.6) * t, ty + 1.5 + (11.6 - ty - 1.5) * t, 2.6 + 3.8 * t
            for s in (-.7, .7):
                m.beam((px + s, py, z), (px, py, pz - .2), .16, tint=YELLOW, reg='paint', sides=3)
    k = 14 if m.lod == 0 else 9 if m.lod == 1 else 6
    m.lathe((14.0, 14.0, z), [(4.2, 0), (2.5, 1.7), (1.0, 3.2), (0, 3.7)], k, 'gravel', GOLD)
    m.lathe((5.2, 14.6, z), [(3.0, 0), (1.6, 1.3), (0, 2.1)], k, 'gravel', (.42, .38, .32))
    tank_v(m, 15.4, -2.2, z, 2.0, 5.4, (.78, .76, .70))
    if m.lod == 0:
        for i in range(4):
            m.drum(1.2 + (i % 2) * .7, 9.6 + (i // 2) * .7, z, (RED, BLUE, OCHRE, GREEN)[i])
        for x, y in ((-14, 3), (-13, 3.2), (-13.6, 4.2)):
            m.box((x, y, z), (1.0, 1.0, 1.0), 'crate')
        m.rail([(-17.6, 17.4, z), (-10.6, 17.4, z)], 1.1, 2.3, YELLOW)


def nuclear(m):
    z = m.platform(37, 37)
    k = 28 if m.lod == 0 else 16 if m.lod == 1 else 10
    # soğutma kuleleri: hiperboloit
    H = 20.6
    for i, x in enumerate((-9.6, 9.6)):
        y = -9.4
        steps = 9 if m.lod == 0 else 5 if m.lod == 1 else 3
        R = lambda t: 5.15 * math.sqrt(1 + ((t - .74) / .56) ** 2)
        prof = [(R(j / steps), 1.8 + (H - 1.8) * j / steps) for j in range(steps + 1)]
        m.lathe((x, y, 0), prof, k, 'conc', (.90, .89, .85))
        m.lathe((x, y, 0), [(r - .3, h) for r, h in prof[::-1]], k, 'conc', (.45, .45, .44))
        r = prof[-1][0]
        m.lathe((x, y, 0), [(r, H), (r - .3, H)], k, 'conc', (.8, .8, .76))
        m.lathe((x, y, 0), [(r + .05, H - 1.7), (r + .05, H - .5)], k, 'panelwhite', (.80, .10, .07))
        m.cyl((x, y, 1.9), (x, y, 2.0), prof[0][0] - .4, n=k, reg='black', caps='t', capreg='black')
        m.cyl((x, y, z), (x, y, .75), prof[0][0] + .5, n=k, reg='conc2', tint=(.7, .7, .68), caps='t', capreg='conc2')
        if m.lod < 2:
            q = 14 if m.lod == 0 else 8
            for j in range(q):
                a, b = 2 * PI * j / q, 2 * PI * (j + .5) / q
                m.beam((x + (prof[0][0] + .1) * math.cos(a), y + (prof[0][0] + .1) * math.sin(a), .7), (x + (prof[0][0] - .1) * math.cos(b), y + (prof[0][0] - .1) * math.sin(b), 1.9), .28, reg='conc', sides=3)
        m.empty('smoke' if i == 0 else 'smoke2', (x, y, H))
    # reaktör binası
    cx, cy, r = -8.2, 8.4, 6.2
    m.cyl((cx, cy, z), (cx, cy, 7.2), r, n=k, reg='conc', tint=(.93, .92, .88), caps='')
    m.lathe((cx, cy, 7.2), [(r, 0), (r * .93, 1.6), (r * .72, 3.0), (r * .4, 3.95), (0, 4.3)], k, 'panelwhite', (.90, .91, .90))
    m.lathe((cx, cy, 0), [(r + .12, 6.4), (r + .12, 7.2), (r - .02, 7.35)], k, TEAM if False else 'panelwhite', (.12, .30, .46))
    if m.lod < 2:
        for j in range(8):
            a = 2 * PI * j / 8
            m.box((cx + (r + .15) * math.cos(a), cy + (r + .15) * math.sin(a), z), (.7, .7, 6.4), 'conc', (.8, .8, .77), skip='b')
    # türbin salonu
    x0, x1, y0, y1, h = .6, 17.2, 2.4, 13.2, 6.4
    m.box(((x0 + x1) / 2, (y0 + y1) / 2, z), (x1 - x0 + .2, y1 - y0 + .2, 1.0), 'conc2', skip='b')
    sides(m, x0, y0, x1, y1, 1.1, h, 5, 3, 'corr', (.62, .70, .74), (.1, .52, .9, .84), only='krf', inner=('winA', 'winB'), dep=.12, frames=0, sill=False, l2='corrwin')
    sides(m, x0, y0, x1, y1, 1.1, h, 5, 3, 'corr', (.62, .70, .74), None, only='l')
    flatroof(m, x0, y0, x1, y1, h, .4, .25, 'roofmetal', 'steel', (.5, .54, .56), (.8, .82, .82))
    band(m, x0, y0, x1, y1, h - .6, h - .1, TEAM, o=.08, cap=False)
    m.plate((13.8, y1 + .02, 2.6), 4.2, 4.2, 'bigdoor', tint=(.62, .68, .72), t=.1)
    m.plate((4.4, y1 + .1, 2.9), 3.2, .85, 's_tehlike', t=.05)
    for i in range(4):
        m.cyl((3.2 + i * 3.8, 7.8, h), (3.2 + i * 3.8, 7.8, h + 1.1), .9, .8, 12 if m.lod < 2 else 6, 'steel', (.72, .74, .74), caps='t', capreg='grate')
    # buhar boruları, havalandırma bacası
    for i, zz in enumerate((3.4, 4.6)):
        m.pipe([(cx + r - .4, 7.2 + i * 2.2, zz), (x0 + .2, 7.2 + i * 2.2, zz)], .42, 8 if m.lod < 2 else 5, tint=(.80, .80, .78))
    m.cyl((-16.2, 15.4, z), (-16.2, 15.4, 15.6), .62, .42, 10 if m.lod < 2 else 6, 'panelwhite', (.9, .9, .88), caps='t', capreg='black')
    for a in (6.0, 12.4):
        m.cyl((-16.2, 15.4, a), (-16.2, 15.4, a + 1.4), .60 if a < 9 else .50, .56 if a < 9 else .47, 10 if m.lod < 2 else 6, 'panelwhite', (.80, .10, .07), caps='')
    # trafo sahası
    for i in range(3):
        x = 4.2 + i * 4.6
        m.box((x, 16.4, z), (2.6, 1.9, 2.0), 'paint', (.42, .50, .46), ch=.06, side={'f': 'elec'})
        for d in (-.7, 0, .7):
            insulator(m, x + d, 16.4, 2.1, .9)
    if m.lod < 2:
        m.rail([(18.2, 18.2, z), (-18.2, 18.2, z)], 1.9, 3.2, (.6, .62, .6))
        m.plate((-6, 18.25, 1.3), 1.8, .5, 's_tehlike', t=.04)
        m.plate((8, 18.25, 1.3), 1.8, .5, 's_tehlike', t=.04)
        m.ladder((cx, cy + r + .25, z), 7.2)


BUILD = {'b_market': market, 'b_fishery': fishery, 'b_bank': bank, 'b_hotel': hotel, 'b_mine': mine, 'b_nuclear': nuclear}
if __name__ == '__main__':
    run(BUILD)
