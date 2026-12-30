// WebSocket hattı: bağlantı, ping ve saat eşleme. Ayrı iş parçacığında çalışır (linkWorker.js); böylece ping ve sunucu saati
// ekran çizimini beklemez. Worker açılamazsa aynı kod ana iş parçacığında çalışır.
const PING_MS = 1000, SHOWN = 5, CLOCK = 20;

/** post(ileti): {k:'msg',g,m} | {k:'ping',g,rtt,offset} | {k:'closed',g} ; g: bağlantı numarası */
export function createLink(post, { Socket = globalThis.WebSocket, pingMs = PING_MS } = {}) {
  let ws = null, timer = 0;
  const stop = () => { clearInterval(timer); const o = ws; ws = null; if (o) { o.onclose = o.onmessage = null; o.close(); } };
  function open(g, url, token) {
    stop(); const sock = ws = new Socket(url), last = []; const ping = () => { if (sock.readyState === 1) sock.send(JSON.stringify({ t: 'ping', c: performance.now() })); };
    sock.onopen = () => sock.send(JSON.stringify({ t: 'auth', token }));
    sock.onmessage = (ev) => {
      const now = performance.now(), m = JSON.parse(ev.data); if (m.t !== 'pong') { post({ k: 'msg', g, m }); if (m.t === 'hello') { clearInterval(timer); timer = setInterval(ping, pingMs); ping(); } return; }
      const rtt = now - m.c; last.push({ rtt, off: m.time + rtt / 2000 - Date.now() / 1000 }); if (last.length > CLOCK) last.shift();
      // gösterilen: son ölçümlerin ortancası (tek takılma pingi bozmaz) ; saat: en hızlı gidiş dönüşe göre
      const r = last.slice(-SHOWN).map((x) => x.rtt).sort((a, b) => a - b), best = last.reduce((a, b) => (b.rtt < a.rtt ? b : a)); post({ k: 'ping', g, rtt: r[(r.length - 1) >> 1], offset: best.off });
    };
    sock.onclose = () => { if (ws !== sock) return; clearInterval(timer); ws = null; post({ k: 'closed', g }); };
  }
  return { handle(c) { if (c.k === 'open') open(c.g, c.url, c.token); else if (c.k === 'send') { if (ws?.readyState === 1) ws.send(c.s); } else if (c.k === 'close') stop(); } };
}
