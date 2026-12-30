// Bütün ayarlar. Tablet bu şemadan ekranını üretir; değişiklik anında uygulanır ve saklanır.
const KEY = 'ada.settings';
export const SCHEMA = [
  { group: 'Görüntü', items: [
    { id: 'quality', name: 'Grafik kalitesi', type: 'choice', def: 'high', options: { potato: 'Patates', low: 'Düşük', medium: 'Orta', high: 'Yüksek', ultra: 'Ultra' } },
    { id: 'renderScale', name: 'Çözünürlük ölçeği', type: 'range', min: 0.35, max: 1.5, step: 0.05, def: 1 },
    { id: 'dynamicRes', name: 'Akıcılık için çözünürlüğü otomatik düşür', type: 'bool', def: true },
    { id: 'autoQuality', name: 'Zorlanırsa kaliteyi otomatik düşür', type: 'bool', def: true },
    { id: 'viewDistance', name: 'Görüş mesafesi', type: 'range', min: 2000, max: 9000, step: 500, def: 6000, unit: 'm' },
    { id: 'shadows', name: 'Gölgeler', type: 'choice', def: 'high', options: { off: 'Kapalı', low: 'Düşük', high: 'Yüksek' } },
    { id: 'bloom', name: 'Işıma efekti', type: 'bool', def: true },
    { id: 'particles', name: 'Parçacık yoğunluğu', type: 'range', min: 0.2, max: 1, step: 0.1, def: 1 },
    { id: 'rain', name: 'Yağmur görüntüsü', type: 'bool', def: true },
    { id: 'occlusion', name: 'Occlusion culling', type: 'bool', def: true },
    { id: 'firstPerson', name: 'Yürürken birinci şahıs görüş', type: 'bool', def: false },
    { id: 'fov', name: 'Görüş açısı', type: 'range', min: 55, max: 100, step: 1, def: 72, unit: '°' },
    { id: 'fpsLimit', name: 'FPS sınırı', type: 'choice', def: '0', options: { 0: 'Sınırsız', 30: '30', 60: '60', 120: '120' } },
    { id: 'showStats', name: 'Performans göstergesi', type: 'bool', def: false },
  ] },
  { group: 'Ses', items: [
    { id: 'volMaster', name: 'Ana ses', type: 'range', min: 0, max: 1, step: 0.05, def: 0.7 },
    { id: 'volFx', name: 'Silah ve patlama', type: 'range', min: 0, max: 1, step: 0.05, def: 0.8 },
    { id: 'volEngine', name: 'Motorlar', type: 'range', min: 0, max: 1, step: 0.05, def: 0.7 },
    { id: 'volAmbient', name: 'Ortam', type: 'range', min: 0, max: 1, step: 0.05, def: 0.5 },
    { id: 'volUi', name: 'Arayüz', type: 'range', min: 0, max: 1, step: 0.05, def: 0.6 },
  ] },
  { group: 'Kontroller', items: [
    { id: 'sens', name: 'Fare hassasiyeti', type: 'range', min: 0.2, max: 3, step: 0.05, def: 1 },
    { id: 'aimSens', name: 'Nişan hassasiyeti', type: 'range', min: 0.2, max: 2, step: 0.05, def: 0.7 },
    { id: 'invertY', name: 'Fareyi ters çevir (yürürken)', type: 'bool', def: false },
    { id: 'invertFlight', name: 'Fareyi ters çevir (uçarken)', type: 'bool', def: false },
    { id: 'flightMode', name: 'Uçuş kontrolü', type: 'choice', def: 'assist', options: { assist: 'Fareyle hedefe uç (kolay)', direct: 'Doğrudan kumanda (gerçekçi)' } },
    { id: 'autoRudder', name: 'Otomatik dümen', type: 'bool', def: true },
  ] },
  { group: 'Arayüz', items: [
    { id: 'uiScale', name: 'Arayüz boyutu', type: 'range', min: 0.8, max: 1.4, step: 0.05, def: 1 },
    { id: 'showNames', name: 'İsim etiketleri', type: 'bool', def: true },
    { id: 'showMinimap', name: 'Mini harita', type: 'bool', def: true },
    { id: 'shareMarks', name: 'İşaretlerimi müttefiklerime göster', type: 'bool', def: true },
    { id: 'showHints', name: 'İpuçları', type: 'bool', def: true },
    { id: 'reduceShake', name: 'Kamera sarsıntısını azalt', type: 'bool', def: false },
  ] },
];
/** Kalite seçilince birlikte değişen ayarlar; oyuncu sonra tek tek değiştirebilir. */
export const PRESETS = {
  potato: { renderScale: 0.7, dynamicRes: true, viewDistance: 2500, shadows: 'off', bloom: false, particles: 0.3 },
  low: { renderScale: 0.9, dynamicRes: true, viewDistance: 4000, shadows: 'low', bloom: false, particles: 0.6 },
  medium: { renderScale: 1, dynamicRes: true, viewDistance: 5000, shadows: 'low', bloom: true, particles: 0.8 },
  high: { renderScale: 1, dynamicRes: true, viewDistance: 6000, shadows: 'high', bloom: true, particles: 1 },
  ultra: { renderScale: 1, dynamicRes: true, viewDistance: 8000, shadows: 'high', bloom: true, particles: 1 },
};
// KeyboardEvent.code değerleri; tabletten değiştirilebilir.
export const KEY_DEFS = {
  forward: ['İleri / gaz artır', 'KeyW'], back: ['Geri / gaz azalt', 'KeyS'], left: ['Sol', 'KeyA'], right: ['Sağ', 'KeyD'],
  jump: ['Zıpla / yüksel', 'Space'], sprint: ['Koş / art yakıcı', 'ShiftLeft'], crouch: ['Çömel / alçal', 'ControlLeft'],
  rollLeft: ['Sola yat', 'KeyQ'], rollRight: ['Sağa yat', 'KeyE'], use: ['Araca bin / in', 'KeyF'], reload: ['Şarjör değiştir', 'KeyR'],
  flare: ['Flare at', 'KeyX'], gear: ['İniş takımı', 'KeyG'], lock: ['Hedef değiştir', 'KeyT'], view: ['Kamera değiştir (yaya: birinci şahıs)', 'KeyV'], mark: ['Baktığın yeri işaretle', 'KeyN'], freeLook: ['Serbest bakış', 'AltLeft'],
  tablet: ['Tablet', 'Tab'], map: ['Harita', 'KeyM'], build: ['İnşaat', 'KeyB'], chat: ['Sohbet', 'Enter'], brake: ['Fren', 'KeyZ'],
};

