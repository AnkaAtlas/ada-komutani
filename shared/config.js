// Oyunun tek veri kataloğu. Sunucu ve istemci aynı dosyayı kullanır.
// Birimler: metre, saniye, derece değil radyan. Para: $ ; gelir: $/dakika.

export const CELL = 20; // bir ada karesinin kenarı (m)
export const GRID = 32; // ada ızgarası GRID x GRID
export const ISLAND_SPAN = CELL * GRID; // 640 m
export const SLOT_SPACING = 1500; // komşu devlet adaları arası mesafe
export const LAND_Y = 2.2; // düz kara yüksekliği
export const SEABED_Y = -14;
export const FRONT_RADIUS = 330; // Cephe Adası yarıçapı (merkez 0,0)
export const FRONT_ZONE = 520; // bu yarıçap içinde müttefik olmayan herkes düşman
export const TERRITORY_RADIUS = 620; // bir devletin karasuyu yarıçapı

export const TICK_RATE = 20;
export const SNAP_RATE = 15;
export const AI_PER_PLAYER = 5;
export const DAY_LENGTH = 1200; // sn, bir oyun günü

export const START_MONEY = 750;
export const NEWBIE_SHIELD = 15 * 60;
export const DEFEAT_SHIELD = 10 * 60;
export const WAR_PREP = 30; // savaş ilanı ile çarpışma arası sn
export const RESPAWN_DELAY = 5;
export const PLAYER_HP = 100;

// Kum doldurma
export const FILL_TIME = 6; // kare başına sn
/** landCount: o anki kara + sıradaki kare sayısı */
export const fillCost = (landCount) => Math.round((90 * (1 + Math.max(0, landCount - 37) / 70)) / 5) * 5;

export const BRANCHES = { land: 'Kara', sea: 'Deniz', air: 'Hava' };

