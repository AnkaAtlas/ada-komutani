// Diplomasi: devlet listesi, ilişki işlemleri, savaş onayı, casusluk. Harita da bu dosyadaki işlem düğmelerini kullanır.
import { AI_PERSONALITIES, WAR_PREP, SPY_COST, SPY_DURATION, RANKS, rankOf, BUILDINGS, UNITS, UNIT_TYPES, BRANCHES, FRONT_ZONE, MAX_SAFE_AMOUNT } from '../../../../shared/config.js';
import { h, icon, button, stepper, segmented, sync, setText, setOff, show, money, num, dur, REL, flag, setFlag, setAttr, fold } from '../dom.js';

const FILT = { all: 'Hepsi', ally: 'Müttefik', enemy: 'Düşman', war: 'Savaş', human: 'Oyuncu', ai: 'Yapay zekâ' };
const ORDER = { war: 0, enemy: 1, ally: 2, peace: 3 };
const intelData = new Map(); // devlet id -> son casus uydu verisi
export const relTag = () => { const i = h('span', { class: 'rti' }), t = h('span'), e = h('span', { class: 'reltag' }, i, t); e.set = (s, text) => { if (e._s !== s) { e._s = s; e.className = 'reltag r-' + s; i.replaceChildren(icon(REL[s].ic)); } setText(t, text || REL[s].name); }; return e; };
export const kindOf = (n) => (n.eliminated && !n.owner ? 'Yok edilmiş ada' : n.owner ? 'Ele geçirilmiş ada' : n.isAI ? AI_PERSONALITIES[n.personality]?.name || 'Yapay zekâ' : n.online ? 'Oyuncu, çevrimiçi' : 'Oyuncu, çevrimdışı');
const repWord = (r) => (r >= 75 ? 'güvenilir' : r >= 45 ? 'tarafsız' : r >= 20 ? 'şüpheli' : 'hain');

