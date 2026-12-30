# Muhimmat: missile, torpedo, bomb + ucaklarin tasidigi basit kopyalar
from air_lib import *


def fins(b, key, y, n, r0, r1, c0, c1, sweep, t=.012, surf='skin', phase=45, nc=(4, 2, 1), scale=1.0, share=True, te=0.0):
    """n kanatcik; y: kok hucum kenari."""
    for i in range(n):
        a = math.radians(phase + 360 * i / n); S = A3(math.cos(a), 0, math.sin(a)); N = A3(-math.sin(a), 0, math.cos(a))
        b.wing(key, [(r0, y, c0, t), (r1 * .97, y - sweep, c1, t * .8), (r1, y - sweep - .01, c1 * .97, t * .25)], S=S, N=N, nc=nc, surf=surf, scale=scale, share=share, caps=(False, False))


def aam(b, key='aam', L=3.0, r=.075, scale=.8, small=True):
    """kanat altinda tasinan hava-hava fuzesi (paylasimli UV)"""
    h = L / 2
    b.lathe(key, [(-h, .0), (-h, r * .8), (-h + .03, r), (h - .42, r), (h - .25, r * .86), (h - .1, r * .55), (h - .02, r * .3), (h, 0)], segs=(10, 6, 4),
            surf=['black', 'dark', 'white', 'white', 'steel', 'steel', 'lens'], scale=scale, share=True)
    if b.lod < 2:
        fins(b, key + 'fa', -h + .42, 4, r * .9, .27, .36, .2, .16, surf='white', scale=scale, nc=(2, 1, 1), t=.014)
        fins(b, key + 'fb', h - .5, 4, r * .9, .2, .2, .06, .14, surf='white', scale=scale, nc=(2, 1, 1), t=.012)


def dumb(b, key='bmb', L=2.2, r=.15, scale=.8, surf='olive'):
    h = L / 2
    b.lathe(key, [(-h, 0), (-h, .06), (-h + .5, .1), (-.35, r * .95), (.0, r), (.45, r * .95), (h - .3, r * .66), (h - .06, .05), (h, 0)], segs=(12, 7, 4),
            surf=['dark'] + [surf] * 5 + ['steel', 'dark'], scale=scale, share=True)
    if b.lod < 2: fins(b, key + 'f', -h + .5, 4, .06, .21, .48, .3, .15, surf=surf, scale=scale, nc=(2, 1, 1), t=.014)


# ---------------------------------------------------------------- bagimsiz modeller
def missile(b):
    r = .09; q = b.lod
    b.lathe('body', [(-1.5, .062), (-1.47, .084), (-1.44, r), (-1.0, r), (-.55, r), (.1, r), (.62, r), (.9, r), (1.12, r * .9), (1.3, r * .66), (1.42, r * .42), (1.44, r * .4), (1.475, r * .27), (1.5, 0)],
            segs=(24, 10, 5), surf=['steel', 'steel'] + ['skin'] * 6 + ['radome'] * 2 + ['steel', 'lens', 'lens'], brk=(3, 6), spec=dict(a=[-1.0, -.55, .1, .62, .9], b=[0], rv=.028, ro=.012, w=.004, hatch=.0))
    b.lathe('noz', [(-1.38, 0), (-1.38, .03), (-1.42, .034), (-1.5, .062)], segs=(18, 8, 4), surf=['hot', 'hot', 'nozzle'], inside=True)
    fins(b, 'tail', -.92, 4, .085, .34, .46, .24, .2, t=.02, nc=(6, 2, 1), share=False)
    fins(b, 'can', .78, 4, .085, .25, .24, .08, .17, t=.018, nc=(6, 2, 1), share=False)
    if q < 2:
        # yalpa dengeleyiciler ve ray pabuclari
        for i in range(4):
            a = math.radians(45 + 90 * i)
            b.lathe(f'rol{i}', [(-.03, 0), (-.03, .022), (.03, .022), (.03, 0)], O=A3(.32 * math.cos(a), -1.36, .32 * math.sin(a)), ax=(math.cos(a), 0, math.sin(a)), segs=(8, 5), surf='steel')
        for i, y in enumerate((.35, -.5, -1.1)): b.box(f'lug{i}', (0, y, .098), (.035, .1, .025), .006, 'steel')
        b.box('cond', (0, -.25, -.093), (.03, 1.1, .02), .005, 'skin')
    b.empty('exhaust', (0, -1.5, 0))


