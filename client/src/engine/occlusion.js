// Donanımsal occlusion culling. Opak geçişten hemen sonra, sınır kutuları AYNI (MSAA) hedefe renk/derinlik yazmadan
// ANY_SAMPLES_PASSED_CONSERVATIVE sorgusu ile çizilir; sonuç sonraki karelerde beklemeden okunur.
// Durum: show=false yalnız (a) frustum dışı ya da (b) art arda 2 "hiç örnek geçmedi" sonucu ve sonuç tazeyse.
import * as THREE from 'three';

const HIDE_AFTER = 2, MARGIN = 0.35;

export function createOcclusion(scene, renderer, settings, lite = false) {
  const Q_HID = lite ? 3 : 40, Q_VIS = lite ? 2 : 24, STALE = lite ? 45 : 18, SLOTS = Q_HID + Q_VIS; // kare başına bütçe: gizlileri yeniden sına + görünürleri dene. Tümleşik kartta 22 sorgu ~3 ms tutuyordu (sahnenin kendisi kadar); patateste az tutulur.
  const gl = renderer.getContext(), nodes = [], fr = new THREE.Frustum(), pm = new THREE.Matrix4(), box = new THREE.Box3(), prev = new THREE.Vector3(1e9, 0, 0), prevDir = new THREE.Vector3(), dir = new THREE.Vector3(), cam = new THREE.Vector3();
  const free = []; const flight = []; // {q, n, f, gen}
  const occ = { nodes, frame: 0, enabled: true, visible: 0, occluded: 0, issued: 0, culled: 0, /** bundan uzağı sis kapatır */ far: 1e9 };
  let speed = 0, near = 0.1, on = true, every = 2;

  // Sorgu kutuları: sıradan three Mesh'leri; onBefore/AfterRender sorguyu açıp kapar, three'nin GL durumu bozulmaz.
  const geo = new THREE.BoxGeometry(2, 2, 2); geo.deleteAttribute('normal'); geo.deleteAttribute('uv');
  const mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, colorWrite: false, depthTest: true, side: THREE.DoubleSide, vertexShader: 'void main(){ gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'void main(){ gl_FragColor=vec4(1.); }' });
  const slots = []; const T = gl.ANY_SAMPLES_PASSED_CONSERVATIVE;
  for (let i = 0; i < SLOTS; i++) {
    const m = new THREE.Mesh(geo, mat); m.matrixAutoUpdate = false; m.matrixWorldAutoUpdate = false; m.frustumCulled = false; m.renderOrder = -1000; m.visible = false; m.userData.n = null; let q = null;
    m.onBeforeRender = () => { q = free.pop() || gl.createQuery(); gl.beginQuery(T, q); };
    m.onAfterRender = () => { gl.endQuery(T); const n = m.userData.n; flight.push({ q, n, f: occ.frame, gen: n.gen }); n.pending = true; };
    slots.push(m); scene.add(m);
  }

  occ.add = (o) => { const n = { x: 0, y: 0, z: 0, hx: 1, hy: 1, hz: 1, yaw: 0, r: 1, show: true, inF: false, hidden: false, zero: 0, asked: -99, seen: -99, gen: 0, pending: false, skip: false, idx: nodes.length, phase: nodes.length % 8, dyn: false, ...o }; n.r = Math.hypot(n.hx, n.hy, n.hz); nodes.push(n); return n; };
  occ.set = (n, x, y, z, hx, hy, hz, yaw = 0) => { n.x = x; n.y = y; n.z = z; n.hx = hx; n.hy = hy; n.hz = hz; n.yaw = yaw; n.r = Math.hypot(hx, hy, hz); };
  occ.remove = (n) => { const l = nodes.pop(); if (l !== n) { nodes[n.idx] = l; l.idx = n.idx; } n.gen++; n.dead = true; };
  occ.frustum = fr;
  occ.reset = () => { for (const n of nodes) { n.hidden = false; n.zero = 0; n.gen++; n.pending = false; } };

  const sphere = new THREE.Sphere();
  /** Kare başı: sonuçları oku, frustum + gizlilik kararını ver. Kamera matrisleri güncel olmalı. */
  occ.begin = (camera) => {
    occ.frame++; const f = occ.frame; const want = !!settings.v.occlusion && occ.enabled; if (want !== on) { on = want; occ.reset(); }
    for (let i = 0; i < flight.length;) { const e = flight[i]; if (!gl.getQueryParameter(e.q, gl.QUERY_RESULT_AVAILABLE)) { if (f - e.f > 60) { gl.deleteQuery(e.q); e.n.pending = false; flight.splice(i, 1); } else i++; continue; }
      const any = gl.getQueryParameter(e.q, gl.QUERY_RESULT); free.push(e.q); flight.splice(i, 1); const n = e.n; if (n.dead || n.gen !== e.gen) continue; n.pending = false; n.seen = e.f; if (any) { n.zero = 0; n.hidden = false; } else if (++n.zero >= HIDE_AFTER) n.hidden = true; }
    cam.setFromMatrixPosition(camera.matrixWorld); speed = cam.distanceTo(prev); camera.getWorldDirection(dir); const turn = dir.dot(prevDir); prevDir.copy(dir); prev.copy(cam);
    if (speed > 40 || turn < 0.7) occ.reset(); // ışınlanma ya da kesme: hepsi görünür say
    near = camera.near; pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); fr.setFromProjectionMatrix(pm, THREE.WebGLCoordinateSystem, camera.reversedDepth);
    let vis = 0, hid = 0, cul = 0;
    for (const n of nodes) {
      sphere.center.set(n.x, n.y, n.z); sphere.radius = n.r; const d = Math.hypot(n.x - cam.x, n.y - cam.y, n.z - cam.z); n.d = d;
      let inF = fr.intersectsSphere(sphere) && d - n.r < Math.min(n.maxD || 1e9, occ.far);
      if (inF && !n.yaw) { box.min.set(n.x - n.hx, n.y - n.hy, n.z - n.hz); box.max.set(n.x + n.hx, n.y + n.hy, n.z + n.hz); inF = fr.intersectsBox(box); }
      if (!inF) { n.inF = false; n.show = false; cul++; continue; }
      if (!n.inF) { n.inF = true; n.hidden = false; n.zero = 0; n.gen++; n.pending = false; n.asked = -99; } // frustuma yeni girdi: görünür say, hemen sor
      const m = pad(n), px = n.x - cam.x, pz = n.z - cam.z, c = n.yaw ? Math.cos(n.yaw) : 1, s = n.yaw ? Math.sin(n.yaw) : 0;
      n.inside = Math.abs(c * px - s * pz) < n.hx + m + near + 1 && Math.abs(n.y - cam.y) < n.hy + m + near + 1 && Math.abs(s * px + c * pz) < n.hz + m + near + 1;
      if (n.inside || n.skip || !on) { n.hidden = false; n.zero = 0; } else if (n.hidden && f - n.seen > STALE) { n.hidden = false; n.zero = 1; } // bütçe yetmediyse güvenli tarafta kal
      n.show = !n.hidden; if (!n.skip) { if (n.show) vis++; else hid++; }
    }
    occ.visible = vis; occ.occluded = hid; occ.culled = cul; every = Math.max(2, Math.min(9, Math.ceil(hid / Q_HID)));
  };
  // Kamera hızlandıkça kutu şişer: sorgu gecikmesi (aralık + ≈2 kare) boyunca açığa çıkabilecek nesneler erken görünür olur.
  const pad = (n) => MARGIN + Math.min(15, speed * (every + 2)) + (n.dyn ? 0.4 : 0);

  let cursor = 0, hCur = 0, eff = 1, effAt = 0; // eff: sorgu bütçesi; engelin az olduğu yerde boşuna sorulmaz (tümleşik kartta sorgu pahalıdır)
  /** Bu karede sorgulanacakları seçer: önce gizliler (her kare), sonra süresi gelen görünürler (dönüşümlü). */
  occ.schedule = () => {
    for (const s of slots) s.visible = false; occ.issued = 0; if (!on || !nodes.length) return; const f = occ.frame; if (f - effAt > 45) { effAt = f; const r = occ.occluded / (occ.visible + occ.occluded + 1); eff += (Math.max(0.2, Math.min(1, r * 5)) - eff) * 0.5; } const QV = Math.max(2, Math.round(Q_VIS * eff)); let k = 0, hl = 0;
    const put = (n) => { const s = slots[k++], m = pad(n), e = s.matrixWorld.elements, c = Math.cos(n.yaw), q = Math.sin(n.yaw), X = n.hx + m, Y = n.hy + m, Z = n.hz + m; e[0] = c * X; e[1] = 0; e[2] = -q * X; e[4] = 0; e[5] = Y; e[6] = 0; e[8] = q * Z; e[9] = 0; e[10] = c * Z; e[12] = n.x; e[13] = n.y; e[14] = n.z; e[3] = e[7] = e[11] = 0; e[15] = 1; s.userData.n = n; s.visible = true; n.asked = f; };
    const N = nodes.length; cursor %= N; let last = cursor;
    for (let i = 0; i < N && k < Q_HID; i++) { const n = nodes[(hCur + i) % N]; hl = i; if (n.inF && n.hidden && !n.pending && !n.skip && f - n.asked >= every) put(n); }
    hCur = (hCur + hl + 1) % N;
    const lim = k + QV;
    for (let i = 0; i < N && k < lim; i++) { const j = (cursor + i) % N, n = nodes[j]; last = j; if (!n.inF || n.hidden || n.pending || n.skip || n.inside) continue; if (f - n.asked >= (n.zero ? 1 : n.d > 900 ? 14 : 7 + (n.idx & 3))) put(n); }
    cursor = last + 1; occ.issued = k;
  };
  occ.dispose = () => { for (const e of flight) gl.deleteQuery(e.q); for (const q of free) gl.deleteQuery(q); };
  return occ;
}