// w,d: kare cinsinden taban (rot 0/2 iken x,z ; rot 1/3 iken yer değiştirir). h: metre, çarpışma kutusu.
// hq: önerilen karargâh seviyesi (sınır kilidi yok). income: $/dk. power: + üretir, - tüketir. max: adet sınırı.
export const MAX_SAFE_AMOUNT = 1e15;
export const BUILDINGS = {
  hq:         { name: 'Karargâh',         desc: 'Devletin kalbi. Yükselttikçe can, gelir ve enerji artar; yıkılırsa savaş kaybedilir.', w: 2, d: 2, h: 14, hp: 3000, cost: 0, hq: 0, income: 60, power: 12, max: 1, time: 0, cat: 'core' },
  oil:        { name: 'Petrol Kuyusu',    desc: 'Düzenli gelir sağlar.', w: 1, d: 1, h: 12, hp: 500, cost: 600, hq: 1, income: 60, power: -1, max: 12, time: 8, cat: 'economy' },
  power:      { name: 'Enerji Santrali',  desc: 'Binalara enerji verir. Enerji yetmezse gelir ve savunma düşer.', w: 1, d: 1, h: 11, hp: 600, cost: 700, hq: 1, income: 0, power: 14, max: 10, time: 8, cat: 'economy' },
  barracks:   { name: 'Kışla',            desc: 'Piyade eğitir; üssü koruyan garnizon barındırır.', w: 2, d: 1, h: 7, hp: 900, cost: 800, hq: 1, income: 0, power: -1, max: 3, time: 10, cat: 'land' },
  bunker:     { name: 'Korugan',          desc: 'Yaklaşan düşman piyade, kara aracı ve botlara ateş eder.', w: 1, d: 1, h: 4, hp: 1500, cost: 1500, hq: 1, income: 0, power: 0, max: 8, time: 10, cat: 'defense' },
  warfactory: { name: 'Tank Fabrikası',   desc: 'Kara araçları üretir.', w: 2, d: 2, h: 10, hp: 1500, cost: 2500, hq: 1, income: 0, power: -3, max: 2, time: 15, cat: 'land' },
  industry:   { name: 'Sanayi Tesisi',    desc: 'Yüksek gelir, yüksek enerji tüketimi.', w: 2, d: 2, h: 13, hp: 1200, cost: 3200, hq: 2, income: 260, power: -5, max: 6, time: 18, cat: 'economy' },
  port:       { name: 'Liman',            desc: 'Deniz araçları üretir. Kıyıya kurulmalıdır.', w: 2, d: 2, h: 10, hp: 1600, cost: 4000, hq: 2, income: 40, power: -3, max: 2, time: 18, cat: 'sea', coastal: true },
  radar:      { name: 'Radar',            desc: 'Düşman hava ve deniz araçlarını uzaktan görür, füze menzilini artırır.', w: 1, d: 1, h: 13, hp: 600, cost: 3000, hq: 2, income: 0, power: -4, max: 2, time: 12, cat: 'defense' },
  flak:       { name: 'Uçaksavar Topu',   desc: 'Alçak uçuşlara karşı hızlı ateş eder.', w: 1, d: 1, h: 5, hp: 900, cost: 2600, hq: 2, income: 0, power: -2, max: 8, time: 12, cat: 'defense' },
  coastgun:   { name: 'Sahil Topu',       desc: 'Gemilere karşı ağır top.', w: 1, d: 1, h: 6, hp: 1600, cost: 4200, hq: 2, income: 0, power: -2, max: 6, time: 14, cat: 'defense' },
  helipad:    { name: 'Helikopter Pisti', desc: 'Helikopter üretir ve ikmal eder.', w: 2, d: 2, h: 1, hp: 800, cost: 6000, hq: 3, income: 0, power: -2, max: 2, time: 16, cat: 'air' },
  airbase:    { name: 'Hava Üssü',        desc: 'Pist, hangar ve kule. Uçakları üretir. Uzun bir düzlük ister.', w: 3, d: 12, h: 10, hp: 2600, cost: 12000, hq: 3, income: 0, power: -5, max: 1, time: 30, cat: 'air' },
  sam:        { name: 'SAM Bataryası',    desc: 'Güdümlü füzeyle uzak hava hedeflerini vurur.', w: 1, d: 1, h: 5, hp: 800, cost: 7500, hq: 3, income: 0, power: -4, max: 6, time: 18, cat: 'defense' },
  market:     { name: 'Çarşı',            desc: 'Dükkânlar ve pazar. Ucuzdur, petrolden çok kazandırır.', w: 1, d: 1, h: 8, hp: 500, cost: 1100, hq: 1, income: 100, power: -1, max: 6, time: 10, cat: 'economy' },
  fishery:    { name: 'Balıkçı İskelesi', desc: 'Enerji harcamadan gelir sağlar. Kıyıya kurulmalıdır.', w: 1, d: 1, h: 8, hp: 450, cost: 950, hq: 1, income: 85, power: 0, max: 6, time: 10, cat: 'economy', coastal: true },
  hotel:      { name: 'Tatil Köyü',       desc: 'Turistler iyi para bırakır. Çok yer ister.', w: 2, d: 2, h: 16, hp: 1100, cost: 5200, hq: 2, income: 420, power: -4, max: 4, time: 20, cat: 'economy' },
  mine:       { name: 'Altın Madeni',     desc: 'Pahalıdır ama en yüksek geliri verir.', w: 2, d: 2, h: 14, hp: 1400, cost: 12500, hq: 3, income: 950, power: -7, max: 3, time: 28, cat: 'economy' },
  bank:       { name: 'Banka',            desc: 'Tek karede yüksek gelir: dar adalar için.', w: 1, d: 1, h: 10, hp: 900, cost: 8500, hq: 4, income: 600, power: -3, max: 3, time: 24, cat: 'economy' },
  nuclear:    { name: 'Nükleer Santral',  desc: 'Yedi enerji santraline bedel güç üretir. Yıkılırsa patlar, çevresindeki her şeye ağır hasar verir.', w: 2, d: 2, h: 21, hp: 2600, cost: 7500, hq: 3, income: 0, power: 100, max: 2, time: 40, cat: 'economy' },
  satellite:  { name: 'Uydu Merkezi',     desc: 'Casus uydu geçişi yaptırır: hedef devletin bilgilerini açar.', w: 2, d: 2, h: 14, hp: 900, cost: 18000, hq: 4, income: 0, power: -6, max: 1, time: 30, cat: 'core' },
};
/** Nükleer santral yıkılınca: yarıçap (m), merkezde binaya ve birliğe hasar */
export const MELTDOWN = { r: 75, building: 1100, unit: 260 };
export const BUILDING_TYPES = Object.keys(BUILDINGS);
export const MAX_BUILDING_LEVEL = null;
export const buildingLevelMul = (level) => 1 + 0.6 * (level - 1); // gelir, enerji üretimi, hp, savunma hasarı
export const buildingUpgradeCost = (type, level) => Math.min(MAX_SAFE_AMOUNT, Math.round(BUILDINGS[type].cost * 0.9 * Math.max(1, level)));
export const HQ_UPGRADE = { 2: 3000, 3: 10000, 4: 28000, 5: 70000 }; // hedef seviye -> maliyet
export const hqUpgradeCost = (targetLevel) => {
  if (HQ_UPGRADE[targetLevel] != null) return HQ_UPGRADE[targetLevel];
  const exp = Math.max(0, (targetLevel || 2) - 5);
  const raw = exp > 40 ? MAX_SAFE_AMOUNT : Math.round((70000 * Math.pow(2.2, exp)) / 1000) * 1000;
  return Math.min(MAX_SAFE_AMOUNT, Math.max(3000, raw));
};
export const MAX_HQ = null;
export const SELL_RATIO = 0.5;
// Ticaret seferi: sınır yok (perLevel/max = null), uzaklıkla artan kâr, küçük korsan riski
export const TRADE = { min: 1, perLevel: null, max: null, risk: 0.04, loss: 0.3 };
export const tradeRate = (d, ally) => Math.round((0.08 + Math.min(0.1, d / 50000) + (ally ? 0.04 : 0)) * 1000) / 1000, tradeTime = (d) => Math.round(60 + Math.min(120, d / 50));
// Fetih: karargâhı bir oyuncu yıkarsa ada onun olur. COLONY_MAX: null = sınırsız ada.
// CONQUER_PLAYERS false ise oyuncuların adası alınamaz, yalnız ganimet verilir (yapay zekâ adaları yine alınır).
export const COLONY_MAX = null, CONQUER_PLAYERS = true;
// Cepheye yollanan piyade: sınır yok (null = sınırsız); tecrübeli birlik daha dayanıklı ve isabetlidir (ARMY_AIM: sapma çarpanı)
export const ARMY_MAX = null, ARMY_TOTAL = null, ARMY_HP = 2.8, ARMY_AIM = 0.7;
export const INFANTRY_SHARE = 0.5; // yapay zekâ piyadenin vurduğu askerden devletine kalan ödül payı
/** Binaya bugüne dek yatırılan para */
export const invested = (b) => { let c = b.type === 'hq' ? 2000 : BUILDINGS[b.type].cost; for (let l = 1; l < b.level; l++) c += b.type === 'hq' ? hqUpgradeCost(l + 1) : buildingUpgradeCost(b.type, l); return c; };