def p_missile(c, ao):
    c.base(); m = c.sel('skin'); c.mix(m, '#c9cbc8'); c.mix(c.sel('radome'), '#7d8184'); c.panels(line=.6, rivet=.6, var=.05)
    y = c.P[:, 1]; k = c.keys('body')
    for a, w, h in ((.72, .035, '#c69a1c'), (-.35, .05, '#7a4a22'), (.66, .012, '#1b1b1b')): c.mix(k & (abs(y - a) < w), h, .92)
    for s in (1, -1):
        c.text('TEHLİKE', (s * .09, .32, 0), (s, 0, 0), (0, 0, 1), .05, col='#a02018', depth=.05)
        c.text('KALDIRMA NOKTASI', (s * .09, -.12, .02), (s, 0, 0), (0, 0, 1), .028, col='#202224', depth=.05); c.text('HHF-3  S/N 0417', (s * .09, -.75, 0), (s, 0, 0), (0, 0, 1), .034, col='#202224', depth=.05)
    c.finish(ao, grime=.35)
    s = sm(-y, 1.1, 1.5) * sm(c.noise(9, 2, (1, .3, 1)), .3, .7); c.dark(s, .75); c.rough += s * .2
    c.rough -= .08 * c.sel('skin')


def torpedo(b):
    r = .2667; q = b.lod
    b.lathe('body', [(-2.12, .11), (-2.0, .135), (-1.7, .192), (-1.35, .24), (-1.0, .262), (-.6, r), (.5, r), (1.55, r), (2.2, r), (2.42, .252), (2.58, .21), (2.68, .15), (2.735, .075), (2.75, 0)],
            segs=(28, 14, 7), surf=['steel'] + ['skin'] * 9 + ['black'] * 3, brk=(4, 6), spec=dict(a=[-1.7, -1.0, -.6, .5, 1.55, 2.2], b=[.25, .75], rv=.04, ro=.02, w=.006, hatch=.3))
    b.lathe('hub', [(-2.72, 0), (-2.7, .05), (-2.6, .075), (-2.42, .1), (-2.12, .112)], segs=(16, 9, 5), surf='brass')
    # zit donuslu iki pervane
    for k, (y, d, nb) in enumerate(((-2.22, 1, 6), (-2.42, -1, 5))):
        with b.part(f'prop_{k + 1}', (0, y, 0)):
            if q < 2:
                b.lathe(f'ph{k}', [(-.06, .098 - .01 * k), (-.06, .108 - .008 * k), (.06, .116 - .006 * k), (.06, .1)], O=(0, y, 0), segs=(16, 9), surf='brass')
                for i in range(nb):
                    a = 2 * math.pi * i / nb; e = A3(math.cos(a), 0, math.sin(a)); t = A3(-math.sin(a), 0, math.cos(a)); n = 6 if q == 0 else 3; P = []
                    for j in range(n):
                        f = j / (n - 1); rr = .09 + .165 * f; w = .055 * math.sin(math.pi * (.22 + .72 * f)) + .01; pit = math.radians(62 - 34 * f) * d; sk = .05 * f * f
                        u = t * math.cos(pit) + A3(0, 1, 0) * math.sin(pit); mid = e * rr - t * sk * d; nn = np.cross(u, e)
                        P.append([mid + u * w + A3(0, y, 0), mid + nn * .008 * (1 - f * .7) + A3(0, y, 0), mid - u * w + A3(0, y, 0)])
                    P = np.array(P); uv = np.stack([np.tile([-.055, 0, .055], (n, 1)), np.tile(np.linspace(0, .165, n)[:, None], (1, 3))], -1); nn0 = np.cross(P[0, 0] - P[0, 2], e)
                    b.add(f'bl{k}a', P, grid_faces(n, 3), uv, None, 'brass', None, 1.0, ref=nn0, share=True); b.add(f'bl{k}b', P - nn0 / np.linalg.norm(nn0) * .004, grid_faces(n, 3), uv, None, 'brass', None, 1.0, ref=-nn0, share=True)
    fins(b, 'fin', -1.42, 4, .16, .30, .5, .42, .1, t=.026, phase=0, share=False, nc=(6, 3, 1))
    if q < 2:
        for i in range(4):  # dumen
            a = math.radians(90 * i); S = A3(math.cos(a), 0, math.sin(a)); N = A3(-math.sin(a), 0, math.cos(a))
            b.wing(f'rud{i}', [(.14, -1.935, .13, .02), (.295, -1.945, .12, .018)], S=S, N=N, nc=(4, 2, 1), surf='steel')
        for i in range(8):
            a = math.radians(22.5 + 45 * i); b.box(f'vent{i}', (.262 * math.cos(a), -.8, .262 * math.sin(a)), (.05, .12, .02), .005, 'steel', R=R3('y', -math.degrees(a) + 90), share=False)
        for i, y in enumerate((.9, -.2)): b.box(f'lug{i}', (0, y, r + .01), (.06, .16, .04), .01, 'steel')
    b.empty('exhaust', (0, -2.72, 0))


