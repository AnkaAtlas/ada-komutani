# Ada Komutanı: uygulama planı

**Hedef:** Tarayıcıda çalışan, hesaplı ve kalıcı 3D askeri üs oyunu.
**Mimari:** Node (http + ws + node:sqlite) yetkili sunucu, 20 Hz benzetim; Three.js istemci; ortak `shared/` kodu.
**Tasarım:** `docs/superpowers/specs/2026-12-29-ada-komutani-design.md` · **Arayüzler:** `docs/CONTRACT.md`

## Görevler (dosyalar ayrık, paralel yürür)
- [x] 0 Ortak çekirdek: `shared/{config,geom,terrain,protocol}.js`, `server/world.js`, istemci iskeleti, `tools/shot.js`
- [x] 1 Sunucu kuralları: `server/{index,db,auth,net,rules,market,diplomacy}.js`, `server/ai/nationAI.js`
- [x] 2 Sunucu benzetimi: `server/sim/*`
- [x] 3 3D motor: `client/src/engine/*`
- [x] 4 Oynanış ve fizik: `client/src/game/*`, `shared/physics/*`
- [x] 5 Arayüz: `client/src/ui/*`
- [x] 6 Hava modelleri ve hava savunma: `tools/blender/air*.py`
- [x] 7 Kara, deniz, asker ve silah modelleri: `tools/blender/ground*.py`
- [x] 8 Binalar, dekorlar, zemin dokuları: `tools/blender/base*.py`
- [x] 9 Ses `client/src/audio/audio.js`, başlatma `tools/start.js`, birleştirme ve uçtan uca test

## Gözden geçirme odağı
1. Sunucu yeniden başlayınca hesap, para, ada, bina ve ilişkiler aynen durur.
2. Çevrimdışı ya da kalkanlı devletin binası hasar almaz.
3. Aynı istek iki kez/negatif/kesirli/NaN sayıyla gelince para üretilemez.
4. Bağlantı kopup geri gelince oyuncu ve araç çoğalmaz.
5. Yeni oyuncu hiçbir şey bilmeden ilk 2 dakikada para kazanabilir.
