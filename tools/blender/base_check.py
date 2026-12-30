# GLB denetimi: düğüm adı, ölçü, yön, üçgen, malzeme, UV, sarım yönü, boyut. blender -b --factory-startup -P base_check.py
import json
import os
import struct
import sys
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
D = os.path.join(ROOT, 'client', 'public', 'models')
# ad: (genişlik x, derinlik z, üst sınır y, L0 bütçe, hareketli parçalar, boş düğümler)
SPEC = {
    'b_hq': (40, 40, 14, 6000, [], ['L0_flag']), 'b_oil': (20, 20, 12, 6000, ['pump'], ['L0_smoke']), 'b_power': (20, 20, 11, 6000, [], ['L0_smoke']),
    'b_barracks': (40, 20, 7, 6000, [], []), 'b_bunker': (20, 20, 4, 6000, ['turret', 'barrel'], ['L0_muzzle']), 'b_warfactory': (40, 40, 10, 6000, [], []),
    'b_industry': (40, 40, 13, 6000, [], ['L0_smoke', 'L0_smoke2']), 'b_port': (40, 40, 10, 6000, ['crane'], []), 'b_coastgun': (20, 20, 6, 6000, ['turret', 'barrel'], ['L0_muzzle']),
    'b_airbase': (60, 240, 20, 9000, [], []), 'b_satellite': (40, 40, 14, 6000, ['radar'], []), 'b_scaffold': (20, 20, 10, 6000, [], []),
    'b_market': (20, 20, 8, 6000, [], []), 'b_fishery': (20, 20, 8, 6000, [], []), 'b_bank': (20, 20, 10, 6000, [], []), 'b_hotel': (40, 40, 16, 7000, [], []),
    'b_mine': (40, 40, 14, 6000, [], []), 'b_nuclear': (40, 40, 21, 6000, [], ['L0_smoke', 'L0_smoke2']),
    'p_crate': (2, 2, 2, 1500, [], []), 'p_container': (2.5, 6.1, 2.6, 1500, [], []), 'p_sandbag': (4, 1.2, 1.2, 1500, [], []), 'p_ruin': (10, 8, 5, 1500, [], []),
    'p_rock': (5, 4.4, 3.4, 1500, [], []), 'p_barrier': (3, .7, 1.1, 1500, [], []), 'p_tower': (4, 4, 11, 1500, [], []),
}
CT = {5126: np.float32, 5121: np.uint8, 5123: np.uint16, 5125: np.uint32}
NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}


def check(name):
    w, d, h, budget, parts, empties = SPEC[name]
    err = []
    p = os.path.join(D, name + '.glb')
    b = open(p, 'rb').read()
    mag, ver, ln = struct.unpack('<4sII', b[:12])
    if mag != b'glTF' or ln != len(b):
        err.append('başlık')
    jl = struct.unpack('<I', b[12:16])[0]
    g = json.loads(b[20:20 + jl])
    bin_ = b[28 + jl:]

    def acc(i):
        a = g['accessors'][i]
        v = g['bufferViews'][a['bufferView']]
        n = NC[a['type']]
        return np.frombuffer(bin_, CT[a['componentType']], a['count'] * n, v['byteOffset']).reshape(-1, n)
    names = {n['name']: i for i, n in enumerate(g['nodes'])}
    par = {c: i for i, n in enumerate(g['nodes']) for c in n.get('children', [])}

    def pos(i):
        o = np.zeros(3)
        while i is not None:
            o = o + np.array(g['nodes'][i].get('translation', [0, 0, 0]))
            i = par.get(i)
        return o
    for l in ('L0', 'L1', 'L2'):
        if l + '_body' not in names:
            err.append(l + '_body yok')
    for q in parts:
        for l in ('L0', 'L1'):
            if f'{l}_{q}' not in names:
                err.append(f'{l}_{q} yok')
    if 'barrel' in parts and par.get(names['L0_barrel']) != names['L0_turret']:
        err.append('barrel turret altında değil')
    for q in empties:
        if q not in names:
            err.append(q + ' yok')
    mats = {m['name'] for m in g['materials']}
    if mats - {'BaseAtlas', 'TeamColor', 'Glass', 'Emissive'} or len(mats) > 3:
        err.append('malzeme')
    tri = [0, 0, 0]
    lo, hi = np.full((3, 3), 1e9), np.full((3, 3), -1e9)
    bad = tot = 0
    draws = [0, 0, 0]
    for n, i in names.items():
        node = g['nodes'][i]
        if 'mesh' not in node:
            continue
        l = int(n[1])
        o = pos(i)
        for pr in g['meshes'][node['mesh']]['primitives']:
            draws[l] += 1
            A = pr['attributes']
            P, N, U, C = acc(A['POSITION']), acc(A['NORMAL']), acc(A['TEXCOORD_0']), acc(A['COLOR_0'])
            I = acc(pr['indices']).reshape(-1, 3)
            tri[l] += len(I)
            if not (np.isfinite(P).all() and np.isfinite(N).all()) or U.min() < 0 or U.max() > 1 or I.max() >= len(P):
                err.append('veri ' + n)
            fn = np.cross(P[I[:, 1]] - P[I[:, 0]], P[I[:, 2]] - P[I[:, 0]])
            s = (fn * N[I].sum(1)).sum(1)
            bad += int((s < 0).sum())
            tot += len(I)
            lo[l], hi[l] = np.minimum(lo[l], P.min(0) + o), np.maximum(hi[l], P.max(0) + o)
    if bad:
        err.append(f'ters yüz {bad}/{tot}')
    e = .12
    for l in range(3):
        if hi[l][0] > w / 2 + e or lo[l][0] < -w / 2 - e or hi[l][2] > d / 2 + e or lo[l][2] < -d / 2 - e:
            err.append(f'L{l} taban taşması x[{lo[l][0]:.2f},{hi[l][0]:.2f}] z[{lo[l][2]:.2f},{hi[l][2]:.2f}]')
        if hi[l][1] > h + .1:
            err.append(f'L{l} yükseklik {hi[l][1]:.2f}>{h}')
    if tri[0] > budget:
        err.append(f'L0 bütçe {tri[0]}>{budget}')
    # yön: namlu/ön öğe -Z'de olmalı
    if 'L0_muzzle' in names and pos(names['L0_muzzle'])[2] > -1:
        err.append('namlu -Z yönünde değil')
    sz = len(b) / 1024
    if sz > 2500:
        err.append('boyut')
    s = hi[0] - lo[0]
    print(f'{name:13s} {tri[0]:5d}/{tri[1]:5d}/{tri[2]:4d}  {s[0]:6.1f} x {s[2]:6.1f} x {hi[0][1]:5.1f} m  çizim {draws[0]}/{draws[1]}/{draws[2]}  {sz:5.0f} KB  {"TAMAM" if not err else "SORUN: " + "; ".join(err)}')
    return not err


ok = [check(n) for n in SPEC if os.path.exists(os.path.join(D, n + '.glb')) or print(n, 'EKSİK')]
print('SONUÇ', sum(ok), '/', len(SPEC))
