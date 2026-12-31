// Kalıcı kayıt: node:sqlite. Hesaplar yalnız yönetim panelinden istenirse silinir; ondan önce yedek alınır.
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { packCells, unpackCells } from '../shared/terrain.js';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS accounts(
  id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, name_key TEXT NOT NULL UNIQUE,
  salt BLOB NOT NULL, hash BLOB NOT NULL, created_at REAL NOT NULL, last_login REAL NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS sessions(
  token_hash TEXT PRIMARY KEY, account_id INTEGER NOT NULL REFERENCES accounts(id), created_at REAL NOT NULL, expires_at REAL NOT NULL);
CREATE TABLE IF NOT EXISTS nations(
  id INTEGER PRIMARY KEY, account_id INTEGER UNIQUE REFERENCES accounts(id), slot INTEGER NOT NULL UNIQUE,
  name TEXT NOT NULL, is_ai INTEGER NOT NULL, score REAL NOT NULL, data TEXT NOT NULL,
  main_island_id INTEGER, eliminated INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS eliminated_ais(
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, main_island_id INTEGER NOT NULL,
  slot INTEGER NOT NULL, eliminated_at REAL NOT NULL, eliminated_by INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS relations(k TEXT PRIMARY KEY, data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS meta(k TEXT PRIMARY KEY, v TEXT NOT NULL);
`;

export function openDb(dataDir, dbPath = null) {
  const file = dbPath || join(dataDir, 'ada.db');
  const baseDir = dataDir || dirname(file);
  mkdirSync(dirname(file), { recursive: true });
  mkdirSync(baseDir, { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=3000;');
  db.exec(SCHEMA);
  const natCols = new Set(db.prepare('PRAGMA table_info(nations)').all().map((c) => c.name));
  if (!natCols.has('main_island_id')) db.exec('ALTER TABLE nations ADD COLUMN main_island_id INTEGER');
  if (!natCols.has('eliminated')) db.exec('ALTER TABLE nations ADD COLUMN eliminated INTEGER NOT NULL DEFAULT 0');
  const q = {
    accByKey: db.prepare('SELECT * FROM accounts WHERE name_key=?'),
    accById: db.prepare('SELECT id,name FROM accounts WHERE id=?'),
    accCount: db.prepare('SELECT COUNT(*) c FROM accounts'),
    accAdd: db.prepare('INSERT INTO accounts(name,name_key,salt,hash,created_at,last_login) VALUES(?,?,?,?,?,?)'),
    accLogin: db.prepare('UPDATE accounts SET last_login=? WHERE id=?'),
    sesAdd: db.prepare('INSERT INTO sessions VALUES(?,?,?,?)'),
    sesGet: db.prepare('SELECT s.account_id id, a.name FROM sessions s JOIN accounts a ON a.id=s.account_id WHERE s.token_hash=? AND s.expires_at>?'),
    sesDel: db.prepare('DELETE FROM sessions WHERE token_hash=?'),
    sesPrune: db.prepare('DELETE FROM sessions WHERE expires_at<=?'),
    natPut: db.prepare('INSERT INTO nations(id,account_id,slot,name,is_ai,score,data,main_island_id,eliminated) VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET slot=excluded.slot, is_ai=excluded.is_ai, name=excluded.name, score=excluded.score, data=excluded.data, main_island_id=excluded.main_island_id, eliminated=excluded.eliminated'),
    natAll: db.prepare('SELECT * FROM nations ORDER BY id'),
    elimDel: db.prepare('DELETE FROM eliminated_ais'),
    elimPut: db.prepare('INSERT INTO eliminated_ais(id,name,main_island_id,slot,eliminated_at,eliminated_by) VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name, main_island_id=excluded.main_island_id, slot=excluded.slot, eliminated_at=excluded.eliminated_at, eliminated_by=excluded.eliminated_by'),
    elimAll: db.prepare('SELECT * FROM eliminated_ais ORDER BY id'),
    relDel: db.prepare('DELETE FROM relations'), relPut: db.prepare('INSERT INTO relations VALUES(?,?)'), relAll: db.prepare('SELECT * FROM relations'),
    metaPut: db.prepare('INSERT INTO meta VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v'), metaGet: db.prepare('SELECT v FROM meta WHERE k=?'),
  };
  let depth = 0;
  const tx = (fn) => {
    if (depth) return fn();
    db.exec('BEGIN IMMEDIATE'); depth++;
    try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { try { db.exec('ROLLBACK'); } catch { /* zaten geri alındı */ } throw e; } finally { depth--; }
  };
  const putNation = (n, extra) => {
    const { id, accountId, slot, name, isAI, score, cells, ...rest } = n;
    if (extra) { rest.units = { ...rest.units }; for (const t in extra) rest.units[t] = (rest.units[t] || 0) + extra[t]; }
    const mainIslandId = n.mainIslandId ?? n.originMainIslandId ?? (isAI && !n.owner ? id : null);
    const eliminated = n.eliminated && !n.owner ? 1 : 0;
    if (!eliminated) { delete rest.eliminated; delete rest.eliminatedAt; delete rest.eliminatedBy; }
    q.natPut.run(id, accountId ?? null, slot, name, isAI ? 1 : 0, score, JSON.stringify({ ...rest, cells: packCells(cells) }), mainIslandId, eliminated);
  };
  const saveEliminated = (world, replace = false) => {
    if (replace) q.elimDel.run();
    if (!world.eliminatedAIs) return;
    for (const e of world.eliminatedAIs.values()) {
      q.elimPut.run(e.id, e.name || '', e.mainIslandId ?? e.id, e.slot ?? -1, e.eliminatedAt ?? 0, e.eliminatedBy ?? 0);
    }
  };
  const saveMeta = (world) => {
    q.metaPut.run('market', JSON.stringify({ market: world.market, state: world.marketState || null }));
    q.metaPut.run('news', JSON.stringify(world.news || []));
    q.metaPut.run('weather', JSON.stringify(world.weather));
  };
  let closed = false;
  return {
    raw: db, tx,
    accountByKey: (k) => q.accByKey.get(k), accountById: (id) => q.accById.get(id), accountCount: () => q.accCount.get().c,
    addAccount: (name, key, salt, hash, now) => Number(q.accAdd.run(name, key, salt, hash, now, now).lastInsertRowid),
    touchLogin: (id, now) => q.accLogin.run(now, id),
    addSession: (th, id, now, exp) => q.sesAdd.run(th, id, now, exp),
    sessionAccount: (th, now) => q.sesGet.get(th, now), dropSession: (th) => q.sesDel.run(th), pruneSessions: (now) => q.sesPrune.run(now),
    saveNation: putNation,
    /** Kirli her şeyi tek işlemde yazar. full: hepsi. afield: devlet id -> sahadaki birlikler (stoğa eklenerek yazılır). Yazım başarısızsa kirli işaretleri korunur. */
    save(world, full = false, afield = null) {
      if (closed) return;
      const ids = (full ? [...world.nations.keys()] : [...world.dirty]).sort((a, b) => a - b), /* küçük id önce: adasını kaybeden eski yuvasını bırakmadan yeni sahibi yazılamaz */ rel = full || world.dirtyRel, elim = full || world.dirtyEliminated;
      tx(() => {
        for (const id of ids) { const n = world.nations.get(id); if (n) putNation(n, afield?.get(id)); }
        if (rel) { q.relDel.run(); for (const [k, r] of world.relations) q.relPut.run(k, JSON.stringify(r)); }
        if (elim) saveEliminated(world, full);
        saveMeta(world);
      });
      for (const id of ids) world.dirty.delete(id);
      if (rel) world.dirtyRel = false;
      if (elim) world.dirtyEliminated = false;
    },
    load(world) {
      world.eliminatedAIs ||= new Map();
      for (const r of q.elimAll.all()) {
        world.eliminatedAIs.set(r.id, { id: r.id, name: r.name, mainIslandId: r.main_island_id, slot: r.slot, eliminatedAt: r.eliminated_at, eliminatedBy: r.eliminated_by });
      }
      for (const r of q.natAll.all()) {
        const d = JSON.parse(r.data);
        const eliminated = !!(r.eliminated || d.eliminated);
        const isAI = !!r.is_ai && !eliminated && !world.eliminatedAIs.has(r.id);
        const mainIslandId = r.main_island_id ?? d.mainIslandId ?? (isAI && !d.owner ? r.id : undefined);
        const n = { ...d, id: r.id, accountId: r.account_id, slot: r.slot, name: r.name, isAI, score: r.score, cells: unpackCells(d.cells), ...(mainIslandId != null && { mainIslandId }), ...(eliminated && { eliminated: true }) };
        if (eliminated && !d.owner && !world.eliminatedAIs.has(n.id) && (d.wasAI || r.is_ai || mainIslandId != null)) {
          world.eliminatedAIs.set(n.id, { id: n.id, name: n.name, mainIslandId: mainIslandId ?? n.id, slot: n.slot, eliminatedAt: n.eliminatedAt || 0, eliminatedBy: n.eliminatedBy || 0 });
        }
        world.nations.set(n.id, n); world.slots.set(n.slot, n.id);
      }
      // Eski/bozuk kayıtlarda sahibi yaşayan kolonilerde yanlışlıkla kalmış eliminated işaretini onar
      for (const n of world.nations.values()) {
        if (n.owner > 0 && n.eliminated) {
          const owner = world.nations.get(n.owner);
          if (owner && !owner.eliminated) {
            delete n.eliminated; delete n.eliminatedAt; delete n.eliminatedBy;
            world.dirty.add(n.id);
          }
        }
      }
      for (const r of q.relAll.all()) world.relations.set(r.k, JSON.parse(r.data));
      const get = (k) => { const r = q.metaGet.get(k); return r ? JSON.parse(r.v) : null; };
      const m = get('market'); if (m) { world.market = m.market; world.marketState = m.state; }
      world.news = get('news') || []; const w = get('weather'); if (w) world.weather = w;
    },
    accounts: () => db.prepare('SELECT id,name FROM accounts ORDER BY id').all(),
    /** Kayıtların tam kopyası: <veri>/yedek/ada-<tarih>.db ; dosya adını döndürür, alınamazsa fırlatır */
    backup() { const dir = join(baseDir, 'yedek'); mkdirSync(dir, { recursive: true }); const d = new Date(), p = (v, n = 2) => String(v).padStart(n, '0'), name = `ada-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}-${p(d.getMilliseconds(), 3)}.db`; db.prepare('VACUUM INTO ?').run(join(dir, name)); return name; },
    backups() { try { return readdirSync(join(baseDir, 'yedek')).filter((f) => /^ada-.*\.db$/.test(f)).sort().reverse(); } catch { return []; } },
    /** Eski dünyayı siler, verilen dünyayı yazar; ikisi tek işlemdir */
    wipe(world, accounts = false) { tx(() => { db.exec('DELETE FROM nations; DELETE FROM relations; DELETE FROM meta; DELETE FROM eliminated_ais;'); if (accounts) db.exec("DELETE FROM sessions; DELETE FROM accounts; DELETE FROM bans WHERE kind='acc'"); for (const n of world.nations.values()) putNation(n); for (const [k, r] of world.relations) q.relPut.run(k, JSON.stringify(r)); saveEliminated(world, false); saveMeta(world); }); world.dirty.clear(); world.dirtyRel = false; world.dirtyEliminated = false; },
    close() { if (!closed) { closed = true; db.close(); } },
  };
}
