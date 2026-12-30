// Oyun içi gösterge: DOM parçaları yalnız değer değişince yazılır, hareketli her şey hudcanvas'ta.
import { WEAPONS, UNITS, BUILDINGS, RESPAWN_DELAY } from '../../../shared/config.js';
import { h, icon, setText, setAttr, show, toggle, money, signed, num, keyName, button, flag, setFlag } from './dom.js';
import { inFrontZone } from '../../../shared/terrain.js';
import { createHudCanvas } from './hudcanvas.js';
import { createMinimap } from './minimap.js';
import { createGoals, GOALS } from './goals.js';

const KMH = 3.6, KNOT = 1.944, NEWS_IC = { war: 'war', ally: 'ally', peace: 'peace', econ: 'econ', event: 'event', defeat: 'defeat' };
export function createHud({ root, ctx }) {
  const { store, net, settings, audio, ui } = ctx;
  const T = () => performance.now() / 1000;
  const cv = h('canvas', { class: 'hudcv', 'aria-hidden': 'true' }), canvas = createHudCanvas(cv), mapCv = h('canvas', { class: 'mmap' }), drawMini = createMinimap(mapCv, store);
  const black = h('div', { class: 'gblack' }), red = h('div', { class: 'gred' }), hurtV = h('div', { class: 'hurtv' });

  // ---- hedef ----
  const gName = h('strong'), gTip = h('p'), gBar = h('i'), gCnt = h('span', { class: 'cnt' }), gNext = h('span', { class: 'gnext' }), gBox = h('div', { class: 'goal' }, h('div', { class: 'gtop' }, icon('target'), gName, gCnt), h('div', { class: 'gbar' }, gBar), gTip, gNext);
  const goals = createGoals(store, (g) => { if (!goalNow) return; gBox.classList.remove('done'); void gBox.offsetWidth; gBox.classList.add('done'); ui.notify(`Hedef tamam: ${g.name}`, 'good'); });
  let goalNow = null; // ilk denetimde eskiden tamamlananlar için bildirim çıkmaz
  function paintGoal() { goalNow = goals.check(); show(gBox, goalNow && settings.v.showHints); if (!goalNow) return; setText(gName, goalNow.goal.name); setText(gTip, goalNow.goal.tip); setText(gCnt, goalNow.max > 1 ? `${goalNow.cur}/${goalNow.max}` : ''); gBar.style.transform = `scaleX(${goalNow.cur / goalNow.max})`; setText(gNext, goalNow.next ? 'Sonra: ' + goalNow.next.name : ''); }

  // ---- para ----
  const mVal = h('span', { class: 'mval' }), mInc = h('span', { class: 'minc' }), mDelta = h('span', { class: 'mdelta' }), mBox = h('div', { class: 'moneybox' }, mVal, mInc, mDelta);
  let shown = null, target = 0, lastMoney = null, dSum = 0, dAt = 0;
  function onMe(me) { target = me.money; if (shown === null) shown = target; const d = lastMoney === null ? 0 : target - lastMoney; lastMoney = target; setText(mInc, `${signed(me.income)} / dk`); toggle(mInc, 'low', me.power?.ratio < 1); if (Math.abs(d) >= Math.max(20, me.income / 30)) { dSum = T() - dAt < 1.5 ? dSum + d : d; dAt = T(); setText(mDelta, signed(dSum)); mDelta.className = 'mdelta ' + (dSum >= 0 ? 'up' : 'dn'); void mDelta.offsetWidth; mDelta.classList.add('go'); } }

  // ---- can ve araç ----
  const seg = Array.from({ length: 10 }, () => h('i')), hpBar = h('div', { class: 'scalebar hp' }, ...seg), hpNum = h('span', { class: 'hpnum' }), hpName = h('span', { class: 'hpname' }), gauges = h('div', { class: 'gauges' });
  const G = {}; for (const [k, n] of [['spd', 'Hız'], ['alt', 'İrtifa'], ['vs', 'Dikey hız'], ['thr', 'Gaz'], ['fl', 'Flare']]) { const v = h('b'); G[k] = { v, el: h('span', { class: 'gauge', hidden: true }, h('small', null, n), v) }; gauges.append(G[k].el); }
  const vital = h('div', { class: 'vital' }, gauges, h('div', { class: 'hprow' }, hpName, hpNum), hpBar);
  const gauge = (k, s) => { show(G[k].el, s != null); if (s != null) setText(G[k].v, s); };

  // ---- silah ----
  const wList = h('div', { class: 'wlist' }), wName = h('span', { class: 'wname' }), wAmmo = h('span', { class: 'wammo' }), wRes = h('span', { class: 'wres' }), wRel = h('div', { class: 'wrel' }, h('i')), wBox = h('div', { class: 'weapon' }, wList, wName, h('div', { class: 'wrow' }, wAmmo, wRes), wRel);
  let wKey = '';
  function paintWeapon(hud) {
    const w = hud.weapon, on = !!w?.id && !['build', 'fill', 'dead', 'none', 'watch'].includes(hud.mode); show(wBox, on); if (!on) return; const key = (hud.weapons || []).join() + '|' + w.id;
    if (key !== wKey) { wKey = key; wList.replaceChildren(...(hud.weapons || []).map((id, i) => h('span', { class: id === w.id ? 'on' : '' }, h('kbd', null, String(i + 1)), WEAPONS[id]?.name || id))); show(wList, (hud.weapons || []).length > 1); setText(wName, WEAPONS[w.id]?.name || w.id); }
    const re = w.reloading > 0 && w.reloading < 1; setText(wAmmo, w.ammo == null ? '∞' : num(w.ammo)); setText(wRes, re ? 'Dolduruluyor' : w.reserve == null ? '' : w.reserve < 0 ? '/ ∞' : '/ ' + num(w.reserve)); const cap = WEAPONS[w.id]?.mag || WEAPONS[w.id]?.ammo || 1; toggle(wAmmo, 'low', w.ammo != null && w.ammo <= cap * 0.2); show(wRel, re); if (re) wRel.firstChild.style.transform = `scaleX(${w.reloading})`;
  }

  // ---- akış, ödül, haber, banner ----
  const feed = h('div', { class: 'feed' }), rewards = h('div', { class: 'rewards' }), newsT = h('span'), newsI = h('span', { class: 'ni' }), news = h('div', { class: 'newsband', hidden: true }, newsI, newsT), bT = h('strong'), bX = h('p'), ban = h('div', { class: 'banner', hidden: true, role: 'status' }, bT, bX);
  const push = (box, el, life, max) => { box.append(el); while (box.children.length > max) box.firstChild.remove(); setTimeout(() => el.classList.add('out'), life * 1000); setTimeout(() => el.remove(), life * 1000 + 400); };
  const nName = (v) => (typeof v === 'number' ? store.nations.get(v)?.name || 'Bilinmeyen' : v || '');
  const nCol = (id) => store.nations.get(id)?.color;
  const who = (name, nid) => { const me = nid === store.nationId; return h('b', { class: me ? 'me' : '', style: { '--c': nCol(nid) || '#8aa' } }, nName(name) || nName(nid)); };
  net.on('kill', (m) => push(feed, h('div', { class: 'k' + (m.byN === store.nationId ? ' mine' : m.vicN === store.nationId ? ' lost' : '') }, m.by ? who(m.by, m.byN) : null, h('span', null, WEAPONS[m.w]?.name || (m.by ? 'imha etti' : 'kaza')), who(m.victim, m.vicN)), 6, 5));
  net.on('reward', (m) => { if (!m.amount) return; push(rewards, h('div', null, h('b', null, signed(m.amount)), h('span', null, m.why || '')), 2.6, 4); });
  const bq = []; let bUntil = 0, nUntil = 0; const nq = [];
  net.on('banner', (m) => { bq.push(m); if (bq.length > 4) bq.shift(); });
  store.on('news', (n) => { if (!n?.text) return; nq.push(n); if (nq.length > 3) nq.shift(); });
  function bands(t) {
    if (t > bUntil) { const m = bq.shift(); if (m) { setText(bT, m.title || ''); setText(bX, m.text || ''); ban.className = 'banner k-' + (m.kind || 'info'); show(ban, true); void ban.offsetWidth; ban.classList.add('go'); bUntil = t + (bq.length ? 3 : 5); if (/war|defeat|bad/.test(m.kind)) audio?.play?.('warning'); } else show(ban, false); }
    if (t > nUntil) { const n = nq.shift(); if (n) { newsI.replaceChildren(icon(NEWS_IC[n.kind] || 'news')); news.className = 'newsband k-' + n.kind; setText(newsT, n.text); show(news, true); nUntil = t + (nq.length ? 4 : 8); } else show(news, false); }
  }

  // ---- isabet / hasar olayları ----
  const hit = { t: -9, kill: false, head: false }, hurts = []; let hurtA = 0;
  net.on('hitmark', (m) => { if (T() - hit.t < 0.3 && hit.kill && !m.kill) return; hit.t = T(); hit.kill = !!m.kill; hit.head = !!m.head; });
  net.on('dmg', (m) => { hurts.push({ yaw: m.dir || 0, t: T() }); if (hurts.length > 6) hurts.shift(); hurtA = Math.min(1, hurtA + 0.25 + (m.amount || 0) / 60); });

  // ---- istem, inşa bilgisi, ipuçları, performans ----
  const prompt = h('div', { class: 'prompt', hidden: true }), biT = h('strong'), biC = h('span', { class: 'bic' }), biE = h('p'), biK = h('p', { class: 'bik' }), bi = h('div', { class: 'buildinfo', hidden: true }, h('div', null, biT, biC), biE, biK);
  function keyed(el, text) { if (el._p === text) return; el._p = text; el.replaceChildren(...String(text).replace(/^([^\s:]{1,10}): /, '[$1] ').split(/(\[[^\]]+\])/).filter(Boolean).map((s) => (s[0] === '[' ? h('kbd', null, s.slice(1, -1)) : s))); }
  const hints = h('div', { class: 'hints' }); let hKey = '', hAt = 0, hMode = '';
  const HINTS = { foot: [['use', 'Araca bin'], ['reload', 'Şarjör'], ['sprint', 'Koş'], ['crouch', 'Çömel'], ['tablet', 'Tablet'], ['chat', 'Sohbet']], land: [['use', 'İn'], ['brake', 'Fren'], ['view', 'Kamera'], ['tablet', 'Tablet']], sea: [['use', 'Ayrıl'], ['lock', 'Hedef'], ['view', 'Kamera'], ['tablet', 'Tablet']], plane: [['sprint', 'Art yakıcı'], ['gear', 'İniş takımı'], ['flare', 'Flare'], ['lock', 'Hedef'], ['brake', 'Fren'], ['view', 'Kamera'], ['use', 'Atla']], heli: [['jump', 'Yüksel'], ['crouch', 'Alçal'], ['flare', 'Flare'], ['lock', 'Hedef'], ['view', 'Kamera'], ['use', 'İn']] };
  function paintHints(mode, t) { if (mode !== hMode) { hMode = mode; hAt = t; } const list = settings.v.showHints && HINTS[mode]; show(hints, !!list); if (!list) return; const k = mode + list.map(([a]) => settings.keys[a]).join(); if (k !== hKey) { hKey = k; hints.replaceChildren(...list.map(([a, n]) => h('span', null, n, h('kbd', null, keyName(settings.keys[a]))))); } toggle(hints, 'dim', t - hAt > 25); }
  const stats = h('div', { class: 'stats', hidden: true });

  // ---- ölüm ----
  let died = null, wasDead = false, where = 'front'; // sunucu süre dolunca seçilen yerde kendiliğinden doğurur; varsayılan öldüğün yer
  net.on('died', (m) => { died = m; });
  const dWho = h('p', { class: 'dwho' }), dCnt = h('p', { class: 'dcnt' }), go = async (b, w) => { b.classList.add('busy'); const r = await net.act('deploy', { where: w }); b.classList.remove('busy'); if (r.ok) where = w; else ui.notify(r.err || 'Yer seçilemedi', 'bad'); };
  const dF = button('Cepheye dön', (b) => go(b, 'front'), { cls: 'big light', ic: 'front' }), dH = button('Üssüme dön', (b) => go(b, 'home'), { cls: 'big light', ic: 'home' }); dF.append(h('kbd', null, '1')); dH.append(h('kbd', null, '2'));
  const dead = h('div', { class: 'dead', role: 'dialog', 'aria-label': 'Etkisiz kaldın', hidden: true }, h('h2', null, 'Etkisiz kaldın'), dWho, dCnt, h('div', { class: 'dbtn' }, dF, dH));
  addEventListener('keydown', (e) => { if (dead.hidden || ui.isTyping() || ctx.tabletOpen() || e.repeat) return; if (e.code === 'Digit1') dF.click(); if (e.code === 'Digit2') dH.click(); });
  function paintDead(hud) {
    const on = !!(hud.mode === 'dead' || store.you?.dead) && !!store.nationId; if (on !== wasDead) { wasDead = on; show(dead, on); if (on) { document.exitPointerLock?.(); where = inFrontZone(hud.x || 0, hud.z || 0) ? 'front' : died?.host ? 'ally' : 'home'; } else died = null; } if (!on) return;
    const by = hud.killer || died?.by, k = by == null || by === '' || by === 0 ? '' : typeof by === 'object' ? by.name || nName(by.nationId) : nName(by), w = WEAPONS[died?.w || hud.killer?.w]?.name; setText(dWho, k ? `${k} seni vurdu${w ? ` (${w})` : ''}.` : 'Aracını ya da canını kaybettin. Para kaybın yok.');
    const at = hud.respawnAt || store.you?.respawnAt || died?.respawnAt || 0, left = Math.max(0, Math.min(at - net.time(), RESPAWN_DELAY * 4)); setText(dCnt, left > 0 ? `${Math.ceil(left)} sn sonra ${where === 'front' ? 'cephede' : where === 'ally' ? `${store.nations.get(died?.host)?.name || 'müttefik'} adasında` : 'üssünde'} olacaksın` : 'Dönülüyor'); setAttr(dF, 'aria-pressed', String(where === 'front')); setAttr(dH, 'aria-pressed', String(where === 'home'));
  }

  const off = h('div', { class: 'offline', role: 'alert', hidden: true }, icon('enemy'), h('div', null, h('strong', null, 'Bağlantı koptu'), h('p', null, 'Yeniden bağlanılıyor. İlerlemen sunucuda kayıtlı.')));
  net.on('offline', () => show(off, true)); store.on('hello', () => { show(off, false); goalNow = null; shown = null; lastMoney = null; bUntil = 0; bq.length = nq.length = 0; });
  const mName = h('span', { class: 'mn' }), mFlag = flag(null, 'sm'), who1 = h('div', { class: 'whoami' }, mFlag, mName);
  const el = h('div', { class: 'hud', hidden: true }, hurtV, red, black, cv, h('div', { class: 'tl' }, stats, gBox), h('div', { class: 'tc' }, news), h('div', { class: 'tr' }, who1, mBox, mapCv, feed), ban, rewards, prompt, bi, vital, h('div', { class: 'br' }, hints, wBox), dead, off); root.append(el);
  store.on('me', (m) => { onMe(m); paintGoal(); }); store.on('nations', paintGoal); store.on('nation', (n) => { if (n?.id === store.nationId) paintGoal(); }); settings.onChange(() => { paintGoal(); hKey = ''; });

  const potato = settings.v.quality === 'potato'; let skip = false; let mini = 0, slow = 0, blackV = 0, redV = 0;
  return {
    el, mapCv, goals, goal: () => goalNow, count: GOALS.length,
    setStats(s) { show(stats, true); setText(stats, `${Math.round(s.fps)} FPS  ${(s.ms || 0).toFixed(1)} ms  ${s.calls ?? 0} çizim  ${((s.tris || 0) / 1000).toFixed(0)} bin üçgen  görünen ${s.visible ?? 0}, elenen ${s.occluded ?? 0}  ölçek ${Math.round((s.res || 1) * 100)}  ping ${Math.round(s.rtt || 0)} ms`); },
    update(dt, hud, { scale, covered }) {
      const t = T(); toggle(el, 'covered', covered); toggle(el, 'isdead', !dead.hidden); const m = hud.mode; toggle(el, 'watching', m === 'watch');
      if (potato && !covered && cv._c === covered && (skip = !skip) && dt < 0.03) { /* patates: gösterge tuvali iki karede bir */ } else if (!covered) canvas.draw(hud, { hit, hurts, names: settings.v.showNames, scale, now: t }); else if (!cv._c) canvas.clear(); cv._c = covered;
      if (shown !== null) { const d = target - shown; if (d) { shown = Math.abs(d) < 1 ? target : shown + d * Math.min(1, dt * 7); setText(mVal, money(shown)); } else setText(mVal, money(shown)); }
      const veh = store.you?.vehType && UNITS[store.you.vehType], p = Math.max(0, Math.min(1, (hud.hp || 0) / (hud.maxHp || 1))); show(vital, m !== 'dead' && m !== 'none' && m !== 'build' && m !== 'fill' && m !== 'watch');
      if (vital._p !== p) { vital._p = p; seg.forEach((s, i) => s.style.setProperty('--v', Math.max(0, Math.min(1, p * 10 - i)))); toggle(vital, 'crit', p < 0.3); setText(hpNum, num(Math.ceil(hud.hp || 0))); } setText(hpName, m === 'foot' || !veh ? 'Can' : veh.name);
      const sp = hud.speed || 0; gauge('spd', m === 'land' || m === 'heli' ? Math.round(sp * KMH) + ' km/sa' : m === 'sea' ? Math.round(sp * KNOT) + ' knot' : null); gauge('alt', m === 'heli' ? Math.round(hud.agl ?? hud.alt ?? 0) + ' m' : null); gauge('vs', m === 'heli' ? (hud.vspeed >= 0 ? '+' : '−') + Math.abs(hud.vspeed || 0).toFixed(1).replace('.', ',') + ' m/sn' : null); gauge('thr', m === 'sea' || m === 'heli' ? '%' + Math.round((hud.throttle || 0) * 100) : null); gauge('fl', m === 'heli' && hud.flares != null ? hud.flares : null);
      paintWeapon(hud); keyed(prompt, hud.prompt || ''); show(prompt, !!hud.prompt && !covered && m !== 'dead');
      const b = hud.buildInfo, bm = m === 'build' || m === 'fill'; show(bi, bm && !!b); if (bm && b) { const f = m === 'fill' || !BUILDINGS[b.type]; setText(biT, f ? `Denizi doldur: ${b.count || 0} kare` : (b.move ? 'Taşı: ' : '') + BUILDINGS[b.type].name); setText(biC, b.move ? 'Ücretsiz' : money(b.cost || 0)); setText(biE, b.err || (f ? 'Kıyıya bitişik deniz karelerini işaretle.' : b.move ? 'Buraya taşınabilir. Sarı kareler eski yeri.' : 'Buraya kurulabilir.')); toggle(bi, 'bad', !b.ok && !!b.err); keyed(biK, f ? '[Sol tık] seç  [Enter] doldur  [Esc] vazgeç' : `[Sol tık] ${b.move ? 'taşı' : 'yerleştir'}  [R] döndür  [Esc] vazgeç`); }
      const g = hud.g ?? 1, bl = m === 'plane' ? Math.max(0, Math.min(0.96, (g - 6.2) / 3.2)) : 0, rd = m === 'plane' ? Math.max(0, Math.min(0.6, (-g - 1.6) / 2.4)) : 0; blackV += (bl - blackV) * Math.min(1, dt * (bl > blackV ? 1.1 : 2.4)); redV += (rd - redV) * Math.min(1, dt * 2); setOp(black, blackV); setOp(red, redV); hurtA = Math.max(0, hurtA - dt * 1.3); setOp(hurtV, Math.max(hurtA, p < 0.25 && m !== 'dead' && m !== 'none' ? 0.35 : 0));
      if ((mini -= dt) < 0) { mini = 0.12; const on = settings.v.showMinimap && !covered && m !== 'none'; show(mapCv, on); if (on) drawMini(hud); }
      if ((slow -= dt) < 0) { slow = 0.25; bands(t); paintHints(m, t); paintDead(hud); if (!settings.v.showStats) show(stats, false); const me = store.mine(); if (me) { setFlag(mFlag, me); setText(mName, me.name); } }
    },
  };
  function setOp(e, v) { v = v < 0.01 ? 0 : Math.round(v * 50) / 50; if (e._o !== v) { e._o = v; e.style.opacity = v; e.style.visibility = v ? 'visible' : 'hidden'; } }
}
