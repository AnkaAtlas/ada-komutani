// Yardım: güncel tuşlarla kontroller ve kısa oyun rehberi.
import { h, keyName } from '../dom.js';
const S = [
  ['Yürürken', [['forward left back right', 'Yürü'], ['sprint', 'Koş'], ['jump', 'Zıpla'], ['crouch', 'Çömel, isabet artar'], ['=Sol tık', 'Ateş et'], ['=Sağ tık', 'Nişan al'], ['reload', 'Şarjör değiştir'], ['=1 2 3 4', 'Silah seç'], ['view', 'Birinci şahıs görüşe geç'], ['use', 'Yakındaki araca bin']]],
  ['Karada ve denizde', [['forward back', 'Gaz ve geri'], ['left right', 'Dön'], ['brake', 'Fren'], ['=Fare', 'Tareti çevir'], ['=1 2 3', 'Silah seç'], ['lock', 'Hedef değiştir'], ['use', 'Araçtan in']]],
  ['Uçakta', [['forward back', 'Gazı artır, azalt'], ['=Fare', 'Burnu yönlendir'], ['rollLeft rollRight', 'Yana yat'], ['left right', 'Dümen'], ['sprint', 'Art yakıcı'], ['gear', 'İniş takımı'], ['flare', 'Flare: ısı güdümlü füzeyi şaşırtır'], ['lock', 'Hedef değiştir'], ['freeLook', 'Serbest bakış'], ['use', 'Atla']]],
  ['Helikopterde', [['jump', 'Yüksel'], ['crouch', 'Alçal'], ['forward back', 'Öne, arkaya yat'], ['left right', 'Yana kay'], ['=Fare', 'Yön ve nişan']]],
  ['Ekranlar', [['mark', 'Baktığın yeri işaretle, işaretliyse kaldır'], ['tablet', 'Tablet'], ['map', 'Harita'], ['build', 'İnşaat'], ['chat', 'Sohbet'], ['=Esc', 'Fareyi bırak, kapat']]],
];
const G = [
  ['Para', 'Cephe Adası\'nda düşman vur, gelir tesisi kur, hisse ve tahvil al. Gelir her saniye işler.'],
  ['Ek kazanç', 'Görevler ekranında üç görev döner; bitince ödülü kendiliğinden yatar. Aynı yerden barışta olduğun devletlere ticaret gemisi yolla.'],
  ['Gelir binaları', 'Çarşı ve balıkçı iskelesi ucuz başlangıçtır. Karargâh yükseldikçe tatil köyü, altın madeni ve banka açılır. Pahalı binalar enerji ister: nükleer santral çok üretir ama yıkılırsa patlar, kalabalıktan uzağa kur.'],
  ['Arazi', 'Tabletten Denizi doldur\'a bas, kıyıya bitişik kareleri seç. Her yeni kare biraz daha pahalıdır.'],
  ['Savaş', 'Düşman ilan ettiğinle birlikleriniz çatışır. Binalar ancak savaş ilanından 30 sn sonra vurulabilir.'],
  ['Piyade', 'Ordu > Cephe bölümünden piyade yolla: vurdukları her askerin ödülünün yarısı senindir. Baskınlarını ve cephedeki birliğini İzle düğmesiyle uzaktan seyredebilirsin.'],
  ['Müttefik', 'Diplomasi ya da haritadan müttefikini seç, Üssüne git\'e bas. Adasındayken onun düşmanlarıyla savaşır, fabrikasından kendi aracını çıkarırsın. Asker gönder dersen birliklerin onun ordusuna katılır.'],
  ['Asker gönderme', 'Ordu > Asker gönder bölümünden istediğin adayı seç, stoğundaki kadar birlik yolla. Kendi adana yerleşip onu savunurlar, başka devletin ordusuna katılırlar ya da ona saldırırlar.'],
  ['Filo', 'Baskına savaş gemisi ve uçak da ekleyebilirsin. Filo yoldayken Gemiye bin dersen askerlerinle karaya çıkarsın. Çıkarma gemin varsa haritadan ada seçip Gemiyle git.'],
  ['Fetih', 'Savaştığın devletin karargâhını yık: adası binalarıyla senin olur, geliri sana akar. Üs ve İnşaat ekranından hangi adanı yöneteceğini seç.'],
  ['Yöneticiler', 'Aldığın adaya Yöneticiler ekranından yönetici ata. Kasasına para gönder ya da dakikalık ödeme bağla; önce hangi binaları kuracağını sırayla seç.'],
  ['İşaretler', 'Baktığın yeri tuşla ya da haritada sağ tıkla işaretle. İşaret mini haritada, pusulada ve sahada görünür; müttefiklerin de iki dakika görür.'],
  ['İtibar', 'Müttefike savaş açmak itibarı 30 puan düşürür. İtibarı düşük devlete kimse kolay güvenmez.'],
  ['Koruma', 'Yeni oyuncuya 15 dakika, yenilene 10 dakika kalkan verilir. Çevrimdışıyken üssün vurulamaz. Savaş açarsan kalkanın kalkar.'],
  ['Kalkış', 'Tam gaz ver, 250 km/sa üstünde burnu yavaşça kaldır, takımı topla. Hız düşerse kanat taşımaz: burnu indir.'],
];
export default {
  id: 'help', name: 'Yardım', keys: [],
  mount(el, ctx) {
    const keys = h('div', { class: 'helpkeys' }), sec = h('div', { class: 'scroll' }, h('div', { class: 'guide' }, G.map(([a, b]) => h('div', null, h('h3', null, a), h('p', null, b)))), keys, h('p', { class: 'note' }, 'Tablette yön tuşlarıyla düğmeler arasında gezinebilirsin; Tab tableti kapatır. Tuşları Ayarlar > Tuşlar bölümünden değiştir.')); el.append(sec);
    return { refresh() { const K = ctx.settings.keys; keys.replaceChildren(...S.map(([t, L]) => h('div', null, h('h3', null, t), h('dl', null, L.map(([k, d]) => [h('dt', null, (k[0] === '=' ? [k.slice(1)] : k.split(' ').map((x) => keyName(K[x]))).map((x) => h('kbd', null, x))), h('dd', null, d)]))))); } };
  },
};
