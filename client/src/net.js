// Sunucu bağlantısı: HTTP hesap uçları + WebSocket + istek/yanıt.
const TOKEN_KEY = 'ada.token';

export async function api(path, body) {
  const r = await fetch('/api/' + path, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.err || 'Sunucuya ulaşılamadı'); return j;
}
export const savedToken = () => localStorage.getItem(TOKEN_KEY) || sessionStorage.getItem(TOKEN_KEY);
export function saveToken(t, remember = true) { clearToken(); (remember ? localStorage : sessionStorage).setItem(TOKEN_KEY, t); }
export function clearToken() { localStorage.removeItem(TOKEN_KEY); sessionStorage.removeItem(TOKEN_KEY); }

export function createNet() {
  let ws = null, token = null, nextId = 1, offset = 0, bestRtt = Infinity, retry = 0, closed = true, pingTimer = 0;
  const handlers = new Map(), pending = new Map();
  const emit = (t, m) => { const l = handlers.get(t); if (l) for (const f of l) f(m); };
  const net = {
    connected: false, rtt: 0,
    on(t, f) { if (!handlers.has(t)) handlers.set(t, new Set()); handlers.get(t).add(f); return () => handlers.get(t).delete(f); },
    send(m) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(m)); },
    /** Sunucu saati, epoch sn */
    time: () => Date.now() / 1000 + offset,
    connect(t) { token = t; closed = false; open(); },
    close() { closed = true; clearInterval(pingTimer); ws?.close(); ws = null; net.connected = false; },
    /** Tablet işlemi. Her zaman {ok, err?, data?} ile çözülür. */
    act(a, args = {}) {
      return new Promise((res) => {
        if (!net.connected) return res({ ok: false, err: 'Bağlantı yok' });
        const id = nextId++; const timer = setTimeout(() => { pending.delete(id); res({ ok: false, err: 'Sunucu yanıt vermedi' }); }, 8000);
        pending.set(id, (m) => { clearTimeout(timer); res(m); }); net.send({ t: 'act', id, a, args });
      });
    },
  };
  const ping = () => net.send({ t: 'ping', c: performance.now() });
  function open() {
    const sock = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws'); ws = sock;
    sock.onopen = () => sock.send(JSON.stringify({ t: 'auth', token }));
    sock.onmessage = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.t === 'res') { const p = pending.get(m.id); if (p) { pending.delete(m.id); p(m); } return; }
      if (m.t === 'pong') { const rtt = performance.now() - m.c; net.rtt = net.rtt ? net.rtt * 0.8 + rtt * 0.2 : rtt; if (rtt <= bestRtt + 5) { bestRtt = Math.min(bestRtt, rtt); offset = m.time + rtt / 2000 - Date.now() / 1000; } return; }
      if (m.t === 'hello') { net.connected = true; retry = 0; offset = m.time - Date.now() / 1000; bestRtt = Infinity; clearInterval(pingTimer); pingTimer = setInterval(ping, 3000); ping(); }
      if (m.t === 'denied') { closed = true; clearToken(); }
      if (m.t === 'kicked') closed = true;
      emit(m.t, m);
    };
    sock.onclose = () => {
      if (ws !== sock) return; const was = net.connected; net.connected = false; clearInterval(pingTimer);
      if (was) emit('offline', {}); if (!closed) setTimeout(open, Math.min(8000, 700 * 2 ** retry++));
    };
  }
  return net;
}