export function createSettings() {
  let saved = {}; try { saved = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { /* bozuk kayıt: varsayılana dön */ }
  const v = {}; for (const g of SCHEMA) for (const i of g.items) v[i.id] = i.id in saved ? saved[i.id] : i.def;
  const keys = {}; for (const k in KEY_DEFS) keys[k] = saved.keys?.[k] || KEY_DEFS[k][1];
  const subs = new Set(); let auto = saved.auto || null; const store = () => localStorage.setItem(KEY, JSON.stringify({ ...v, keys, auto }));
  return {
    v, keys, /** kalite hiç seçilmemiş mi: ilk açılış */ fresh: !('quality' in saved),
    /** Algılanan düzey: ilk açılışta ve sıfırlamada kullanılır */
    setAuto(tier) { auto = tier; v.quality = tier; Object.assign(v, PRESETS[tier]); store(); },
    set(id, val) { v[id] = val; if (id === 'quality') Object.assign(v, PRESETS[val]); store(); for (const f of subs) f(id, val); },
    setKey(action, code) { for (const k in keys) if (keys[k] === code && k !== action) keys[k] = keys[action]; keys[action] = code; store(); for (const f of subs) f('keys', keys); },
    reset() { for (const g of SCHEMA) for (const i of g.items) v[i.id] = i.def; if (auto) { v.quality = auto; Object.assign(v, PRESETS[auto]); } for (const k in KEY_DEFS) keys[k] = KEY_DEFS[k][1]; store(); for (const f of subs) f('*'); },
    onChange(f) { subs.add(f); return () => subs.delete(f); },
  };
}