/** Savaş onayı: sonuçları tek tek söyler */
export async function askWar(ctx, btn, id) {
  const { store, net, act } = ctx, n = store.nations.get(id), r = store.relTo(id), now = net.time(); if (!n) return;
  const allies = [...store.nations.values()].filter((o) => !o.owner && !o.eliminated && o.id !== id && o.id !== store.nationId && store.rel(id, o.id).status === 'ally'), mineA = [...store.nations.values()].filter((o) => !o.owner && !o.eliminated && store.relTo(o.id).status === 'ally' && o.id !== id), betray = r.status === 'ally', lines = [`Çatışma ${WAR_PREP} sn hazırlıktan sonra başlar. Sonra binalar da vurulabilir.`];
  if (betray) { lines.push('Müttefikine ihanet ediyorsun: itibarın 30 puan düşer.'); if (mineA.length) lines.push(`Diğer müttefiklerin (${mineA.map((o) => o.name).join(', ')}) ittifakı bozabilir.`); } else if (r.status === 'peace') lines.push('İtibarın 3 puan düşer.');
  if (allies.length) lines.push(`${n.name} yalnız değil: ${allies.map((o) => o.name).join(', ')} ona katılabilir.`); if ((store.me.shieldUntil || 0) > now) lines.push(`Koruma kalkanın (${dur(store.me.shieldUntil - now)}) hemen kalkar.`); lines.push('Karargâhı düşen adasını kaybeder; ada ve hazinenin dörtte biri karşı tarafa geçer.');
  if (await ctx.confirm({ title: betray ? `Müttefikin ${n.name} devletine savaş aç` : `${n.name} devletine savaş aç`, lines, ok: 'Savaş ilan et', kind: 'danger', focusNo: true })) return act(btn, 'war', { to: id }, `${n.name} devletine savaş ilan ettin`, 'bad');
}
/** İlişki işlem düğmeleri; set(id) ile hedef değişir */
export function relActions(ctx) {
  const { store, net, act } = ctx; let id = 0, aim = 0; /* aim: seçilen ada, id: sahibi olan devlet */ const nm = () => store.nations.get(id)?.name || '';
  const B = {
    accept: button('Kabul et', (b) => act(b, 'accept', { from: id }, 'Teklif kabul edildi'), { cls: 'go', ic: 'check' }), reject: button('Reddet', (b) => act(b, 'reject', { from: id }, 'Teklif reddedildi', 'info'), { cls: 'light' }),
    ally: button('İttifak teklif et', (b) => act(b, 'ally', { to: id }, `${nm()} devletine ittifak teklifi gönderildi`), { ic: 'ally' }), peace: button('Barış teklif et', (b) => act(b, 'peace', { to: id }, 'Barış teklifi gönderildi'), { cls: 'go', ic: 'peace' }),
    unenemy: button('Düşmanlığı kaldır', (b) => act(b, 'unenemy', { to: id }, `${nm()} artık düşman listende değil`), { ic: 'peace' }),
    enemy: button('Düşman ilan et', async (b) => { const a = store.relTo(id).status === 'ally', t = id; if (await ctx.confirm({ title: `${nm()} düşman ilan edilsin mi?`, lines: ['Birlikleriniz karşılaştıkları her yerde çatışabilir; binalar güvende kalır.', a ? 'İttifakınız biter ve itibarın 15 puan düşer.' : 'İtibarın 1 puan düşer.'], ok: 'Düşman ilan et', kind: 'warn' })) act(b, 'enemy', { to: t }, `${nm()} düşman ilan edildi`, 'bad'); }, { cls: 'warnb', ic: 'enemy' }),
    breakAlly: button('İttifakı boz', async (b) => { const t = id; if (await ctx.confirm({ title: `${nm()} ile ittifak bozulsun mu?`, lines: ['Barış durumuna dönersiniz.', 'İtibarın 5 puan düşer.'], ok: 'İttifakı boz', kind: 'warn' })) act(b, 'breakAlly', { to: t }, 'İttifak bozuldu', 'info'); }, { cls: 'light' }),
    war: button('Savaş ilan et', (b) => askWar(ctx, b, id), { cls: 'danger', ic: 'war' }), raid: button('Baskın gönder', () => ctx.openApp('army', { raid: aim }), { ic: 'raid' }),
    visit: button('Üssüne git', async (b) => { const r = await act(b, 'deploy', { where: 'ally', to: aim }, `${nm()} üssüne geçildi`, 'info'); if (r.ok) ctx.closeTablet(); }, { cls: 'go', ic: 'home' }),
    sail: button('Gemiyle git', () => { ctx.closeTablet(); ctx.game()?.watch?.({ sail: aim }); }, { cls: 'light', ic: 'army', title: 'Çıkarma gemisiyle bu adaya git' }),
    aid: button('Asker gönder', () => ctx.openApp('army', { aid: aim }), { cls: 'light', ic: 'army', title: 'Stoktaki birliklerini bu adaya gönder' }),
    reqTroops: button('Asker talep et', async (b) => {
      const t = id, uSel = h('select', { 'aria-label': 'Birlik türü' }, UNIT_TYPES.filter((k) => UNITS[k].from).map((k) => h('option', { value: k }, UNITS[k].name)));
      const s = stepper({ min: 1, max: MAX_SAFE_AMOUNT, value: 5, step: 1, label: 'Miktar' });
      const extra = h('div', { class: 'acts' }, h('label', { class: 'fl' }, 'Birlik türü', uSel), h('label', { class: 'fl' }, 'Adet', s));
      if (await ctx.confirm({ title: `${nm()} devletinden asker talep et`, lines: ['Müttefikinden birlik desteği iste. Yapay zekâ müttefikler stok ve ilişkine göre hemen yanıt verir; oyuncular Diplomasi ekranından onaylar.'], extra, ok: 'Talep gönder' })) {
        const u = uSel.value, c = s.get();
        act(b, 'requestTroops', { to: t, unit: u, count: c }, (d) => d.message || (d.status === 'pending' ? `${nm()} devletine asker talebi gönderildi` : d.sent ? `${nm()}, ${d.sent} ${UNITS[d.unit || u]?.name || ''} gönderdi` : `${nm()} talebini reddetti`), 'info');
      }
    }, { cls: 'go', ic: 'army', title: 'Müttefikinden birlik desteği iste' }),
    gift: button('Para gönder', async (b) => { const t = id, s = stepper({ min: 100, max: Math.max(100, Math.floor(store.me.money)), value: Math.min(500, Math.max(100, Math.floor(store.me.money))), step: 100, wide: true, label: 'Tutar' }); if (await ctx.confirm({ title: `${nm()} devletine para gönder`, lines: ['Hediye, yapay zekâ devletlerle aranı ısıtır.', 'Gönderilen para geri alınamaz.'], extra: h('label', { class: 'fl' }, 'Tutar ($)', s), ok: 'Parayı gönder' })) act(b, 'gift', { to: t, amount: s.get() }, (d) => `${money(d.amount || s.get())} gönderildi`, 'money'); }, { cls: 'light', ic: 'gift' }),
  };
  const el = h('div', { class: 'acts' }, Object.values(B));
  el.set = (v) => {
    aim = v; id = store.rootId(v); const n = store.nations.get(id), r = store.relTo(id), s = r.status, inc = r.offer && r.offer.from === id, out = r.offer && r.offer.from === store.nationId, now = net.time(); if (!n) return; for (const k of ['accept', 'reject']) show(B[k], inc);
    show(B.ally, s === 'peace' && !inc); setOff(B.ally, out, out ? 'Yanıt bekleniyor' : ''); setText(B.ally.label, out ? 'Teklifin yanıt bekliyor' : 'İttifak teklif et'); show(B.peace, (s === 'war' || (s === 'enemy' && r.by !== store.nationId)) && !inc); setOff(B.peace, out); setText(B.peace.label, out ? 'Barış teklifin bekliyor' : 'Barış teklif et');
    show(B.unenemy, s === 'enemy' && r.by === store.nationId); show(B.enemy, s === 'peace' || s === 'ally'); show(B.breakAlly, s === 'ally'); show(B.war, s !== 'war'); show(B.raid, s === 'war'); show(B.visit, s === 'ally'); show(B.aid, s !== 'war'); show(B.reqTroops, s === 'ally'); const ship = (store.me?.units?.landing || 0) > 0; setOff(B.sail, !ship, ship ? '' : 'Stokta Çıkarma Gemisi yok: Ordu > Deniz bölümünden al'); show(B.gift, s !== 'war');
    const sh = (n.shieldUntil || 0) - now, tr = (r.truceUntil || 0) - now, off = !n.isAI && !n.online; const no = off ? `${n.name} çevrimdışı; üssü koruma altında` : sh > 0 ? `Koruma kalkanı: ${dur(sh)}` : tr > 0 ? `Ateşkes: ${dur(tr)}` : ''; setOff(B.war, no, no); el.block = s === 'war' ? '' : no;
    const col = aim !== id ? store.nations.get(aim) : null, colSh = col ? (col.shieldUntil || 0) - now : 0, rNo = s === 'war' && colSh > 0 ? `Ada koruma kalkanı altında (${dur(colSh)})` : ''; setOff(B.raid, rNo, rNo); el.raidBlock = rNo;
  };
  return el;
}

