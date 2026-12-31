// Sahada kullanılan sağlam tablet: kasa, dok, durum çubuğu ve uygulama yaşam döngüsü.
import { h, icon, setText, setAttr, show, toggle, money, signed, button, isOff } from './dom.js';
import { normalizeTabOrder } from '../settings.js';
import { hourOf } from '../../../shared/terrain.js';
import base from './apps/base.js'; import build from './apps/build.js'; import edit from './apps/edit.js'; import army from './apps/army.js'; import invest from './apps/invest.js'; import jobs from './apps/jobs.js'; import gov from './apps/gov.js';
import diplo from './apps/diplo.js'; import map from './apps/map.js'; import rank from './apps/rank.js'; import news from './apps/news.js';
import settingsApp from './apps/settings.js'; import profile from './apps/profile.js'; import help from './apps/help.js'; import admin from './apps/admin.js';

const APPS = [base, build, edit, gov, army, jobs, invest, diplo, map, rank, news, settingsApp, profile, help, admin], KEYS = ['me', 'you', 'nation', 'nations', 'relations', 'market', 'raids', 'army', 'site', 'marks', 'contacts', 'news', 'players', 'weather'];
export const DEFAULT_TAB_IDS = APPS.map((a) => a.id);
const ALIAS = { us: 'base', home: 'base', insaat: 'build', duzenleme: 'edit', yonetici: 'gov', governors: 'gov', construction: 'build', ordu: 'army', units: 'army', market: 'invest', stocks: 'invest', economy: 'invest', diplomacy: 'diplo', harita: 'map', world: 'map', ranking: 'rank', haberler: 'news', ayarlar: 'settings', options: 'settings', profil: 'profile', account: 'profile', yardim: 'help', yonetim: 'admin' };
const WEATHER = { clear: 'Açık', cloudy: 'Bulutlu', rain: 'Yağmur', storm: 'Fırtına' };

