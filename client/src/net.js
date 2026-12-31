// Sunucu bağlantısı: HTTP hesap uçları + istek/yanıt. WebSocket'in kendisi link.js'te, ayrı iş parçacığındadır.
import { createLink } from './link.js';

const TOKEN_KEY = 'ada.token';

export async function api(path, body) {
  const r = await fetch('/api/' + path, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.err || 'Sunucuya ulaşılamadı'); return j;
}
export const savedToken = () => localStorage.getItem(TOKEN_KEY) || sessionStorage.getItem(TOKEN_KEY);
export function saveToken(t, remember = true) { clearToken(); (remember ? localStorage : sessionStorage).setItem(TOKEN_KEY, t); }
export function clearToken() { localStorage.removeItem(TOKEN_KEY); sessionStorage.removeItem(TOKEN_KEY); }
/** Ters vekil (Nginx/Caddy/Cloudflare) arkasında hem http/ws hem https/wss ile standart (80/443) ve özel portlarda çalışır. */
export function wsUrl(loc = globalThis.location) {
  const proto = loc?.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${loc.host}/ws`;
}

function startLink(on) {
  try { const w = new Worker(new URL('./linkWorker.js', import.meta.url), { type: 'module' }); w.onmessage = (e) => on(e.data); return (c) => w.postMessage(c); } catch { const l = createLink(on); return (c) => l.handle(c); }
}

export function createNet() {
  let link = null, gen = 0, token = null, nextId = 1, offset = 0, retry = 0, closed = true;
  const handlers = new Map(), pending = new Map();
  const emit = (t, m) => { const l = handlers.get(t); if (l) for (const f of l) f(m); };
  const net = {
    connected: false, /** ağ gidiş dönüşü (ms); çizim süresini içermez */ rtt: 0,
    on(t, f) { if (!handlers.has(t)) handlers.set(t, new Set()); handlers.get(t).add(f); return () => handlers.get(t).delete(f); },
    send(m) { if (net.connected) link({ k: 'send', s: JSON.stringify(m) }); },
    /** Sunucu saati, epoch sn */
    time: () => Date.now() / 1000 + offset,
    connect(t) { token = t; closed = false; open(); },
    close() { closed = true; gen++; link?.({ k: 'close' }); net.connected = false; },
    /** Tablet işlemi. Her zaman {ok, err?, data?} ile çözülür. */
    act(a, args = {}) {
      return new Promise((res) => {
        if (!net.connected) return res({ ok: false, err: 'Bağlantı yok' });
        const id = nextId++; const timer = setTimeout(() => { pending.delete(id); res({ ok: false, err: 'Sunucu yanıt vermedi' }); }, 8000);
        pending.set(id, (m) => { clearTimeout(timer); res(m); }); net.send({ t: 'act', id, a, args });
      });
    },
  };
  function onLink({ k, g, m, rtt, offset: off }) {
    if (g !== gen) return; // eski bağlantıdan kalan
    if (k === 'ping') { net.rtt = rtt; offset = off; return; }
    if (k === 'closed') { const was = net.connected; net.connected = false; if (was) emit('offline', {}); if (!closed) setTimeout(() => { if (!closed && g === gen) open(); }, Math.min(8000, 700 * 2 ** retry++)); return; }
    if (m.t === 'res') { const p = pending.get(m.id); if (p) { pending.delete(m.id); p(m); } return; }
    if (m.t === 'hello') { net.connected = true; retry = 0; if (!offset) offset = m.time - Date.now() / 1000; }
    if (m.t === 'denied') { closed = true; clearToken(); }
    if (m.t === 'kicked') closed = true;
    emit(m.t, m);
  }
  function open() { link ||= startLink(onLink); link({ k: 'open', g: ++gen, url: wsUrl(), token }); }
  return net;
}