// Savunma binalarının silahı
export const DEFENSE = {
  bunker:   { weapon: 'bunker_mg', range: 170, muzzleY: 2.6, targets: ['flesh', 'light', 'heavy', 'ship'] },
  flak:     { weapon: 'flak_gun',  range: 650, muzzleY: 3.2, targets: ['air'] },
  coastgun: { weapon: 'coast_gun', range: 750, muzzleY: 3.5, targets: ['ship', 'heavy', 'light'] },
  sam:      { weapon: 'sam_missile', range: 1300, muzzleY: 3.5, targets: ['air'] },
};
export const RADAR_RANGE = 2200;
export const RADAR_SAM_BONUS = 1.5; // çalışan radar varsa SAM/flak menzil çarpanı

// Zırh sınıfı: flesh, light, heavy, ship, air, building
// size: [genişlik x, yükseklik y, uzunluk z] metre; model ve isabet kutusu buna uyar. Ön yön -Z.
// cls: soldier | land | sea | plane | heli
export const UNITS = {
  rifleman:  { name: 'Piyade',          branch: 'land', cls: 'soldier', armor: 'flesh', hp: 100,  size: [0.7, 1.8, 0.7],  cost: 120,   from: 'barracks',   hq: 1, weapons: ['rifle'], speed: 5.5, reward: 60 },
  jeep:      { name: 'Zırhlı Cip',      branch: 'land', cls: 'land',    armor: 'light', hp: 350,  size: [2.2, 2.2, 4.6],  cost: 700,   from: 'warfactory', hq: 1, weapons: ['jeep_mg'], speed: 26, reward: 180 },
  apc:       { name: 'Zırhlı Taşıyıcı', branch: 'land', cls: 'land',    armor: 'light', hp: 800,  size: [2.9, 2.7, 7.0],  cost: 1500,  from: 'warfactory', hq: 1, weapons: ['apc_cannon'], speed: 20, reward: 350 },
  tank:      { name: 'Ana Muharebe Tankı', branch: 'land', cls: 'land', armor: 'heavy', hp: 1800, size: [3.7, 2.6, 7.8],  cost: 3500,  from: 'warfactory', hq: 2, weapons: ['tank_cannon', 'tank_mg'], speed: 17, reward: 800 },
  patrol:    { name: 'Hücumbot',        branch: 'sea',  cls: 'sea',     armor: 'light', hp: 900,  size: [5.4, 7.0, 19],   cost: 2200,  from: 'port',       hq: 2, weapons: ['patrol_gun', 'torpedo'], speed: 24, reward: 500 },
  landing:   { name: 'Çıkarma Gemisi',  branch: 'sea',  cls: 'sea',     armor: 'light', hp: 1500, size: [7.6, 7.0, 25],   cost: 2800,  from: 'port',       hq: 2, weapons: ['landing_mg'], speed: 15, reward: 600 },
  destroyer: { name: 'Muhrip',          branch: 'sea',  cls: 'sea',     armor: 'ship',  hp: 6000, size: [13, 26, 98],     cost: 14000, from: 'port',       hq: 3, weapons: ['destroyer_gun', 'destroyer_sam', 'torpedo'], speed: 17, reward: 3000 },
  heli:      { name: 'Taarruz Helikopteri', branch: 'air', cls: 'heli', armor: 'air',   hp: 650,  size: [4.5, 4.4, 14.5], cost: 7000,  from: 'helipad',    hq: 3, weapons: ['heli_gun', 'heli_rocket'], speed: 75, reward: 1600 },
  fighter:   { name: 'Savaş Uçağı',     branch: 'air',  cls: 'plane',   armor: 'air',   hp: 550,  size: [10.0, 4.8, 15.2], cost: 11000, from: 'airbase',   hq: 3, weapons: ['jet_cannon', 'aam'], speed: 420, reward: 2500 },
  bomber:    { name: 'Taarruz Uçağı',   branch: 'air',  cls: 'plane',   armor: 'air',   hp: 950,  size: [16.5, 4.6, 16.0], cost: 13000, from: 'airbase',   hq: 4, weapons: ['jet_cannon', 'bomb', 'agm'], speed: 240, reward: 2800 },
  cargo:     { name: 'İkmal Uçağı',     branch: 'air',  cls: 'plane',   armor: 'air',   hp: 4000, size: [36, 10.5, 30],   cost: 0,     from: null,         hq: 99, weapons: [], speed: 130, reward: 0 },
};
export const UNIT_TYPES = Object.keys(UNITS);
export const VEHICLE_TYPES = UNIT_TYPES.filter((t) => t !== 'rifleman' && t !== 'cargo');