export function createTablet({ root, ctx }) {
  const { store, net, settings, audio } = ctx; let open = false, cur = null, lastApp = 'base', tick = 0; const views = {}, dirty = new Set();
  const page = h('div', { class: 'page' }), title = h('h2'), dock = h('nav', { class: 'dock', 'aria-label': 'Uygulamalar' }), dockBtn = {};
  ctx.tabletTabs = APPS.map((a) => ({ id: a.id, name: a.name, icon: a.icon || a.id }));
  let dragId = null;
  const clearDrop = () => { for (const x of Object.values(dockBtn)) x.classList.remove('dragging', 'drop-before', 'drop-after'); };
  for (const a of APPS) {
    const b = h('button', { type: 'button', draggable: 'true', title: 'Sürükleyerek yerini değiştir', onclick: () => { go(a.id); audio?.ui?.('click'); } }, icon(a.icon || a.id), h('span', null, a.name), h('i', { class: 'badge', hidden: true }));
    b.addEventListener('dragstart', (e) => { dragId = a.id; b.classList.add('dragging'); if (e.dataTransfer) { e.dataTransfer.effectAllowed = 'move'; try { e.dataTransfer.setData('text/plain', a.id); } catch { /* tarayıcı kısıtı */ } } });
    b.addEventListener('dragover', (e) => {
      if (!dragId || dragId === a.id) return; e.preventDefault(); if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
      const rect = b.getBoundingClientRect(), after = e.clientY > rect.top + rect.height / 2;
      b.classList.toggle('drop-before', !after); b.classList.toggle('drop-after', after);
    });
    b.addEventListener('dragleave', () => { b.classList.remove('drop-before', 'drop-after'); });
    b.addEventListener('drop', (e) => {
      e.preventDefault();
      if (!dragId || dragId === a.id) { clearDrop(); dragId = null; return; }
      const rect = b.getBoundingClientRect(), after = e.clientY > rect.top + rect.height / 2;
      const curOrder = normalizeTabOrder(settings.v.tabOrder, DEFAULT_TAB_IDS);
      const without = curOrder.filter((x) => x !== dragId), idx = without.indexOf(a.id);
      if (idx >= 0) { without.splice(after ? idx + 1 : idx, 0, dragId); settings.set('tabOrder', without); audio?.ui?.('click'); }
      clearDrop(); dragId = null;
    });
    b.addEventListener('dragend', () => { clearDrop(); dragId = null; });
    dockBtn[a.id] = b; dock.append(b);
  }
  function applyTabOrder() {
    const order = normalizeTabOrder(settings.v.tabOrder, DEFAULT_TAB_IDS);
    for (const id of order) if (dockBtn[id]) dock.append(dockBtn[id]);
    return order;
  }
  applyTabOrder();
  const sClock = h('span'), sMoney = h('b'), sInc = h('span'), sPow = h('span', { class: 'spow' }), sNet = h('span', { class: 'snet' }), close = h('button', { type: 'button', class: 'iconbtn', 'aria-label': 'Tableti kapat', onclick: () => toggleOpen(false) }, icon('close'));
  const bar = h('header', { class: 'sbar' }, title, h('div', { class: 'sinfo' }, h('span', { class: 'smoney' }, sMoney, sInc), sPow, sClock, sNet), close);
  const screen = h('div', { class: 'screen' }, dock, h('div', { class: 'main' }, bar, page));
  const el = h('div', { class: 'tabwrap', hidden: true }, h('div', { class: 'tablet', role: 'dialog', 'aria-label': 'Komuta tableti' }, ...['a', 'b', 'c', 'd'].map((c) => h('span', { class: 'bump ' + c })), screen)); root.append(el);
  for (const k of KEYS) store.on(k, () => { for (const a of APPS) if (a.keys.includes(k)) dirty.add(a.id); });
  settings.onChange((id) => { dirty.add('settings'); dirty.add('help'); if (id === '*') dirty.add('profile'); if (id === 'tabOrder' || id === '*') { applyTabOrder(); refresh(); } });

  function go(id, arg) {
    id = dockBtn[id] ? id : ALIAS[id] || 'base'; if (cur !== id) { if (cur) { show(views[cur].el, false); views[cur].api.hide?.(); setAttr(dockBtn[cur], 'aria-current', null); } cur = lastApp = id; const def = APPS.find((a) => a.id === id); if (!views[id]) { const v = h('section', { class: 'app app-' + id }); page.append(v); views[id] = { el: v, api: def.mount(v, ctx) }; } show(views[id].el, true); setAttr(dockBtn[id], 'aria-current', 'page'); setText(title, def.title || def.name); }
    if (arg !== undefined) views[id].api.open?.(arg); refresh(true);
  }
  function refresh(force) { if (!cur || !store.me || (!force && !dirty.has(cur))) return; dirty.delete(cur); views[cur].api.refresh?.(); }
  function toggleOpen(on, app, arg) {
    if (on === open) { if (on) go(app || cur || lastApp, arg); return; } open = on; clearTimeout(el._h); audio?.ui?.(on ? 'open' : 'close');
    if (on) { document.exitPointerLock?.(); show(el, true); void el.offsetWidth; el.classList.add('on'); root.parentNode?.classList.add('tabon'); const id = app || lastApp; cur && show(views[cur].el, false); cur && setAttr(dockBtn[cur], 'aria-current', null); cur = null; go(id, arg); status(); dockBtn[cur].focus({ preventScroll: true }); }
    else { el.classList.remove('on'); root.parentNode?.classList.remove('tabon'); views[cur]?.api.hide?.(); if (el.contains(document.activeElement)) document.activeElement.blur(); el._h = setTimeout(() => show(el, false), matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 240); document.getElementById('view')?.focus?.(); }
  }
  function status() {
    const me = store.me; if (!me) return; setText(sMoney, money(me.money)); setText(sInc, `${signed(me.income)}/dk`); const p = me.power || { prod: 0, use: 0, ratio: 1 }; setText(sPow, `Enerji ${Math.round(p.use)}/${Math.round(p.prod)}`); toggle(sPow, 'low', p.ratio < 1);
    const hh = hourOf(net.time()), H = Math.floor(hh); setText(sClock, `${String(H).padStart(2, '0')}:${String(Math.floor((hh - H) * 60)).padStart(2, '0')} ${WEATHER[store.weather?.type] || ''}`); setText(sNet, net.connected ? `${Math.round(net.rtt || 0)} ms` : 'Bağlantı yok'); toggle(sNet, 'low', !net.connected);
    let off = 0; for (const r of store.relations) { const o = r[1].offer; if (o && o.from !== store.nationId && r[0].split(':').includes(String(store.nationId))) off++; } badge('diplo', off + (me.troopRequests?.incoming?.length || 0)); badge('army', store.raids.filter((r) => store.rootId(r.to) === store.nationId && r.kind === 'raid').length); badge('gov', store.islands().filter((n) => n.id !== store.nationId && !store.me?.islands?.find((x) => x.id === n.id)?.gov).length); const m = store.mine(); badge('base', (m?.buildings || []).filter((b) => b.hp < b.maxHp * 0.6).length);
  }
  function badge(id, n) { const b = dockBtn[id].lastChild; show(b, n > 0); if (n) setText(b, n); }

  // Klavye: dokta yukarı/aşağı ok; sayfada oklar komşu denetime geçer. Tab tuşu varsayılan olarak tableti kapatır.
  el.addEventListener('keydown', (e) => {
    const t = e.target, typing = t.matches?.('input:not([type=checkbox]):not([type=range]), textarea, select, canvas');
    if (e.key === 'Enter' || e.key === ' ') { e.stopPropagation(); return; } if (typing) { e.stopPropagation(); if (e.key === 'Escape') dockBtn[cur].focus({ preventScroll: true }); return; }
    if (e.key === 'Escape') { e.stopPropagation(); toggleOpen(false); return; }
    if (t.type === 'range' || !/^Arrow/.test(e.key)) return; const inDock = dock.contains(t); if (inDock && e.key === 'ArrowRight') { page.querySelector('.app:not([hidden]) button, .app:not([hidden]) input')?.focus(); e.preventDefault(); return; }
    if (!inDock && e.key === 'ArrowLeft' && t.offsetLeft < 40) { dockBtn[cur].focus(); e.preventDefault(); return; }
    const all = [...(inDock ? dock : views[cur].el).querySelectorAll('button, input, select, canvas[tabindex]')].filter((n) => n.offsetParent), i = all.indexOf(t); if (i < 0) return; const n = all[i + (e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : -1)]; if (n) { n.focus(); e.preventDefault(); }
  });
  el.addEventListener('mousedown', (e) => { if (e.target === el) toggleOpen(false); });

  return {
    el, isOpen: () => open, close: () => toggleOpen(false), current: () => (open ? cur : null), applyTabOrder,
    toggle(app, arg) { const id = app && (dockBtn[app] ? app : ALIAS[app] || 'base'); if (!open) toggleOpen(true, id, arg); else if (!id || (id === cur && arg === undefined)) toggleOpen(false); else go(id, arg); },
    update(dt) { if (!open) return; tick += dt; views[cur]?.api.frame?.(dt); if (tick > 0.5) { tick = 0; status(); views[cur]?.api.tick?.(); refresh(); } },
  };
}