export default {
  id: 'diplo', name: 'Diplomasi', keys: ['nations', 'nation', 'relations', 'me'],
  mount(el, ctx) {
    const { store, net } = ctx; let f = 'all', q = '', sel = 0;
    const search = h('input', { type: 'search', placeholder: 'Devlet ara', 'aria-label': 'Devlet ara', oninput: () => { q = fold(search.value.trim()); refresh(); } }), seg = segmented(FILT, f, (k) => { f = k; refresh(); list.scrollTop = 0; }, 'Süzgeç'), list = h('div', { class: 'rows natlist' }), none = h('p', { class: 'empty' }), offers = h('div', { class: 'offers' }), troopReqs = h('div', { class: 'offers' });
    const dF = flag(null, 'xl'), dN = h('h3'), dK = h('p'), tag = relTag(), dRel = h('p', { class: 'note' }), acts = relActions(ctx), facts = {}, dl = h('dl', { class: 'facts2' }); for (const [k, t] of [['score', 'Puan'], ['rank', 'Rütbe'], ['rep', 'İtibar'], ['hq', 'Karargâh'], ['land', 'Arazi'], ['allies', 'Müttefikleri'], ['wars', 'Savaşları'], ['shield', 'Koruma']]) { facts[k] = h('dd'); facts[k].dt = h('dt', null, t); dl.append(facts[k].dt, facts[k]); }
    const spyB = button('Casus uydu geçir', async (b) => { const id = sel, r = await ctx.act(b, 'spy', { to: id }, 'İstihbarat alındı'); if (r.ok) { intelData.set(id, { ...r.data, until: r.data?.until || net.time() + SPY_DURATION }); refresh(); } }, { ic: 'spy' }), spyN = h('p', { class: 'note' }), intel = h('div', { class: 'intel' }), showB = button('Haritada göster', () => ctx.openApp('map', { nation: sel }), { cls: 'light', ic: 'map' });
    const det = h('div', { class: 'col side natdet' }, h('div', { class: 'nhead' }, dF, h('div', null, dN, dK, tag)), dRel, acts, dl, h('div', { class: 'spybox' }, h('div', { class: 'spyrow' }, spyB, showB), spyN, intel)); el.append(offers, troopReqs, h('div', { class: 'toolbar' }, h('label', { class: 'searchbox' }, icon('search'), search), seg), h('div', { class: 'cols c55 grow' }, h('div', { class: 'col' }, none, list), det));
    const others = () => [...store.nations.values()].filter((n) => n.id !== store.nationId && !n.owner && !n.eliminated);
    function refresh() {
      if (!store.me) return; const now = net.time(), all = others(), st = (n) => store.relTo(n.id).status; if (!store.nations.has(sel) || sel === store.nationId) sel = [...all].sort((a, b) => ORDER[st(a)] - ORDER[st(b)] || b.score - a.score)[0]?.id || 0;
      const L = all.filter((n) => (f === 'all' || (f === 'human' ? !n.isAI : f === 'ai' ? n.isAI : st(n) === f)) && (!q || fold(n.name).includes(q))).sort((a, b) => ORDER[st(a)] - ORDER[st(b)] || (b.score || 0) - (a.score || 0));
      show(none, !L.length); setText(none, q ? 'Bu adla devlet yok. Aramayı kısalt.' : f === 'ally' ? 'Henüz müttefikin yok. Barışta olduğun bir devlete ittifak teklif et.' : 'Bu süzgeçte devlet yok.');
      sync(list, L, (n) => n.id, (n) => { const r = { f: flag(n), n: h('strong'), k: h('small'), t: relTag(), s: h('span', { class: 'nscore' }) }, e = h('button', { type: 'button', class: 'row pickrow', onclick: () => { sel = n.id; refresh(); } }, r.f, h('span', { class: 'rmain' }, r.n, r.k), r.s, r.t); e.r = r; return e; }, (e, n) => { const r = store.relTo(n.id); setFlag(e.r.f, n); setText(e.r.n, n.name); setText(e.r.k, `${kindOf(n)}, karargâh ${n.hqLevel || 1}`); setText(e.r.s, num(n.score)); e.r.t.set(r.status, r.status === 'war' && r.warAt > now ? `Savaşa ${dur(r.warAt - now)}` : null); setAttr(e, 'aria-pressed', String(n.id === sel)); });
      const O = all.filter((n) => { const o = store.relTo(n.id).offer; return o && o.from === n.id; }); sync(offers, O, (n) => n.id, (n) => { const r = { f: flag(n), t: h('span'), y: button('Kabul et', (b) => ctx.act(b, 'accept', { from: n.id }, 'Teklif kabul edildi'), { cls: 'go' }), n: button('Reddet', (b) => ctx.act(b, 'reject', { from: n.id }, 'Teklif reddedildi', 'info'), { cls: 'light' }) }, e = h('div', { class: 'offer' }, r.f, r.t, r.y, r.n); e.r = r; return e; }, (e, n) => { const o = store.relTo(n.id).offer; setText(e.r.t, `${n.name} ${o.type === 'ally' ? 'seninle ittifak kurmak istiyor' : 'barış istiyor'}.`); });
      const TR = [...(store.me.troopRequests?.incoming || []).map((q) => ({ ...q, dir: 'in' })), ...(store.me.troopRequests?.outgoing || []).map((q) => ({ ...q, dir: 'out' }))];
      sync(troopReqs, TR, (q) => `${q.dir}:${q.id}`, (q) => {
        const r = { f: flag(null), t: h('span'), y: button('Gönder', (b) => ctx.act(b, 'respondTroopRequest', { id: q.id, accept: true }, `${q.count} ${UNITS[q.unit]?.name || q.unit} gönderildi`), { cls: 'go' }), n: button('Reddet', (b) => ctx.act(b, 'respondTroopRequest', { id: q.id, accept: false }, 'Asker talebi reddedildi', 'info'), { cls: 'light' }) };
        const e = h('div', { class: 'offer' }, r.f, r.t, r.y, r.n); e.r = r; return e;
      }, (e, q) => {
        const peer = store.nations.get(q.dir === 'in' ? q.from : q.to), uName = UNITS[q.unit]?.name || q.unit, left = Math.max(0, (q.expiresAt || 0) - now);
        setFlag(e.r.f, peer);
        if (q.dir === 'in') {
          const have = store.me.units?.[q.unit] || 0;
          setText(e.r.t, `${q.fromName} senden ${num(q.count)} ${uName} talep ediyor${q.reason ? ` (${q.reason})` : ''}. (Stokta: ${num(have)})`);
          show(e.r.y, true); show(e.r.n, true); setOff(e.r.y, have < q.count, have < q.count ? `Stokta ${num(q.count)} ${uName} yok` : '');
        } else {
          setText(e.r.t, `${q.toName} devletine ${num(q.count)} ${uName} talebin yanıt bekliyor${left > 0 ? ` (${dur(left)})` : ''}.`);
          show(e.r.y, false); show(e.r.n, false);
        }
      });
      const n = store.nations.get(sel); show(det, !!n); if (!n) return; const r = store.relTo(sel); setFlag(dF, n); setText(dN, n.name); setText(dK, kindOf(n)); tag.set(r.status, r.status === 'war' && r.warAt > now ? `Savaş ${dur(r.warAt - now)} sonra` : null); acts.set(sel);
      setText(dRel, acts.block ? `Savaş açılamaz. ${acts.block}.` : { peace: `Cephe Adası (${FRONT_ZONE} m) dışında birbirinize ateş açamazsınız.`, enemy: 'Birlikler her yerde çatışır, binalar güvendedir.', war: 'Binalar dahil her şey hedef.', ally: 'Birbirinize zarar veremezsiniz. Adasındayken onun düşmanlarıyla savaşabilirsin.' }[r.status]);
      const who = (s) => all.concat(store.mine() || []).filter((o) => o.id !== n.id && store.rel(n.id, o.id).status === s).map((o) => (o.id === store.nationId ? 'Sen' : o.name)).join(', ') || 'Yok', sh = (n.shieldUntil || 0) - now; setText(facts.score, num(n.score)); setText(facts.rank, RANKS[rankOf(n.score || 0)].name); setText(facts.rep, `${Math.round(n.reputation ?? 50)}/100, ${repWord(n.reputation ?? 50)}`); setText(facts.hq, `Seviye ${n.hqLevel || 1}`); setText(facts.land, `${num(n.landCount)} kare`); setText(facts.allies, who('ally')); setText(facts.wars, who('war')); setText(facts.shield, sh > 0 ? dur(sh) : !n.isAI && !n.online ? 'Çevrimdışı koruması' : 'Yok');
      const sat = (store.mine()?.buildings || []).some((b) => b.type === 'satellite' && b.doneAt <= now && b.hp > 0), I = intelData.get(sel), live = I && I.until > now, openI = (store.me.intel?.[sel]?.until ?? store.me.intel?.[sel] ?? 0) > now; setText(spyB.label, live || openI ? 'İstihbaratı yenile' : `Casus uydu geçir ${money(SPY_COST)}`); setOff(spyB, !sat || (!openI && store.me.money < SPY_COST), !sat ? 'Uydu Merkezi gerekli' : ''); setText(spyN, !sat ? 'Hazinesini ve birliklerini görmek için Uydu Merkezi kur.' : live ? `Bilgi ${dur(I.until - now)} daha açık.` : 'Hazine, birlik ve araştırma bilgisini 3 dakika açar. Radarı olan devletler geçişi engelleyebilir.');
      show(intel, !!live); if (live) { const j = (o, F) => Object.entries(o || {}).filter(([, c]) => c).map(([t, c]) => `${c} ${F[t]?.name || t}`).join(', ') || 'Yok', L2 = [['Hazine', money(I.money)], ['Gelir', `${money(I.income)}/dk`], ['Askeri güç', num(I.power)], ['Birlikler', j(I.units, UNITS)], ['Binalar', typeof I.buildings === 'object' ? j(I.buildings, BUILDINGS) : ''], ['Araştırma', Object.entries(I.research || {}).map(([b, l]) => `${BRANCHES[b]} ${l}`).join(', ')]].filter(([, v]) => v); sync(intel, L2, (x) => x[0], () => { const a = h('span'), b = h('b'), e = h('div', null, a, b); e.r = [a, b]; return e; }, (e, x) => { setText(e.r[0], x[0]); setText(e.r[1], x[1]); }); }
    }
    return { refresh, tick: refresh, open: (a) => { const id = store.rootId(a?.nation ?? a); if (store.nations.has(id)) { sel = id; f = 'all'; seg.set(f); q = search.value = ''; refresh(); requestAnimationFrame(() => list._rows?.get(id)?.scrollIntoView({ block: 'nearest' })); } } };
  },
};