// kind: bullet (düz+yerçekimi) | shell (patlar) | rocket (güdümsüz, patlar) | missile (güdümlü varlık) | bomb | torpedo
// rpm: atış/dk ; mag: şarjör ; reserve: yedek mermi (-1 sınırsız) ; reload: sn ; gravity: m/s² çarpanı (1 = 9.81)
// ammo: araç silahında toplam cephane (üste ikmal edilir)
export const WEAPONS = {
  // piyade
  rifle:   { name: 'Piyade Tüfeği', kind: 'bullet', dmg: 24, rpm: 600, speed: 700, gravity: 1, spread: 0.008, range: 500, mag: 30, reserve: -1, reload: 2.1, cost: 0, hq: 1, auto: true, zoom: 1.6 },
  sniper:  { name: 'Keskin Nişancı', kind: 'bullet', dmg: 90, rpm: 45, speed: 900, gravity: 1, spread: 0.0008, range: 1000, mag: 5, reserve: -1, reload: 3, cost: 1800, hq: 1, auto: false, zoom: 6 },
  rpg:     { name: 'Roketatar', kind: 'rocket', dmg: 420, rpm: 20, speed: 130, gravity: 0.35, spread: 0.004, range: 500, splash: 6, mag: 1, reserve: 6, reload: 3.4, cost: 2500, hq: 1, auto: false, zoom: 2 },
  manpads: { name: 'Omuz Füzesi', kind: 'missile', dmg: 420, rpm: 10, speed: 480, turn: 1.5, life: 8, splash: 9, range: 1400, seeker: 'ir', lock: 1.4, targets: ['air'], mag: 1, reserve: 4, reload: 5, cost: 5000, hq: 2, auto: false, zoom: 2 },
  // kara
  jeep_mg:     { name: '12.7 mm Makineli', kind: 'bullet', dmg: 32, rpm: 520, speed: 850, gravity: 1, spread: 0.006, range: 800, ammo: 600, auto: true },
  apc_cannon:  { name: '30 mm Top', kind: 'shell', dmg: 70, rpm: 200, speed: 900, gravity: 1, spread: 0.004, range: 1000, splash: 1.8, ammo: 300, auto: true },
  tank_cannon: { name: '120 mm Top', kind: 'shell', dmg: 620, rpm: 12, speed: 1100, gravity: 1, spread: 0.001, range: 1800, splash: 6, ammo: 40, auto: false },
  tank_mg:     { name: 'Eşeksenli Makineli', kind: 'bullet', dmg: 26, rpm: 650, speed: 850, gravity: 1, spread: 0.006, range: 700, ammo: 1200, auto: true },
  // deniz
  patrol_gun:    { name: '25 mm Top', kind: 'shell', dmg: 55, rpm: 260, speed: 900, gravity: 1, spread: 0.005, range: 1100, splash: 1.5, ammo: 500, auto: true },
  landing_mg:    { name: '12.7 mm Makineli', kind: 'bullet', dmg: 32, rpm: 520, speed: 850, gravity: 1, spread: 0.007, range: 800, ammo: 1000, auto: true },
  torpedo:       { name: 'Torpido', kind: 'torpedo', dmg: 2200, rpm: 6, speed: 32, gravity: 0, spread: 0, range: 1500, splash: 10, ammo: 4, auto: false },
  destroyer_gun: { name: '127 mm Top', kind: 'shell', dmg: 480, rpm: 26, speed: 800, gravity: 1, spread: 0.003, range: 3000, splash: 11, ammo: 200, auto: true },
  destroyer_sam: { name: 'Gemi SAM', kind: 'missile', dmg: 520, rpm: 15, speed: 760, turn: 1.3, life: 9, splash: 13, range: 2600, seeker: 'radar', lock: 1.5, targets: ['air'], ammo: 16, auto: false },
  // hava
  heli_gun:    { name: '30 mm Zincir Top', kind: 'shell', dmg: 48, rpm: 500, speed: 805, gravity: 1, spread: 0.006, range: 1200, splash: 1.8, ammo: 500, auto: true },
  heli_rocket: { name: '70 mm Roket', kind: 'rocket', dmg: 260, rpm: 200, speed: 420, gravity: 0.25, spread: 0.009, range: 1800, splash: 8, ammo: 38, auto: true },
  jet_cannon:  { name: '20 mm Gatling', kind: 'bullet', dmg: 38, rpm: 2400, speed: 1050, gravity: 1, spread: 0.004, range: 1300, ammo: 700, auto: true },
  aam:         { name: 'Havadan Havaya Füze', kind: 'missile', dmg: 480, rpm: 40, speed: 900, turn: 1.9, life: 8, splash: 11, range: 3000, seeker: 'ir', lock: 1.1, targets: ['air'], ammo: 6, auto: false },
  agm:         { name: 'Havadan Yere Füze', kind: 'missile', dmg: 1100, rpm: 30, speed: 420, turn: 1.0, life: 14, splash: 11, range: 2800, seeker: 'laser', lock: 1.2, targets: ['light', 'heavy', 'ship', 'building'], ammo: 4, auto: false },
  bomb:        { name: '250 kg Bomba', kind: 'bomb', dmg: 1800, rpm: 120, speed: 0, gravity: 1, spread: 0, range: 5000, splash: 26, ammo: 10, auto: false },
  // savunma binaları
  bunker_mg:   { name: 'Korugan Makinelisi', kind: 'bullet', dmg: 26, rpm: 400, speed: 850, gravity: 1, spread: 0.014, range: 300, auto: true },
  flak_gun:    { name: '35 mm Uçaksavar', kind: 'shell', dmg: 42, rpm: 300, speed: 1100, gravity: 0.6, spread: 0.012, range: 1100, splash: 9, proximity: 9, auto: true },
  coast_gun:   { name: '130 mm Sahil Topu', kind: 'shell', dmg: 420, rpm: 14, speed: 850, gravity: 1, spread: 0.004, range: 1500, splash: 9, auto: false },
  sam_missile: { name: 'SAM', kind: 'missile', dmg: 520, rpm: 8, speed: 850, turn: 1.4, life: 9, splash: 13, range: 2200, seeker: 'radar', lock: 2.2, targets: ['air'], auto: false },
};
export const INFANTRY_WEAPONS = ['rifle', 'sniper', 'rpg', 'manpads'];