/** Uygulamaların ortak işlem ve onay yardımcıları */
export function createActions({ root, ctx }) {
  const { net, audio, ui } = ctx; let done = null;
  const t = h('h2'), body = h('div', { class: 'dbody' }), yes = button('', () => finish(true), { cls: 'big' }), no = button('Vazgeç', () => finish(false), { cls: 'big light' }), box = h('div', { class: 'dialog', role: 'alertdialog', 'aria-modal': 'true' }, t, body, h('div', { class: 'dbtn' }, yes, no)), el = h('div', { class: 'modal', hidden: true }, box); root.append(el);
  let back = null; const finish = (v) => { if (!done) return; const d = done; done = null; show(el, false); back?.focus?.({ preventScroll: true }); d(v); };
  el.addEventListener('mousedown', (e) => { if (e.target === el) finish(false); }); el.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') finish(false); if (e.key === 'Tab' || /^Arrow/.test(e.key)) { const f = [...box.querySelectorAll('button, input')]; const i = f.indexOf(document.activeElement); f[(i + (e.shiftKey || e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? f.length - 1 : 1)) % f.length].focus(); e.preventDefault(); } });
  ctx.confirm = ({ title, lines = [], ok = 'Tamam', kind = 'go', extra, focusNo = false }) => new Promise((res) => { finish(false); back = document.activeElement; done = res; setText(t, title); body.replaceChildren(h('ul', null, lines.map((l) => h('li', null, l))), extra || ''); setText(yes.label, ok); yes.className = 'btn big ' + kind; box.className = 'dialog k-' + kind; show(el, true); (extra?.querySelector?.('input') || (focusNo ? no : yes)).focus(); });
  ctx.confirming = () => !el.hidden; ctx.closeConfirm = () => finish(false);
  /** Düğmeyi kilitler, işlemi yollar, sonucu bildirir. msg: metin ya da (data) => metin */
  ctx.act = async (btn, a, args, msg, kind = 'good') => {
    if (btn && isOff(btn)) return { ok: false }; btn?.classList.add('busy'); setAttr(btn || el, 'aria-busy', btn ? 'true' : null); const r = await net.act(a, args); btn?.classList.remove('busy'); if (btn) setAttr(btn, 'aria-busy', null);
    if (r.ok) { const m = typeof msg === 'function' ? msg(r.data || {}) : msg; if (m) ui.notify(m, kind); audio?.ui?.(kind === 'money' ? 'cash' : 'ok'); } else { ui.notify(r.err || 'İşlem yapılamadı', 'bad'); } return r;
  };
}
