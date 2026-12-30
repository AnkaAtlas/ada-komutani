# Ortak sözleşme

Oyunun adı **Ada Komutanı**. Bütün kullanıcıya görünen metin Türkçedir. Kod ESM JavaScript, derlemesiz (Node 26, Vite, three 0.188).
Ek npm paketi YOK (three, ws, vite dışında). Yorumlar kısa ve Türkçe.

Önce oku: `shared/config.js` (katalog), `shared/terrain.js` (ızgara, yükseklik, kutular, doğma), `shared/geom.js`,
`shared/protocol.js` (varlık satırı, bayraklar), `server/world.js` (durum + savaş izni), `client/src/{main,net,store,settings}.js`.
Bu dosyalar orkestratöre aittir: DEĞİŞTİRME. Hata ya da eksik görürsen son raporunda yaz.

## Uzlaşımlar
- Metre, saniye, radyan. Y yukarı, deniz seviyesi y=0, düz kara y=2.2. İleri = **-Z**. yaw>0 saat yönünün tersi (three `rotation.y`).
- Varlık konumu tabanıdır: asker ayak, kara aracı zemin teması, gemi su hattı, uçak/helikopter tekerlek/kızak tabanı.
- İsabet kutusu: `UNITS[type].size`, taban konumunun üstünde (gemi için su hattından yukarı).
- Zaman `world.time` / `net.time()` = epoch saniyesi. Para tam sayıya yuvarlanarak gösterilir.

## HTTP
`POST /api/register {name, password, nation, color, emblem}` ve `POST /api/login {name, password}` -> `{token, name}`; `POST /api/logout {token}`; hata: 4xx `{err}` (Türkçe).
`GET /api/info` -> `{players, online, nations}`. Ad 3-16 karakter (harf, rakam, _), şifre en az 6. Şifre scrypt; jeton rastgele, DB'de sha256 özeti.

## WebSocket `/ws`, JSON
İlk ileti `{t:'auth', token}` -> `hello` ya da `denied`. Aynı hesap ikinci kez girerse eskisi `kicked {err}` alır.

Sunucu -> istemci:
- `hello {time, accountId, nationId, nations:[özet+ayrıntı], relations:[[k,r]], market, weather, players:[[accId,ad]], news, chat}`; ardından `me`, `you`.
- `nation {n}`: `{id,name,color,emblem,isAI,personality,online,slot,x,z,score,reputation,hqLevel,shieldUntil,landCount,owner(0: bağımsız; değilse adayı ele geçiren devlet),cells(base64),fillQueue:[{idx,at}],buildings:[{id,type,cx,cz,rot,level,hp,maxHp,doneAt}]}`.
- `nations {list}`: aynı alanların cells/fillQueue/buildings'siz özeti; ~2 sn'de bir, yalnız değişenler.
- `rel {k, r:{status:'peace'|'enemy'|'ally'|'war', since, warAt, by, offer:{type:'ally'|'peace',from,at}|null}}`
- `me {me:{money,income,power:{prod,use,ratio},units,research,weapons,stocks,bonds,score,reputation,shieldUntil,stats,intel}}` (en çok 2 Hz, değişince)
- `you {you:{entId, vehId, vehType, hp, maxHp, dead, respawnAt, ammo:{silah:adet}, flares, weapon, hurtAt}}` değişince. Araçta hp/maxHp aracındır.
- `snap {time, e:[encodeEnt satırları], gone:[id]}` SNAP_RATE Hz. İlgi alanı: hava/deniz ~4500 m, kara 1800 m, asker 900 m; park etmiş ve duran varlık ~1 sn'de bir. Oyuncunun kendi varlığı da gelir (istemci konumunu yok sayar).
- `correct {id,p:[x,y,z],q:[..],v:[..]}` sunucu konumu düzeltir (ışınlanma, araca binme/inme, doğma). İstemci hemen uyar.
- `shot {id, w, by(varlık id|0), n(devlet), o:[x,y,z], d:[birim yön], v(başlangıç hızı m/s, taşıyıcı dahil)}` mermi/roket/shell; istemci izi kendi benzetir. missile/torpedo/bomb `snap` varlığıdır.
- `hit {p, k:'flesh'|'metal'|'sand'|'water'|'building', w}` ; `boom {p, r, k:'ground'|'water'|'air'|'vehicle'|'building'}`
- `dmg {dir(yaw), amount}` bana; `hitmark {kill:bool, head:bool, type}` isabet ettirene; `reward {amount, why, x?,y?,z?}` ; `kill {by, victim, w, byN, vicN}` ; `died {by, w, respawnAt, host?}` (host: müttefik adasında düştüyse orada doğar)
- `lock {by, state:'locking'|'locked'|'none'}` bana kilitleniliyor; gelen füzeler snap'ten bulunur.
- `market {prices}` ; `weather {weather}` ; `players {list}` ; `news {n:{time,text,kind:'war'|'ally'|'peace'|'econ'|'event'|'defeat', nations}}` ; `chat {c:{time,from,name,color,ch:'all'|'ally',text}}`
- `reset {accounts}` oyun sıfırlandı: istemci sayfayı yeniler
- `mark {from, name, color, x, z}` müttefikin harita işareti; sunucuda saklanmaz
- `raids {list:[{id, kind:'raid'|'trip'|'aid'|'home', from, to, units, state, eta, x, z}]}` beni ilgilendirenler ; `contacts {list:[{id,type,x,y,z,nationId,rel}]}` radar temasları, 1 Hz
- `banner {title, text, kind}` büyük olay ; `res {id, ok, err?, data?}`