// Hasar çarpanı: [silah türü][zırh]
export const DAMAGE_MUL = {
  bullet:  { flesh: 1, light: 0.35, heavy: 0.03, ship: 0.04, air: 0.8, building: 0.08 },
  shell:   { flesh: 1, light: 1, heavy: 0.8, ship: 0.7, air: 1, building: 0.7 },
  rocket:  { flesh: 1, light: 1.1, heavy: 1, ship: 0.7, air: 1, building: 0.9 },
  missile: { flesh: 0.6, light: 1.2, heavy: 1.1, ship: 1, air: 1, building: 1 },
  bomb:    { flesh: 1, light: 1, heavy: 1, ship: 1, air: 0.5, building: 1.2 },
  torpedo: { flesh: 0.5, light: 1, heavy: 0.5, ship: 1, air: 0, building: 0.5 },
};
export const HEADSHOT_MUL = 2.2; // bullet, ayaktan 1.5 m üstü
export const FLARES = { count: 24, perUse: 3, cooldown: 1.2, life: 4, fool: 0.6 };

// Araştırma: sınırsız seviye (null = sınır yok); seviye başına +%10 hasar ve hp
const RESEARCH_COSTS = [2000, 6000, 14000, 30000, 60000];
export const MAX_RESEARCH = null;
export const researchCost = (level) => {
  const l = Math.max(0, Math.floor(level || 0));
  if (l < RESEARCH_COSTS.length) return RESEARCH_COSTS[l];
  const exp = l - 4;
  const raw = exp > 40 ? MAX_SAFE_AMOUNT : Math.round((60000 * Math.pow(2, exp)) / 1000) * 1000;
  return Math.min(MAX_SAFE_AMOUNT, raw);
};
export const researchMul = (level) => 1 + 0.1 * (level || 0);

