// Arayüzün tek giriş kapısı. İmzalar: docs/CONTRACT.md
import './style.css';
import { api, savedToken } from '../net.js';
import { h, icon, setText, show } from './dom.js';
import { createLogin, createLoading } from './login.js';
import { createHud } from './hud.js';
import { createChat } from './chat.js';
import { createTablet, createActions } from './tablet.js';

const TOAST_IC = { info: 'event', good: 'check', bad: 'enemy', money: 'econ' };
export function createUI({ root, store, net, settings, audio }) {
  root.classList.add('ada-ui'); let game = null, onToken = () => {}, onOut = () => {}, scale = 1, inGame = false, lastHud = null, booted = false;
  const toasts = h('div', { class: 'toasts', role: 'status', 'aria-live': 'polite' }), hudRoot = h('div', { class: 'layer' }), top = h('div', { class: 'layer' }), front = h('div', { class: 'layer' });
  const ctx = {
    store, net, settings, audio, game: () => game, hud: () => lastHud, captureKey: null, tabletOpen: () => tablet.isOpen(), closeTablet: () => tablet.close(),
    openApp: (id, arg) => (tablet.isOpen() ? tablet.toggle(id, arg ?? null) : tablet.toggle(id, arg)),
    async logout() { const t = savedToken(); tablet.close(); if (t) api('logout', { token: t }).catch(() => {}); await onOut(); },
  };
  const ui = {
    /** p: 0..1 ya da null (kapat) */
    setLoading(p, text) { loading.set(p, text); if (p == null) booted = true; connecting(); },
    showLogin(err) { inGame = false; tablet.close(); chat.close(); ctx.closeConfirm(); show(hud.el, false); show(chat.el, false); login.show(err); connecting(); },
    onLogin(f) { onToken = f; }, onLogout(f) { onOut = f; },
    bind(g) { game = g; },
    update(dt, hudState) { lastHud = hudState; tablet.update(dt); if (inGame && hudState) hud.update(dt, hudState, { scale, covered: tablet.isOpen() }); },
    setStats: (s) => hud.setStats(s),
    notify(text, kind = 'info') {
      const last = toasts.lastChild; if (last && last._x === text && !last.classList.contains('out')) { last._n = (last._n || 1) + 1; setText(last.lastChild, ` x${last._n}`); return; }
      const e = h('div', { class: 'toast t-' + kind }, icon(TOAST_IC[kind] || 'event'), h('span', null, text), h('b')); e._x = text; toasts.append(e); while (toasts.children.length > 3) toasts.firstChild.remove(); if (kind === 'bad') audio?.ui?.('error');
      const life = 2600 + Math.min(4000, text.length * 45); setTimeout(() => e.classList.add('out'), life); setTimeout(() => e.remove(), life + 300);
    },
    /** app: base build army invest diplo map rank news settings profile help (Türkçe eş adlar da olur) */
    toggleTablet(app, arg) { if (!inGame || !store.me || ctx.confirming()) return; tablet.toggle(app, arg); },
    isTabletOpen: () => tablet.isOpen(), hidesWorld: () => login.visible(), confirm: (o) => ctx.confirm(o),
    isTyping() { const a = document.activeElement; return login.visible() || chat.isOpen() || ctx.confirming() || !!ctx.captureKey || (!!a && root.contains(a) && a.matches('input:not([type=checkbox]):not([type=range]), textarea, select')); },
    openChat() { if (inGame && !tablet.isOpen()) chat.open(); },
    fatal(e) { loading.fatal(e); },
    login: () => login, tablet: () => tablet, // sınama
  };
  ctx.ui = ui; const hud = createHud({ root: hudRoot, ctx }), chat = createChat({ root: hudRoot, ctx }), tablet = createTablet({ root: top, ctx }); createActions({ root: top, ctx });
  const login = createLogin({ root: front, audio }), loading = createLoading(front); root.append(hudRoot, top, front, toasts);
  // Kayıtlı oturumla açılışta sunucu yanıt verene dek boş ekran kalmasın
  let cT = 0; const connecting = () => { clearTimeout(cT); loading.wait(false); if (booted && !inGame && !login.visible()) cT = setTimeout(() => { if (!inGame && !login.visible()) loading.wait(true); }, 250); };
  login.onToken((t) => onToken(t));
  store.on('hello', () => { inGame = true; login.hide(); loading.wait(false); clearTimeout(cT); show(hud.el, true); show(chat.el, true); });

  // Oyundan önce kaydolduğu için tuş atama ilk burada yakalanır
  addEventListener('keydown', (e) => { if (!ctx.captureKey) return; e.preventDefault(); e.stopImmediatePropagation(); ctx.captureKey(e); }, true);
  const applyScale = () => { const b = Math.min(innerWidth / 1600, innerHeight / 900); scale = Math.max(0.875, Math.min(1.4, b ** 0.62)) * (+settings.v.uiScale || 1); document.documentElement.style.fontSize = (16 * scale).toFixed(2) + 'px'; root.classList.toggle('tight', innerHeight / (16 * scale) < 45); login.refocus(); };
  addEventListener('resize', applyScale); settings.onChange((id) => { if (id === 'uiScale' || id === '*') applyScale(); }); applyScale();
  root.addEventListener('contextmenu', (e) => e.preventDefault()); root.addEventListener('click', (e) => { if (e.target.closest?.('.seg button, .stepper button, .switch, .pickrow, .picks button')) audio?.ui?.('click'); });
  return ui;
}
