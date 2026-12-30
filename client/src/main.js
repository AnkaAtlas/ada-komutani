// Parçaları birbirine bağlar. Modül arayüzleri: docs/CONTRACT.md
import { createSettings } from './settings.js';
import { createNet, savedToken, clearToken } from './net.js';
import { createStore, bindStore } from './store.js';
import { bindMarks } from './marks.js';
import { detect } from './detect.js';
import { createAudio } from './audio/audio.js';
import { createEngine } from './engine/engine.js';
import { createGame } from './game/game.js';
import { createUI } from './ui/ui.js';

const canvas = document.getElementById('view'), root = document.getElementById('ui');
const settings = createSettings(), net = createNet(), store = createStore();
bindStore(store, net); bindMarks(store, net, settings);
if (settings.fresh) { const d = detect(); settings.setAuto(d.tier); console.info(`Grafik düzeyi: ${d.tier} (ekran kartı ${d.gpu?.toFixed(2)} ms, işlemci ${d.cpu?.toFixed(1)} ms, ${d.name})`); }
const audio = createAudio(settings);
const ui = createUI({ root, store, net, settings, audio });

async function boot() {
  ui.setLoading(0, 'Hazırlanıyor');
  const engine = await createEngine({ canvas, settings });
  await engine.load((p, text) => ui.setLoading(p, text));
  const game = createGame({ engine, net, store, settings, ui, audio, canvas });
  ui.bind(game, engine);

  store.on('hello', () => { engine.clearNations(); for (const n of store.nations.values()) engine.setNation(n); engine.setEnvironment({ weather: store.weather }); });
  store.on('nation', (n) => engine.setNation(n));
  store.on('weather', () => engine.setEnvironment({ weather: store.weather }));
  document.documentElement.classList.toggle('potato', engine.potato); let asked = settings.v.quality;
  settings.onChange(async (id) => {
    engine.applySettings(); const q = settings.v.quality; if ((id !== 'quality' && id !== '*') || q === asked) return; asked = q; if ((q === 'potato') === engine.potato) return;
    // patates modu modelleri ve dokuları baştan küçük yükler: sayfa yenilenmeli
    if (await ui.confirm({ title: 'Oyun yeniden açılsın mı?', lines: [q === 'potato' ? 'Patates modu hafif model ve dokuları baştan yükler.' : 'Ayrıntılı model ve dokular baştan yüklenir.', 'Araçtaysan önce güvenli bir yerde in.', 'Vazgeçersen bir sonraki açılışta uygulanır.'], ok: 'Yeniden aç', kind: 'go' })) location.reload();
  });
  addEventListener('resize', () => engine.resize());

  ui.setLoading(null);
  net.on('denied', (m) => ui.showLogin(m.ban ? m.err : 'Oturumun sona ermiş, yeniden giriş yap.'));
  net.on('reset', (m) => { game.stop(); try { for (const k of Object.keys(localStorage)) if (k.startsWith('ada.marks.')) localStorage.removeItem(k); } catch { /* depolama kapalı */ } if (m.accounts) clearToken(); ui.notify('Oyun sıfırlandı, yeniden açılıyor', 'info'); setTimeout(() => location.reload(), 1500); });
  net.on('kicked', (m) => { game.stop(); ui.showLogin(m.err || 'Bu hesap başka yerden açıldı.'); });
  ui.onLogin((token) => net.connect(token));
  ui.onLogout(async () => { game.stop(); net.close(); clearToken(); ui.showLogin(); });
  const t = savedToken(); if (t) net.connect(t); else ui.showLogin();

  // Çözünürlük tabana inmişken kare hızı hâlâ düşükse bir alt düzeye geç; en altta patates modunu öner
  let bad = 0, told = false; const DOWN = { ultra: 'high', high: 'medium', medium: 'low' };
  function watch(dt) {
    if (!settings.v.autoQuality || engine.potato || told || !engine.pipeline.atFloor || ui.isTabletOpen()) { bad = 0; return; } bad = dt > 1 / 28 ? bad + dt : Math.max(0, bad - dt * 2); if (bad < 7) return; bad = 0;
    const n = DOWN[settings.v.quality]; if (n) { settings.set('quality', n); ui.notify('Oyun zorlanıyordu, grafik kalitesi düşürüldü', 'info'); } else { told = true; ui.notify('Oyun yavaşsa Tablet > Ayarlar > Grafik kalitesi: Patates', 'info'); }
  }
  let last = performance.now(), acc = 0, held = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    const lim = +settings.v.fpsLimit; if (lim && now - last < 1000 / lim - 1.5) return;
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    if (ui.hidesWorld()) { ui.update(dt, game.hud); return; } // giriş ekranı sahneyi tümüyle örter: 3B çizme
    game.update(dt); // kamera ve varlıklar
    held += dt; if (!(ui.isTabletOpen() && held < (engine.potato ? 0.09 : 0.045))) { engine.update(held, net.time()); engine.render(); held = 0; } // tablet açıkken arkası seyrek çizilir
    watch(dt);
    ui.update(dt, game.hud);
    if (settings.v.showStats && (acc += dt) > 0.25) { acc = 0; ui.setStats({ ...engine.stats(), rtt: net.rtt }); }
  }
  requestAnimationFrame(frame);
  window.__ada = { engine, game, net, store, settings, ui }; // hata ayıklama ve otomatik test
}
boot().catch((e) => { console.error(e); ui.fatal(e); });