// Yatırım
export const STOCKS = {
  KUM: { name: 'Mavi Kum İnşaat', price: 40, vol: 0.010, drift: 0.0004 },
  PTR: { name: 'Ege Petrol', price: 85, vol: 0.013, drift: 0.0003 },
  SVN: { name: 'Bozkurt Savunma', price: 120, vol: 0.018, drift: 0.0005, war: 1 },
  DNZ: { name: 'Poyraz Denizcilik', price: 60, vol: 0.012, drift: 0.0004, war: -0.6 },
  UZY: { name: 'Göktürk Uzay', price: 210, vol: 0.026, drift: 0.0007 },
  GDA: { name: 'Bereket Gıda', price: 25, vol: 0.006, drift: 0.0002, war: -0.3 },
};
export const MARKET_TICK = 5; // sn
export const MARKET_FEE = 0.005;
export const BONDS = {
  short: { name: 'Kısa Vadeli Tahvil', time: 5 * 60, rate: 0.06, min: 1, max: null },
  mid:   { name: 'Orta Vadeli Tahvil', time: 20 * 60, rate: 0.28, min: 1, max: null },
  long:  { name: 'Uzun Vadeli Tahvil', time: 60 * 60, rate: 0.95, min: 1, max: null },
};
export const MAX_BONDS = null;