def p_torpedo(c, ao):
    c.base(); m = c.sel('skin'); c.mix(m, '#2f4238'); y = c.P[:, 1]; k = c.keys('body') & m
    c.mix(k & (y > 1.55), '#b05a1c'); c.mix(k & (abs(y - 1.52) < .03), '#d8d8d2'); c.mix(k & (abs(y - .5) < .04), '#c69a1c'); c.panels(line=.6, rivet=.6, var=.05)
    for s in (1, -1):
        c.text('T-533', (s * r_t, .95, .02), (s, 0, 0), (0, 0, 1), .16, col='#dadad2', depth=.12); c.text('HARP BAŞLIĞI', (s * r_t, 1.9, 0), (s, 0, 0), (0, 0, 1), .07, col='#1a1a1a', depth=.12)
        c.text('YAKIT DOLUM', (s * r_t, -.35, .05), (s, 0, 0), (0, 0, 1), .05, col='#dadad2', depth=.1); c.text('KALDIRMA', (s * r_t * .7, .0, r_t * .7), (s, 0, 1), (-s, 0, 1), .045, col='#c69a1c', depth=.1)
    c.finish(ao, grime=.4, wear=.5); s = sm(c.noise(3, 3, (1, .25, 1)), .5, .8); c.mix(s * c.sel('skin', 'steel'), '#6d6a52', .25); c.rough -= .1 * c.sel('skin')


r_t = .2667


def bomb(b):
    q = b.lod
    b.lathe('body', [(-.62, .098), (-.5, .118), (-.3, .14), (-.05, .15), (.2, .15), (.45, .142), (.68, .12), (.86, .088), (.98, .055)], segs=(24, 10, 5), surf='skin', spec=dict(a=[-.5, .75], b=[], w=.006, hatch=0, rivet=True, rv=.04, ro=.014))
    b.lathe('fuze', [(.98, .055), (.985, .044), (1.06, .036), (1.07, .026), (1.1, .022), (1.1, 0)], segs=(16, 6, 3), surf=['steel', 'brass', 'steel', 'brass', 'dark'])
    b.lathe('tail', [(-1.1, 0), (-1.1, .055), (-1.06, .066), (-.68, .1), (-.62, .1)], segs=(20, 9, 4), surf=['dark', 'steel', 'skin', 'steel'], spec=dict(a=[-.7], b=[.25, .75], w=.005, hatch=0, rv=.04, ro=.012))
    fins(b, 'fin', -.66, 4, .07, .215, .42, .27, .13, t=.02, nc=(6, 2, 1), share=False)
    if q < 2:
        for i, y in enumerate((.19, -.17)):
            b.lathe(f'boss{i}', [(0, .03), (.012, .03), (.014, 0)], O=(0, y, .147), ax=(0, 0, 1), segs=(10, 6), surf='steel')
            t = np.linspace(0, math.pi, 7 if q == 0 else 4); b.pipe(f'lug{i}', [(0, y + .03 * math.cos(a), .155 + .036 * math.sin(a)) for a in t], .008, segs=(6, 4), surf='steel', caps=False)
        for i in range(4):
            a = math.radians(45 + 90 * i); S = A3(math.cos(a), 0, math.sin(a)); N = A3(-math.sin(a), 0, math.cos(a)); b.wing(f'wdg{i}', [(.12, -1.0, .1, .035), (.2, -1.0, .1, .035)], S=S, N=N, nc=(3, 2, 1), surf='steel')


def p_bomb(c, ao):
    c.base(); c.mix(c.sel('skin'), '#4a4f35'); y = c.P[:, 1]; k = c.keys('body')
    c.panels(line=.6, rivet=.6, var=.03); c.mix(k & (abs(y - .7) < .035), '#d3a417', .95); c.mix(k & (abs(y - .6) < .012), '#d3a417', .95)
    for s in (1, -1):
        c.text('250 KG  GENEL MAKSAT', (s * .15, .0, .0), (s, 0, 0), (0, 0, 1), .05, col='#d3a417', depth=.08); c.text('LOT 26-114  CANLI', (s * .15, .02, -.07), (s, 0, -.3), (0, 0, 1), .032, col='#d3a417', depth=.08)
    c.finish(ao, grime=.4, wear=.8)


MODELS = {
    'missile': dict(build=missile, paint=p_missile, res=512, ao_dist=.25, quality=92),
    'torpedo': dict(build=torpedo, paint=p_torpedo, res=1024, ao_dist=.4, quality=88),
    'bomb': dict(build=bomb, paint=p_bomb, res=512, ao_dist=.25, quality=92),
}
