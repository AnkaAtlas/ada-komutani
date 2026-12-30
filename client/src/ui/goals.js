// Hedef rehberi: her hedef duruma bakıp kendiliğinden tamamlanır; bir kez tamamlanan geri açılmaz.
const has = (s, t) => (s.mine()?.buildings || []).some((b) => b.type === t && b.doneAt <= Date.now() / 1000 + 1);
const built = (t) => (s) => [has(s, t) ? 1 : 0, 1];
const owns = (t) => (s) => [(s.me?.units?.[t] || 0) > 0 || s.you?.vehType === t ? 1 : 0, 1];
const hq = (l) => (s) => [Math.min(l, s.mine()?.hqLevel || 1), l];
export const GOALS = [
  { id: 'kill3', name: 'Cephede 3 düşman yen', tip: 'Cephe Adası\'nda vurduğun her düşman para kazandırır. Üssündeysen haritadan cepheye geç.', app: 'map', p: (s) => [Math.min(3, s.me?.stats?.kills || 0), 3] },
  { id: 'oil', name: 'Petrol kuyusu kur', tip: 'İnşaat > Ekonomi. Dakikada 60 dolar getirir.', app: 'build', p: built('oil') },
  { id: 'fill5', name: 'Denizden 5 kare doldur', tip: 'İnşaat > Denizi doldur. Kıyıya bitişik kareleri seç.', app: 'build', p: (s, m) => { const n = s.mine(); if (!n) return [0, 5]; m.land ??= n.landCount ?? 37; return [Math.max(0, Math.min(5, (n.landCount ?? 37) - Math.min(m.land, 40))), 5]; } },
  { id: 'wf', name: 'Tank fabrikası kur', tip: 'Kara araçları burada üretilir. 2x2 kare yer ister.', app: 'build', p: built('warfactory') },
  { id: 'jeep', name: 'Zırhlı cip al', tip: 'Ordu > Kara. Aldıktan sonra "Araca bin" ile sür.', app: 'army', p: owns('jeep') },
  { id: 'power', name: 'Enerji santrali kur', tip: 'Enerji yetmezse gelir ve savunma düşer.', app: 'build', p: built('power') },
  { id: 'invest', name: 'İlk yatırımını yap', tip: 'Borsadan hisse ya da vadeli tahvil al.', app: 'invest', p: (s) => [Object.keys(s.me?.stocks || {}).length || s.me?.bonds?.length ? 1 : 0, 1] },
  { id: 'ally', name: 'Bir müttefik edin', tip: 'Diplomat ve tüccar devletler teklife daha sıcak bakar.', app: 'diplo', p: (s) => { for (const n of s.nations.values()) if (s.relTo(n.id).status === 'ally') return [1, 1]; return [0, 1]; } },
  { id: 'hq2', name: 'Karargâhı 2. seviyeye çıkar', tip: 'Liman, tank, radar ve sanayi açılır.', app: 'base', p: hq(2) },
  { id: 'port', name: 'Liman kur', tip: 'Kıyıya bitişik kurulur, deniz araçlarını üretir.', app: 'build', p: built('port') },
  { id: 'patrol', name: 'Hücumbot al', tip: 'Ordu > Deniz.', app: 'army', p: owns('patrol') },
  { id: 'aa', name: 'Uçaksavar topu kur', tip: 'Radarla birlikte menzili artar.', app: 'build', p: built('flak') },
  { id: 'hq3', name: 'Karargâhı 3. seviyeye çıkar', tip: 'Hava gücü ve SAM bataryası açılır.', app: 'base', p: hq(3) },
  { id: 'airbase', name: 'Hava üssü kur', tip: '3x12 karelik düz arazi ister; önce denizi doldur.', app: 'build', p: built('airbase') },
  { id: 'fighter', name: 'Savaş uçağı al ve uç', tip: 'Ordu > Hava > Araca bin.', app: 'army', p: (s) => [s.you?.vehType === 'fighter' ? 1 : 0, 1] },
  { id: 'win', name: 'Bir savaş kazan', tip: 'Düşman karargâhını yık; hazinesinin dörtte biri senin olur.', app: 'diplo', p: (s) => [Math.min(1, s.me?.stats?.wins || 0), 1] },
];
export function createGoals(store, onDone) {
  let key = '', mem = { done: [] };
  const load = () => { key = 'ada.goals.' + store.nationId; try { mem = JSON.parse(localStorage.getItem(key)) || { done: [] }; } catch { mem = { done: [] }; } mem.done ||= []; };
  return {
    /** Sıradaki hedef: {goal, cur, max, index, next} | null */
    check() {
      if (!store.nationId || !store.me) return null; if (key !== 'ada.goals.' + store.nationId) load(); let ch = false, out = null; const land = mem.land;
      for (const g of GOALS) { if (mem.done.includes(g.id)) continue; const [cur, max] = g.p(store, mem); if (cur >= max) { mem.done.push(g.id); ch = true; onDone(g); continue; } if (!out) out = { goal: g, cur, max, index: GOALS.indexOf(g) }; }
      if (out) out.next = GOALS.find((g) => g !== out.goal && !mem.done.includes(g.id)); if (ch || land !== mem.land) localStorage.setItem(key, JSON.stringify(mem)); return out;
    },
    done: () => mem.done, count: GOALS.length,
  };
}