İstemci -> sunucu:
- `move {id, p, q, v, ay, ap, th, f}` 20 Hz (kullandığı varlık; asker ya da araç)
- `fire {w, o, d, tgt?}` her atış için (makineli dahil; istemci rpm'e uyar, sunucu cd+cephane denetler). missile için tgt varlık id (agm için bina olabilir: `tgtB:[nationId, bid]` ya da nokta `tgtP:[x,y,z]`)
- `reload {}` ; `weapon {w}` elindeki silah ; `flare {}` ; `chat {ch,text}` ; `ping {c}` -> `pong {c,time}`
- `act {id, a, args}` -> `res`

## act işlemleri (args)
build{type,cx,cz,rot} fill{cells:[idx]} (build, fill, upgrade, move, sell, repair: on=<ele geçirilmiş ada id> ile o adada) trade{to,amount} skipMission{i} sail{to} frontSend{count} frontRecall{} watch{raid:id | front:true | (boş: bitir)} upgrade{bid} move{bid,cx,cz,rot} sell{bid} repair{bid} buyUnit{type,count} sellUnit{type,count} research{branch} buyWeapon{id}
stockBuy{sym,qty} stockSell{sym,qty} bondBuy{kind,amount} (vade dolunca otomatik ödenir)
ally{to} accept{from} reject{from} breakAlly{to} enemy{to} unenemy{to} war{to} peace{to} gift{to,amount} spy{to} setProfile{name,color,emblem}
raid{to,units:{type:n}} aid{to,units:{type:n}} (kendi adana: `units`una yerleşir; ally/peace: onun stoğuna girer) pullBack{from} (kendi adandaki birlikler ana adaya) recallRaid{id} mark{x,z}
govSet{id,name?,auto?,prio?,only?} (atar ya da ayarlar) govMoney{id,amount} (eksi: geri al) govFire{id}; admin{op:'login'|'state'|'money'|'kick'|'ban'|'unban'|'say'|'weather'|'peace'|'backup'|'reset', ...} (`server/admin.js`, önce şifre; yetki yalnız o oturumda); durum `me.islands[].gov` içinde: {name,purse,auto,prio,only,say,log,spent}
spawnVehicle{type} (stoktan 1 düşer, oyuncu içine biner) storeVehicle{} (kendi üretim binasının 90 m yakınında, stoğa döner) enter{id} exit{} deploy{where:'front'|'home'|'ally',to?}
Hepsi sunucuda doğrulanır; istemciye güvenilmez. Para/hasar yalnız sunucuda.

## Sunucu modülleri
- `server/bans.js`: hesap ve cihaz yasakları (`bans` tablosu); giriş, kayıt ve WebSocket bağlantısında denetlenir.
- `server/admin.js`: yönetim paneli (tek kullanımlık şifre, `startServer({tellPass})`) ve `resetWorld(world, keep)`; world nesnesi aynı kalır, içi yenilenir. Yedek ve silme `db.backup()`, `db.wipe()`.
- `server/governor.js`: ele geçirilen ada yöneticisi (`n.gov`); `stepGovernor` stepRules'tan çağrılır, işlemleri yöneticinin kasasıyla `act()` üzerinden yapar.
- `server/rules.js`: `act(world, nation, a, args, session|null) -> {ok,err?,data?}` (sim işlemlerini sim'e yönlendirir; AI de bunu çağırır), `stepRules(world, dt)`, `createNation(world, {name,color,emblem,isAI,personality,accountId})`, `addMoney(world,nation,amount)`, `addScore(world,nation,amount)`, `repChange(world,nation,d)`, `buildingDestroyed(world, nation, building, attackerNationId)` (hq ise yenilgi: ganimet LOOT_RATIO, savaş biter, DEFEAT_SHIELD, karargâh yarı canla ayağa kalkar), `ensureAICount(world)`.
- `server/ai/nationAI.js`: `stepNationAI(world, dt)` stratejik AI (inşa, büyüme, yatırım, diplomasi, savaş, baskın).
- `server/sim/sim.js`: `stepSim(world, dt)`, `handleMove/handleFire/handleReload/handleWeapon/handleFlare(world, session, msg)`, `joinPlayer(world, session)`, `leavePlayer(world, session)`, `buildSnapshot(world, session) -> msg`, `simAct(world, nation, a, args, session) -> res` (spawnVehicle, storeVehicle, enter, exit, deploy, raid, recallRaid), `damageBuilding(world, nation, b, dmg, fromNationId)`.
- `server/index.js`: `startServer({port, dataDir, quiet}) -> {port, close(), world}`; doğrudan çalıştırılınca PORT||3000, veri `data/ada.db`.

## İstemci modülleri
**engine/engine.js** `createEngine({canvas, settings}) -> Promise<engine>`:
`scene, camera, renderer, load(onProgress(0..1,text)), clearNations(), setNation(n) (fark uygular; sık çağrılabilir), heightAt(x,z), setEnvironment({weather}), applySettings(), resize(), update(dt,time), render(), stats() -> {fps,ms,calls,tris,visible,occluded,res}`
`createUnit(type, {color}) -> THREE.Object3D` LOD'lu; `userData.parts` = ad -> [her LOD'daki düğümler] ; `userData.setPart(name, fn(node))`. type: UNITS anahtarları, 'missile','torpedo','bomb','crate' ve silahlar 'w_rifle','w_sniper','w_rpg','w_manpads'.
`disposeUnit(obj)`, `track(obj,{size:[w,h,l], isStatic})` / `untrack(obj)` occlusion culling kaydı.
`fx`: `shot({o,d,v,w})`, `muzzle(pos,dir,w)`, `hit(p,k,w)`, `boom(p,r,k)`, `flare(pos,vel)`, `trail(obj3d, kind:'missile'|'smoke'|'fire'|'wake'|'contrail'|'rocket') -> {stop(), setPower(0..1)}`, `splash(p,s)`, `dust(p,s)`, `shake` değeri kameraya eklenir.
`ghost.show({type,cx,cz,rot,ok,nation})`, `ghost.cells(nation,[idx],color)`, `ghost.grid(nation,on)`, `ghost.hide()` ; `pickGround(ndcX,ndcY,y=2.2) -> Vector3|null`
**game/game.js** `createGame({engine,net,store,settings,ui,audio,canvas}) -> {update(dt), stop(), hud, startBuild(type), startFill(), cancelMode(), selectBuilding(bid)}`; girdi, kamera, varlık yorumlama, fizik, silah.
**ui/ui.js** `createUI({root,store,net,settings,audio}) -> {setLoading(p|null,text), showLogin(err?), onLogin(fn(token)), onLogout(fn), bind(game,engine), update(dt,hud), setStats(s), notify(text,kind:'info'|'good'|'bad'|'money'), toggleTablet(app?), isTabletOpen(), isTyping(), openChat(), fatal(err)}`. Giriş sonrası `hello` gelince giriş ekranını kapatır.
**audio/audio.js** `createAudio(settings) -> {unlock(), play(name,{pos:[x,y,z],vol,rate}), loop(kind) -> {set({pos,power,vol}), stop()}, setListener(pos,yaw), ui(name)}`.
Sesler: shot_rifle shot_sniper shot_mg shot_cannon shot_autocannon shot_rocket shot_missile torpedo bomb_drop boom_small boom_big boom_water hit_metal hit_flesh hitmark kill reload empty lock_tone locked_tone warning splash flare step build fill money. loop: jeep apc tank boat ship jet prop heli wind rain ocean. ui: click open close error ok cash.

### game.hud (game yazar, ui okur; her kare aynı nesne)
`{mode:'none'|'foot'|'land'|'sea'|'plane'|'heli'|'build'|'fill'|'dead', hp,maxHp, weapon:{id,ammo,reserve,reloading(0..1)}, weapons:[id], speed(m/s), alt(m deniz üstü), agl, heading(rad), pitch, roll, throttle(0..1), burner, g, aoa(rad), vspeed, stall, gear, flares, lock:{state,x,y,progress}|null, incoming:[{yaw,dist}], warn:'locking'|'locked'|null, cross:{x,y,spread,hidden}, lead:{x,y}|null, aim:{x,y}|null, hitmark:{t,kill,head}, hurt:[{yaw,t}], prompt:string, zoom:bool, markers:[{x,y,kind,label,dist,color,hp}], x,y,z,yaw, contacts:[{x,z,kind,rel}], respawnAt, killer, buildInfo:{type,ok,err,cost,count}|null}`
x,y ekran konumları CSS pikseli.

## Modeller: `client/public/models/<ad>.glb`
Blender 5.3 arka planda (`"C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" -b --factory-startup -P betik.py`). Betikler `tools/blender/`. AÇIK Blender oturumuna (mcp__blender) DOKUNMA.
- Blender'da burun **+Y**, yukarı +Z -> glTF'de -Z ileri. Ölçek metre, dönüşümler uygulanmış, kök orijini varlık konumu (yukarıdaki uzlaşım).
- Düğüm adları `L0_<parça>`, `L1_<parça>`, `L2_<parça>`; gövde `body`. L0 ayrıntılı, L1 ~%35, L2 ~%8 üçgen. Hareketli parçalar L0 ve L1'de ayrı düğüm ve kendi menteşe orijinli; L2 tek `body`.
- Boş düğümler (yalnız L0): `L0_muzzle`, `L0_muzzle2`, `L0_exhaust`, `L0_cockpit` (kamera), `L0_seat`.
- Parça adları: `turret` > `barrel` (alt düğüm), `wheel_FL..`, `rotor`, `tailrotor`, `aileron_L/R`, `elevator_L/R`, `rudder`(`_L/_R`), `flap_L/R`, `gear`, `burner`, `radar`, `ramp`, `launcher`.
- Doku: her model tek atlas (1024², jpeg/webp GLB içinde) + normal + ORM; UV'li, elle/numpy ile üretilmiş panel çizgisi, perçin, kamuflaj, pas, kir, yazı. Devlet rengi `TeamColor` adlı ayrı malzeme (küçük şerit/bayrak alanları; beyaz tabanlı).
- Malzeme sayısı en çok 3 (ana, TeamColor, Glass/Emissive). L0 üçgen: asker 4k, silah 2k, araç 12k, uçak 14k, muhrip 25k, bina 6k, dekor 1.5k. GLB hedefi < 2.5 MB.
- Asker `rifleman.glb`: tek SkinnedMesh/LOD, kemikler: hips spine chest head armUL armLL handL armUR armLR handR legUL legLL footL legUR legLR footR ; T değil A duruşu; animasyonu istemci kemikleri döndürerek yapar.
- Binalar `b_<type>.glb` (taban ölçüsü config w*20 x d*20, üst sınır h; ön yüz +Y Blender / -Z oyun), dekorlar `p_<PROP_TYPES>.glb`, savunma silahları kendi binasında `turret`/`barrel`. `b_scaffold.glb` inşaat iskelesi 20x20.
- Zemin dokuları `client/public/textures/`: `sand`,`grass`,`rock`,`concrete`,`asphalt` × `_color.jpg _normal.jpg _rough.jpg` (1024, kesintisiz döşenir), `waternormals.jpg`, `foam.jpg`, `smoke.png`, `flash.png`, `spark.png`.
