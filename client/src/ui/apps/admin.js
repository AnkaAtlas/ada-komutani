// Yönetim: şifreyle açılan sunucu paneli. Oyuncular, para, duyuru, hava, yedek ve oyunu sıfırlama.
import { h, button, stepper, segmented, sync, setText, setOff, show, money, num, dur } from '../dom.js';

const SKY = { clear: 'Açık', cloudy: 'Bulutlu', rain: 'Yağmur', storm: 'Fırtına' };
export default {
  id: 'admin', name: 'Yönetim', keys: ['hello', 'players'],
  mount(el, ctx) {
    const { store, act } = ctx; let S = null, sel = 0, seen = 0; const op = async (b, o, msg, kind = 'info') => { const r = await act(b, 'admin', o, msg, kind); if (r.ok && r.data?.players) S = r.data; else if (/Önce yönetim/.test(r.err || '')) S = null; refresh(); return r; };
    // kilit
    const pass = h('input', { type: 'password', id: 'adm-pass', autocomplete: 'off', maxlength: 100, onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); enter.click(); } } }), enter = button('Paneli aç', async (b) => { if (!pass.value) return pass.focus(); const r = await op(b, { op: 'login', pass: pass.value }); pass.value = ''; if (!r.ok) pass.focus(); }, { cls: 'go' });
    const lock = h('div', { class: 'admlock' }, h('h3', null, 'Bu bölüm kilitli'), h('p', null, 'Oyunun yöneticisiysen şifreni gir. Bağlantın koparsa yeniden sorulur.'), h('label', { class: 'fl', for: 'adm-pass' }, 'Yönetim şifresi', pass), enter);
    // oyuncular
    const list = h('div', { class: 'rows' }), amt = stepper({ min: 100, max: 1e9, value: 5000, step: 1000, wide: true, label: 'Tutar', onchange: () => refresh() }), who = h('h3'), giveB = button('Para ver', (b) => op(b, { op: 'money', nation: cur()?.nation, amount: amt.get() }, `${money(amt.get())} verildi`, 'money'), { cls: 'go' }), takeB = button('Para al', (b) => op(b, { op: 'money', nation: cur()?.nation, amount: -amt.get() }, `${money(amt.get())} alındı`, 'money'), { cls: 'light' });
    const kickB = button('Oyundan çıkar', async (b) => { const p = cur(); if (p && await ctx.confirm({ title: `${p.name} oyundan çıkarılsın mı?`, lines: ['Hesabı ve adası durur; yeniden girebilir.'], ok: 'Çıkar', kind: 'warn' })) op(b, { op: 'kick', account: p.id }, `${p.name} çıkarıldı`); }, { cls: 'light' }), cur = () => S?.players.find((p) => p.id === sel);
    // dünya
    const info = h('p', { class: 'note' }), text = h('input', { type: 'text', maxlength: 160, id: 'adm-say' }), sayB = button('Duyur', async (b) => { if (!text.value.trim()) return text.focus(); const r = await op(b, { op: 'say', text: text.value }, 'Duyuru herkese gitti'); if (r.ok) text.value = ''; }), sky = segmented(SKY, 'clear', (k) => op(null, { op: 'weather', type: k }, `Hava: ${SKY[k]}`), 'Hava');
    const peaceB = button('Bütün savaşları bitir', async (b) => { if (await ctx.confirm({ title: 'Bütün savaşlar bitsin mi?', lines: ['Süren baskınlar geri döner, devletler ateşkes yapar.'], ok: 'Bitir', kind: 'warn' })) op(b, { op: 'peace' }, (d) => `${d.ended} savaş bitti`); }, { cls: 'light', ic: 'peace' }), backB = button('Şimdi yedek al', (b) => op(b, { op: 'backup' }, (d) => `Yedek alındı: ${d.file}`), { cls: 'light' });
    const resetB = button('Bütün oyunu sıfırla', async (b) => {
      const word = h('input', { type: 'text', id: 'adm-word', autocomplete: 'off', maxlength: 10 }), acc = h('input', { type: 'checkbox', id: 'adm-acc' });
      const yes = await ctx.confirm({ title: 'Bütün oyun sıfırlansın mı?', lines: ['Bütün adalar, binalar, paralar, birlikler, savaşlar ve ittifaklar silinir. Herkes yeni bir küçük adada baştan başlar.', 'Önce data/yedek klasörüne yedek alınır.'], extra: h('div', { class: 'admconf' }, h('label', { class: 'admchk' }, acc, h('span', null, 'Oyuncu hesaplarını da sil; herkes yeniden kayıt olur')), h('label', { class: 'fl' }, 'Onaylamak için SIFIRLA yaz', word)), ok: 'Oyunu sıfırla', kind: 'danger', focusNo: true });
      if (!yes) return; op(b, { op: 'reset', confirm: word.value.trim().toLocaleUpperCase('tr').replace(/İ/g, 'I'), accounts: acc.checked }, 'Oyun sıfırlanıyor', 'bad');
    }, { cls: 'danger' });
    const body = h('div', { class: 'cols c55 grow' }, h('div', { class: 'col' }, h('h3', null, 'Oyuncular'), list, who, h('div', { class: 'toolbar' }, h('label', { class: 'fl' }, 'Tutar ($)', amt), giveB, takeB, kickB)), h('div', { class: 'col side' }, h('h3', null, 'Sunucu'), info, h('div', { class: 'toolbar' }, peaceB, backB), h('h3', null, 'Hava'), sky, h('label', { class: 'fl', for: 'adm-say' }, 'Herkese duyuru', text), sayB, h('div', { class: 'admdanger' }, h('h3', null, 'Oyunu sıfırla'), h('p', null, 'Dünyayı baştan kurar. Geri alınamaz; yalnız yedekten dönülebilir.'), resetB)));
    el.append(lock, body);
    function refresh() {
      show(lock, !S); show(body, !!S); if (!S) return; if (!cur()) sel = S.players.find((p) => p.id === store.accountId)?.id || S.players[0]?.id || 0;
      sync(list, [...S.players].sort((a, b) => b.online - a.online || a.name.localeCompare(b.name, 'tr')), (p) => p.id, (p) => { const r = { n: h('strong'), s: h('small'), m: h('b', { class: 'price' }) }, e = h('button', { type: 'button', class: 'row pickrow', onclick: () => { sel = p.id; refresh(); } }, h('span', { class: 'rmain' }, r.n, r.s), r.m); e.r = r; return e; }, (e, p) => { setText(e.r.n, p.name); setText(e.r.s, `${p.title || 'Devleti yok'}, ${p.islands} ada, ${p.online ? 'çevrimiçi' : 'çevrimdışı'}`); setText(e.r.m, money(p.money)); e.setAttribute('aria-pressed', String(p.id === sel)); });
      const p = cur(); setText(who, p ? p.name : 'Oyuncu yok'); for (const b of [giveB, takeB]) setOff(b, !p?.nation, ''); setOff(kickB, !p?.online || p.id === store.accountId, p?.id === store.accountId ? 'Kendini çıkaramazsın' : p?.online ? '' : 'Çevrimdışı'); sky.set(S.weather); setOff(peaceB, !S.wars, S.wars ? '' : 'Süren savaş yok');
      setText(info, `${num(S.players.length)} hesap, ${num(S.nations)} ada, ${num(S.wars)} savaş. Sunucu ${dur(S.upMin * 60)} açık, tur başına ${String(S.ms).replace('.', ',')} ms çalışıyor.${S.backups.length ? ` Son yedek: ${S.backups[0]}` : ''}`);
    }
    ctx.net.on('offline', () => { S = null; refresh(); });
    return { refresh, tick: () => { if (S && ++seen % 10 === 0) ctx.net.act('admin', { op: 'state' }).then((r) => { if (r.ok) S = r.data; else S = null; refresh(); }); }, open() {} };
  },
};
