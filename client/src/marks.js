// Harita işaretleri: kendi işaretlerim tarayıcıda saklanır, müttefiklerinki iki dakika görünür.
export const MARK_COLOR = '#7ff0c8', MARK_MAX = 9, ALLY_LIFE = 120;
export function bindMarks(store, net, settings, box = globalThis.localStorage) {
  const key = () => `ada.marks.${store.accountId}.${store.nationId}`, own = () => store.marks.filter((m) => m.mine);
  const save = () => { try { box?.setItem(key(), JSON.stringify(own().map((m) => [m.n, m.x, m.z]))); } catch { /* depolama kapalı olabilir */ } store.emit('marks'); };
  store.marks = [];
  /** Yeni işaret; {ok, m, seen} ya da {ok:false, err} */
  store.addMark = async (x, z) => {
    if (own().length >= MARK_MAX) return { ok: false, err: `En çok ${MARK_MAX} işaret koyabilirsin` }; const used = new Set(own().map((m) => m.n)); let n = 1; while (used.has(n)) n++;
    const m = { n, x: Math.round(x), z: Math.round(z), mine: true, name: `İşaret ${n}`, color: MARK_COLOR }; store.marks.push(m); save();
    const r = settings.v.shareMarks ? await net.act('mark', { x: m.x, z: m.z }) : null; return { ok: true, m, seen: r?.ok ? r.data?.seen || 0 : 0 };
  };
  store.dropMark = (m) => { const i = store.marks.indexOf(m); if (i >= 0) { store.marks.splice(i, 1); save(); } };
  store.clearMarks = () => { store.marks = store.marks.filter((m) => !m.mine); save(); };
  /** r metre içindeki en yakın kendi işaretim */
  store.markNear = (x, z, r) => { let b = null, bd = r; for (const m of store.marks) if (m.mine) { const d = Math.hypot(m.x - x, m.z - z); if (d <= bd) { bd = d; b = m; } } return b; };
  /** Süresi dolan müttefik işaretlerini ayıklar */
  store.liveMarks = () => { const t = net.time(); if (store.marks.some((m) => m.until < t)) { store.marks = store.marks.filter((m) => !(m.until < t)); store.emit('marks'); } return store.marks; };
  net.on('hello', () => { let l = []; try { l = JSON.parse(box?.getItem(key()) || '[]'); } catch { /* bozuk kayıt */ } store.marks = (Array.isArray(l) ? l : []).filter((q) => Array.isArray(q) && q.length === 3 && q.every(Number.isFinite)).slice(0, MARK_MAX).map(([n, x, z]) => ({ n, x, z, mine: true, name: `İşaret ${n}`, color: MARK_COLOR })); store.emit('marks'); });
  net.on('mark', (m) => { const L = store.marks.filter((q) => q.from === m.from); if (L.length >= 3) store.marks.splice(store.marks.indexOf(L[0]), 1); store.marks.push({ x: m.x, z: m.z, from: m.from, name: m.name, color: m.color, until: net.time() + ALLY_LIFE }); store.emit('marks', m); });
}
