# Bina ve dekor modelleri: malzeme notu

`b_{hq,oil,power,barracks,bunker,warfactory,industry,port,coastgun,airbase,satellite,scaffold}.glb` ve `p_*.glb` **dokusuz** gelir; hepsi tek ortak 2048² atlas kullanır (19 modelde 19 kopya yerine tek GPU dokusu). `b_flak, b_sam, b_radar, b_helipad` bu kapsamda değildir, kendi dokularını taşır.

GLB'de yalnız iki malzeme adı vardır:

| Malzeme | Yapılacak |
|---|---|
| `BaseAtlas` | Tek ortak `MeshStandardMaterial` ile DEĞİŞTİR (aşağıda) |
| `TeamColor` | Dokusuz, beyaz tabanlı. `color` = devlet rengi, `vertexColors:true`, rough 0.6 |

```js
const tl = new THREE.TextureLoader();
const tex = (f, srgb) => { const t = tl.load('/textures/' + f); t.flipY = false; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = 8; return t; };
const orm = tex('base_orm.jpg', false);
const baseAtlas = new THREE.MeshStandardMaterial({
  name: 'BaseAtlas', vertexColors: true,              // COLOR_0 = boya tonu x pişmiş AO, ŞART
  map: tex('base_color.jpg', true),
  normalMap: tex('base_normal.jpg', false),
  normalScale: new THREE.Vector2(1, -1),              // flipY=false + teğetsiz ağ: y eksi (GLTFLoader ile aynı kural)
  roughnessMap: orm, metalnessMap: orm, aoMap: orm,   // R=AO G=pürüz B=metal; hepsi uv (kanal 0)
  roughness: 1, metalness: 1,
  emissiveMap: tex('base_emit.jpg', true), emissive: 0xffffff, emissiveIntensity: 0, // gece 1..1.5 yap: pencere, lamba, pist ışığı
});
```
Dört dokuda da `flipY=false`. Aynı bilgi GLB içinde `material.extras` (`userData`) alanındadır: `{map, normalMap, ormMap, emissiveMap, flipY:false, normalScaleY:-1, vertexColors:true}`. Atlas yinelemeli değildir (ClampToEdge yeter), UV'ler 0..1 içindedir.

## Düğümler
- Her modelde `L0_body`, `L1_body`, `L2_body` (sahne kökünde kardeş).
- `L0_/L1_ turret` > `L0_/L1_ barrel` (bunker, coastgun): `turret.rotation.y` yön, `barrel.rotation.x` > 0 namlu yukarı. `L0_muzzle` barrel'ın altındadır.
- `pump` (oil): `rotation.x = 0.30*sin(t*1.6)`.
- `crane` (port), `radar` (satellite): `rotation.y`.
- Boş düğümler: `L0_flag` (hq: direk tepesi; bayrak buradan +X'e uzanır, üst kenarı düğümde, önerilen 3.0 x 1.9 m), `L0_smoke`, `L0_smoke2` (baca ağzı: power, industry, oil).
- `b_scaffold` 20x20 m tabanlıdır, tabana göre x/z ölçekle.
- Zemin platformlarının üst yüzü L0 y=0.12, L1 0.17, L2 0.30 (uzak titreşimi önler). Hava üssü yüzeyi dümdüz: L0 y=0.05, L1 0.10, L2 0.30.
- L2 daima tek `L2_body` (hareketli parçalar gövdeye gömülü). Üretim: `bash tools/blender/base_all.sh [ad]`, gelir binaları ve nükleer santral `base_econ.py`, atlas: `base_atlas.py`, zemin: `base_ground.py`, denetim: `base_check.py`.

## Zemin dokuları (flipY=true, RepeatWrapping, normalScale (1,1))
Önerilen döşeme kenarı: sand 5 m, grass 4 m, rock 7 m, concrete 5 m, asphalt 5 m. Uzak tekrar için ikinci ölçekte (x0.13) renk karışımı önerilir. `waternormals` 12-40 m, iki katman. `foam` gri tonlu maske. `smoke/flash/spark.png` düz (premultiplied olmayan) alfa.
