// Ayarlar: ekran settings.js SCHEMA ve KEY_DEFS'ten kendiliğinden üretilir, değişiklik anında uygulanır.
import { SCHEMA, KEY_DEFS, normalizeTabOrder, stepTabOrder } from '../../settings.js';
import { h, icon, button, segmented, sync, setText, setAttr, setOff, show, keyName, toggle } from '../dom.js';
const KG = { 'Hareket ve sürüş': ['forward', 'back', 'left', 'right', 'jump', 'sprint', 'crouch', 'brake', 'use'], 'Uçuş ve silah': ['rollLeft', 'rollRight', 'gear', 'flare', 'lock', 'reload', 'view', 'freeLook'], 'Ekranlar': ['tablet', 'map', 'build', 'chat'] };
export default {
  id: 'settings', name: 'Ayarlar', keys: [],
  mount(el, ctx) {
    const { settings } = ctx, set = {}, kb = {}, groups = {}, rows = {}; let tab = SCHEMA[0].group;
    const names = Object.fromEntries([...SCHEMA.map((g) => g.group), 'Tuşlar'].map((g) => [g, g])), full = button('Tam ekran', () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen().catch(() => ctx.ui.notify('Tarayıcı tam ekrana izin vermedi', 'bad'))), { cls: 'light', ic: 'full' });
    const seg = segmented(names, tab, (k) => { tab = k; refresh(); }, 'Ayar grubu'), reset = button('Varsayılana dön', async () => { if (await ctx.confirm({ title: 'Bütün ayarlar sıfırlansın mı?', lines: ['Görüntü, ses, kontroller ve tuşlar ilk haline döner.', 'Oyundaki ilerlemen etkilenmez.'], ok: 'Ayarları sıfırla', kind: 'warn' })) { settings.reset(); ctx.ui.notify('Ayarlar varsayılana döndü', 'info'); } }, { cls: 'light' });
    const body = h('div', { class: 'scroll' }); el.append(h('div', { class: 'toolbar' }, seg, h('span', { class: 'sp' }), full, reset), body);
    const fmt = (i, v) => (i.unit ? v + ' ' + i.unit : i.max <= 1.5 && i.min >= 0 ? '%' + Math.round(v * 100) : String(Math.round(v * 100) / 100).replace('.', ',')).replace(' °', '°');
    for (const g of SCHEMA) {
      const box = groups[g.group] = h('div', { class: 'setgrid' }); body.append(box);
      for (const i of g.items) {
        const id = 'st-' + i.id; let c;
        if (i.type === 'bool') { const x = h('input', { type: 'checkbox', id, class: 'switch', role: 'switch', onchange: () => settings.set(i.id, x.checked) }); c = x; set[i.id] = (v) => { x.checked = !!v; }; }
        else if (i.type === 'choice' && Object.keys(i.options).length <= 4 && Object.values(i.options).join('').length < 34) { c = segmented(i.options, settings.v[i.id], (k) => settings.set(i.id, k), i.name); set[i.id] = (v) => c.set(v); }
        else if (i.type === 'choice') { const x = h('select', { id, onchange: () => settings.set(i.id, x.value) }, Object.entries(i.options).map(([k, n]) => h('option', { value: k }, n))); c = x; set[i.id] = (v) => { x.value = v; }; }
        else { const out = h('output', { for: id }), late = i.id === 'uiScale', x = h('input', { type: 'range', id, min: i.min, max: i.max, step: i.step, oninput: () => { paint(+x.value); if (!late) settings.set(i.id, +x.value); }, onchange: () => late && settings.set(i.id, +x.value) }), paint = (v) => { setText(out, fmt(i, v)); x.style.setProperty('--p', (v - i.min) / (i.max - i.min)); }; c = h('span', { class: 'range' }, x, out); set[i.id] = (v) => { if (document.activeElement !== x || +x.value !== v) x.value = v; paint(+v); }; }
        box.append(rows[i.id] = h('div', { class: 'set' }, h('label', { for: id }, i.name), c));
      }
    }
    const tabMeta = new Map((ctx.tabletTabs || []).map((t) => [t.id, t])), defTabIds = (ctx.tabletTabs || []).map((t) => t.id);
    const tabList = h('div', { class: 'taborder-list' }), tabReset = button('Varsayılan sıraya dön', () => { settings.set('tabOrder', []); ctx.ui.notify('Tablet sekme sırası varsayılana döndü', 'info'); }, { cls: 'light' });
    if (groups['Arayüz'] && defTabIds.length) {
      groups['Arayüz'].append(h('div', { class: 'taborder' }, h('div', { class: 'taborder-head' }, h('h3', null, 'Tablet Sekme Sırası'), tabReset), h('p', { class: 'note' }, 'Sol sekme çubuğundaki sekmeleri sürükleyip bırakarak veya aşağıdaki oklarla sırasını kişiselleştirebilirsin.'), tabList));
    }
    const kbox = groups['Tuşlar'] = h('div', { class: 'keycols' }); body.append(kbox); let wait = null; const stopWait = () => { if (wait) { toggle(kb[wait], 'wait', false); wait = null; ctx.captureKey = null; refresh(); } }, all = new Set(Object.values(KG).flat()), rest = Object.keys(KEY_DEFS).filter((k) => !all.has(k)); if (rest.length) KG['Diğer'] = rest;
    for (const [t, L] of Object.entries(KG)) kbox.append(h('div', null, h('h3', null, t), L.filter((k) => KEY_DEFS[k]).map((k) => { const b = kb[k] = h('button', { type: 'button', class: 'keyb', onclick: () => { stopWait(); wait = k; toggle(b, 'wait', true); setText(b, 'Yeni tuşa bas'); ctx.captureKey = (e) => { if (e.code !== 'Escape') { const old = Object.keys(settings.keys).find((o) => o !== k && settings.keys[o] === e.code); settings.setKey(k, e.code); if (old) ctx.ui.notify(`${keyName(e.code)} tuşu "${KEY_DEFS[old][0]}" ile yer değiştirdi`, 'info'); } stopWait(); }; } }); setAttr(b, 'aria-label', KEY_DEFS[k][0] + ' tuşunu değiştir'); return h('div', { class: 'set' }, h('span', null, KEY_DEFS[k][0]), b); })));
    kbox.append(h('p', { class: 'note' }, 'Değiştirmek için tuşa tıkla, sonra yeni tuşa bas. Esc vazgeçer. Silahlar 1, 2, 3 ile seçilir; Esc fareyi serbest bırakır.'));
    function refresh() { for (const g in groups) show(groups[g], g === tab); for (const k in set) set[k](settings.v[k]); const po = document.documentElement.classList.contains('potato'); for (const k of ['shadows', 'bloom']) show(rows[k], !po); // patates modunda karşılığı yok
      if (defTabIds.length) {
        const order = normalizeTabOrder(settings.v.tabOrder, defTabIds);
        const isDef = order.every((id, i) => id === defTabIds[i]);
        setOff(tabReset, isDef, isDef ? 'Sekmeler zaten varsayılan sırada' : '');
        sync(tabList, order, (id) => id, (id) => {
          const meta = tabMeta.get(id) || { id, name: id, icon: id };
          const r = { idx: h('span', { class: 'tord-idx' }), nm: h('strong', null, meta.name), up: button('▲', () => settings.set('tabOrder', stepTabOrder(settings.v.tabOrder, defTabIds, id, -1)), { cls: 'light', title: 'Yukarı taşı' }), dn: button('▼', () => settings.set('tabOrder', stepTabOrder(settings.v.tabOrder, defTabIds, id, 1)), { cls: 'light', title: 'Aşağı taşı' }) };
          setAttr(r.up, 'aria-label', `${meta.name} sekmesini yukarı taşı`); setAttr(r.dn, 'aria-label', `${meta.name} sekmesini aşağı taşı`);
          const e = h('div', { class: 'taborder-row' }, r.idx, icon(meta.icon), r.nm, r.up, r.dn); e.r = r; return e;
        }, (e, id) => {
          const i = order.indexOf(id);
          setText(e.r.idx, `${i + 1}.`);
          setOff(e.r.up, i === 0, ''); setOff(e.r.dn, i === order.length - 1, '');
        });
      }
      for (const k in kb) if (wait !== k) setText(kb[k], keyName(settings.keys[k])); setText(full.label, document.fullscreenElement ? 'Tam ekrandan çık' : 'Tam ekran'); }
    document.addEventListener('fullscreenchange', refresh); return { refresh, hide: stopWait, open: (a) => { if (names[a]) { tab = a; seg.set(a); refresh(); } } };
  },
};
