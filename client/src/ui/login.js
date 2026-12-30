// Giriş / kayıt, yükleme, bağlanma ve kritik hata ekranları.
import { NATION_COLORS } from '../../../shared/config.js';
import { api, saveToken } from '../net.js';
import { h, button, emblemSvg, icon, inkOn, num, setAttr, setText, show, toggle } from './dom.js';
import { EMBLEMS } from './assets.js';
import { createScene } from './scene.js';

const COLOR_NAMES = ['Mavi', 'Kırmızı', 'Yeşil', 'Sarı', 'Mor', 'Turkuaz', 'Turuncu', 'Pembe', 'Zeytin', 'Çivit', 'Altın', 'Çelik'];
export function createLogin({ root, audio }) {
  let onToken = () => {}, mode = 'login', busy = false, timer = 0;
  const cv = h('canvas', { class: 'scene', 'aria-hidden': 'true' }), scene = createScene(cv);
  const pick = { color: NATION_COLORS[(Math.random() * NATION_COLORS.length) | 0], emblem: (Math.random() * EMBLEMS.length) | 0 };

  const field = (id, label, props, hint) => { const input = h('input', { id: 'lg-' + id, name: id, 'aria-describedby': 'lg-' + id + '-e', autocomplete: 'off', spellcheck: 'false', ...props }), err = h('p', { class: 'ferr', id: 'lg-' + id + '-e', role: 'alert' }); const el = h('div', { class: 'field' }, h('label', { for: 'lg-' + id }, label), input, hint && h('p', { class: 'fhint' }, hint), err); input.addEventListener('input', () => setErr(id, '')); return { el, input, err }; };
  const F = {
    name: field('name', 'Kullanıcı adı', { type: 'text', maxlength: 16, autocomplete: 'username' }),
    password: field('password', 'Şifre', { type: 'password', maxlength: 128, autocomplete: 'current-password' }),
    nation: field('nation', 'Devletinin adı', { type: 'text', maxlength: 24 }),
  };
  const eye = h('button', { type: 'button', class: 'eye', 'aria-pressed': 'false', onclick: () => { const on = F.password.input.type === 'password'; F.password.input.type = on ? 'text' : 'password'; setText(eye, on ? 'Gizle' : 'Göster'); setAttr(eye, 'aria-pressed', String(on)); } }, 'Göster');
  F.password.input.after(eye); F.password.el.classList.add('haseye');
  function setErr(id, text) { const f = F[id]; setText(f.err, text); toggle(f.el, 'bad', text); setAttr(f.input, 'aria-invalid', text ? 'true' : null); }

  const radios = (label, items, get, set) => {
    const el = h('div', { class: 'picks', role: 'radiogroup', 'aria-label': label });
    const btns = items.map((it, i) => h('button', { type: 'button', role: 'radio', 'aria-label': it.label, title: it.label, onclick: () => { set(i); paint(); } }, it.node));
    const paint = () => btns.forEach((b, i) => { const on = i === get(); setAttr(b, 'aria-checked', String(on)); b.tabIndex = on ? 0 : -1; });
    el.addEventListener('keydown', (e) => { const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (!d) return; e.preventDefault(); const n = (get() + d + items.length) % items.length; set(n); paint(); btns[n].focus(); });
    el.append(...btns); paint(); return el;
  };
  const colors = radios('Renk', NATION_COLORS.map((c, i) => ({ label: COLOR_NAMES[i] || c, node: h('span', { class: 'sw', style: { background: c } }) })), () => NATION_COLORS.indexOf(pick.color), (i) => { pick.color = NATION_COLORS[i]; paintFlag(); });
  const emblems = radios('Amblem', EMBLEMS.map((e, i) => ({ label: e.name, node: emblemSvg(i) })), () => pick.emblem, (i) => { pick.emblem = i; paintFlag(); });
  colors.classList.add('colors'); emblems.classList.add('emblems');
  const paintFlag = () => { emblems.style.setProperty('--c', pick.color); emblems.style.setProperty('--ci', inkOn(pick.color)); scene.set(mode === 'register' ? { ...pick, name: F.nation.input.value.trim() } : { color: '#d6461f', emblem: 0, name: '' }); };
  F.nation.input.addEventListener('input', paintFlag);

  const remember = h('input', { type: 'checkbox', id: 'lg-rem', checked: true });
  const regOnly = h('div', { class: 'regonly' }, F.nation.el, h('div', { class: 'field' }, h('span', { class: 'lab' }, 'Renk'), colors), h('div', { class: 'field' }, h('span', { class: 'lab' }, 'Amblem'), emblems));
  const general = h('p', { class: 'ferr general', role: 'alert' });
  const submit = h('button', { type: 'submit', class: 'btn go big' }, h('span', null, 'Giriş yap'));
  const form = h('form', { novalidate: true, onsubmit: send }, F.name.el, F.password.el, regOnly, h('label', { class: 'check' }, remember, h('span', null, 'Beni hatırla')), general, submit);
  const tabs = h('div', { class: 'ltabs', role: 'tablist' }, ...['login', 'register'].map((m) => h('button', { type: 'button', role: 'tab', 'data-m': m, onclick: () => { setMode(m); audio?.ui?.('click'); } }, m === 'login' ? 'Giriş yap' : 'Kayıt ol')));
  const info = h('p', { class: 'linfo' });
  const panel = h('section', { class: 'lpanel', 'aria-label': 'Hesap' }, h('h1', null, 'Ada ', h('br'), 'Komutanı'), h('p', { class: 'lead' }, 'Küçük bir adayla başla. Denizi kumla doldur, ordunu kur, savaş ya da anlaş.'), tabs, form, info);
  const el = h('div', { class: 'login', hidden: true }, cv, panel);
  el.addEventListener('keydown', (e) => e.stopPropagation());
  root.append(el);

  function setMode(m) {
    mode = m; for (const t of tabs.children) { const on = t.dataset.m === m; setAttr(t, 'aria-selected', String(on)); }
    show(regOnly, m === 'register'); toggle(el, 'reg', m === 'register'); setText(submit.firstChild, m === 'login' ? 'Giriş yap' : 'Devletini kur'); F.password.input.autocomplete = m === 'login' ? 'current-password' : 'new-password';
    for (const k in F) setErr(k, ''); setText(general, ''); paintFlag();
  }
  function check() {
    const n = F.name.input.value.trim(), p = F.password.input.value, bad = [];
    const fail = (id, t) => { setErr(id, t); bad.push(id); };
    if (!n) fail('name', 'Kullanıcı adını yaz.'); else if (mode === 'register' && (n.length < 3 || n.length > 16)) fail('name', 'Ad 3-16 karakter olmalı.'); else if (mode === 'register' && !/^[\p{L}\d_]+$/u.test(n)) fail('name', 'Yalnız harf, rakam ve _ kullan.');
    if (!p) fail('password', 'Şifreni yaz.'); else if (mode === 'register' && p.length < 6) fail('password', 'Şifre en az 6 karakter olmalı.');
    if (mode === 'register' && F.nation.input.value.trim().length < 3) fail('nation', 'Devlet adı en az 3 harf olmalı.');
    if (bad.length) F[bad[0]].input.focus(); return !bad.length;
  }
  async function send(e) {
    e.preventDefault(); if (busy || !check()) return; busy = true; submit.classList.add('busy'); setText(general, '');
    const body = { name: F.name.input.value.trim(), password: F.password.input.value }; if (mode === 'register') Object.assign(body, { nation: F.nation.input.value.trim(), color: pick.color, emblem: pick.emblem });
    try { const r = await api(mode, body); saveToken(r.token, remember.checked); F.password.input.value = ''; audio?.ui?.('ok'); setText(general, ''); setText(submit.firstChild, 'Bağlanılıyor'); onToken(r.token); } catch (err) {
      const m = err instanceof TypeError ? 'Sunucuya ulaşılamadı. Sunucunun açık olduğundan emin ol.' : err.message, l = m.toLocaleLowerCase('tr-TR'); audio?.ui?.('error');
      const id = mode === 'register' && /devlet|ülke/.test(l) ? 'nation' : /şifre/.test(l) ? 'password' : /(^|\s)(kullanıcı|ad|isim|adı)(\s|$)/.test(l) ? 'name' : null;
      if (id) { setErr(id, m); F[id].input.focus(); } else setText(general, m);
    }
    busy = false; submit.classList.remove('busy');
  }
  async function loadInfo() { try { const i = await api('info'); setText(info, `${num(i.players)} kayıtlı oyuncu, ${num(i.online)} kişi çevrimiçi, ${num(i.nations)} devlet`); } catch { setText(info, 'Sunucu şu anda yanıt vermiyor.'); } }

  setMode('login');
  return {
    el, scene, setMode, onToken: (f) => { onToken = f; }, visible: () => !el.hidden,
    show(err) { const was = el.hidden; show(el, true); setMode(mode); busy = false; submit.classList.remove('busy'); setText(general, err || ''); scene.set({ focus: innerWidth > 900 ? 0.5 + 0.5 * panel.offsetWidth / innerWidth : 0.5 }); scene.start(); loadInfo(); clearInterval(timer); timer = setInterval(loadInfo, 15000); if (was) setTimeout(() => F.name.input.focus(), 60); },
    hide() { show(el, false); mode = 'login'; scene.stop(); clearInterval(timer); F.password.input.value = ''; },
    refocus() { scene.set({ focus: innerWidth > 900 ? 0.5 + 0.5 * panel.offsetWidth / innerWidth : 0.5 }); },
  };
}