export const SPY_COST = 2500;
export const SPY_DURATION = 180;

// Ödüller
export const CRATE_REWARD = [250, 900];
export const LOOT_RATIO = 0.25; // yıkılan karargâhın hazinesinden alınan pay
export const DEATH_LOSS = 0; // ölümde para kaybı yok

export const RANKS = [
  { score: 0, name: 'Er' }, { score: 300, name: 'Onbaşı' }, { score: 900, name: 'Çavuş' },
  { score: 2200, name: 'Teğmen' }, { score: 5000, name: 'Yüzbaşı' }, { score: 11000, name: 'Binbaşı' },
  { score: 24000, name: 'Albay' }, { score: 50000, name: 'Tuğgeneral' }, { score: 100000, name: 'Orgeneral' },
  { score: 200000, name: 'Mareşal' },
];
export const rankOf = (score) => { let r = 0; for (let i = 0; i < RANKS.length; i++) if (score >= RANKS[i].score) r = i; return r; };

export const NATION_COLORS = ['#2f6fde', '#d8443c', '#2fa35a', '#e0a020', '#8a4fd0', '#1fa7a7', '#e06a2b', '#c23f86', '#6b8e23', '#4a5bd4', '#b8860b', '#5f7a8c'];

// AI kişilikleri: 0..1 ağırlıklar
export const AI_PERSONALITIES = {
  savasci:   { name: 'Savaşçı',   aggression: 0.9, economy: 0.4, loyalty: 0.4, defense: 0.4 },
  tuccar:    { name: 'Tüccar',    aggression: 0.15, economy: 0.95, loyalty: 0.7, defense: 0.5 },
  savunmaci: { name: 'Savunmacı', aggression: 0.2, economy: 0.6, loyalty: 0.8, defense: 0.95 },
  firsatci:  { name: 'Fırsatçı',  aggression: 0.6, economy: 0.6, loyalty: 0.1, defense: 0.4 },
  diplomat:  { name: 'Diplomat',  aggression: 0.1, economy: 0.7, loyalty: 0.95, defense: 0.6 },
};

/** Ada yöneticileri: step karar aralığı (sn), autoMax/prioMax null = sınırsız, fillTries aynı bina için arka arkaya doldurma koruması */
export const GOV = { step: 6, autoMax: null, prioMax: null, fillTries: 14 };