const TIPS = ['Cephe Adası\'nda vurduğun her düşman para kazandırır.', 'Enerji yetmezse gelirin ve savunman düşer. Santrali erken kur.', 'Müttefikine savaş açabilirsin ama itibarın ağır düşer.', 'Denizi doldurdukça kare fiyatı artar; önce gelir, sonra toprak.', 'Radar, SAM ve uçaksavarların menzilini artırır.', 'Uçakta hızını kaybedersen kaldırma kuvveti biter: burnu indir, gaz ver.', 'Çevrimdışıyken üssüne saldırılamaz.'];
export function createLoading(root) {
  const bar = h('div', { class: 'scalebar' }, ...Array.from({ length: 10 }, () => h('i'))), text = h('p', { class: 'ltext', 'aria-live': 'polite' }), tip = h('p', { class: 'ltip' }), pctEl = h('span', { class: 'lpct' });
  const el = h('div', { class: 'loading', hidden: true }, h('div', { class: 'lbox' }, h('h1', null, 'Ada Komutanı'), h('div', { class: 'lrow' }, text, pctEl), bar, tip)); root.append(el);
  const fatal = h('div', { class: 'fatal', role: 'alertdialog', hidden: true }), wait = h('div', { class: 'loading', hidden: true }, h('div', { class: 'lbox' }, h('h1', null, 'Ada Komutanı'), h('p', { class: 'ltext' }, 'Sunucuya bağlanılıyor'), h('div', { class: 'scalebar run' }, ...Array.from({ length: 10 }, () => h('i'))), h('p', { class: 'ltip' }, 'Bağlantı kurulunca adana döneceksin.'))); root.append(wait, fatal);
  return {
    set(p, t) { const on = p != null; if (on && el.hidden) setText(tip, TIPS[(Math.random() * TIPS.length) | 0]); show(el, on); if (!on) return; if (t) setText(text, t); setText(pctEl, '%' + Math.round(p * 100)); [...bar.children].forEach((c, i) => c.style.setProperty('--v', Math.max(0, Math.min(1, p * 10 - i)))); },
    wait: (on) => show(wait, on), visible: () => !el.hidden,
    fatal(e) {
      const msg = String(e?.message || e || 'Bilinmeyen hata'), gl = /webgl|context/i.test(msg);
      fatal.replaceChildren(h('div', { class: 'fbox' }, icon('enemy'), h('h1', null, 'Oyun başlatılamadı'), h('p', null, gl ? 'Tarayıcın 3B çizimi açamadı. Ekran kartı sürücünü güncelle ve tarayıcı ayarlarında donanım hızlandırmayı aç.' : 'Sayfayı yenile. Sorun sürerse sunucu penceresindeki iletilere bak.'), h('pre', null, msg), button('Sayfayı yenile', () => location.reload(), { cls: 'go' }))); show(el, false); show(wait, false); show(fatal, true);
    },
  };
}
