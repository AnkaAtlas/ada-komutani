// Kalıcı kayıt: node:sqlite. Hesaplar yalnız yönetim panelinden istenirse silinir; ondan önce yedek alınır.
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { packCells, unpackCells } from '../shared/terrain.js';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS accounts(
  id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, name_key TEXT NOT NULL UNIQUE,
  salt BLOB NOT NULL, hash BLOB NOT NULL, created_at REAL NOT NULL, last_login REAL NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS sessions(
  token_hash TEXT PRIMARY KEY, account_id INTEGER NOT NULL REFERENCES accounts(id), created_at REAL NOT NULL, expires_at REAL NOT NULL);
CREATE TABLE IF NOT EXISTS nations(
  id INTEGER PRIMARY KEY, account_id INTEGER UNIQUE REFERENCES accounts(id), slot INTEGER NOT NULL UNIQUE,
  name TEXT NOT NULL, is_ai INTEGER NOT NULL, score REAL NOT NULL, data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS relations(k TEXT PRIMARY KEY, data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS meta(k TEXT PRIMARY KEY, v TEXT NOT NULL);
`;

export function openDb(dataDir) {
  mkdirSync(dataDir, { recursive: true });
  const db = new DatabaseSync(join(dataDir, 'ada.db'));
  db.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=3000;');
  db.exec(SCHEMA);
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
    natPut: db.prepare('INSERT INTO nations VALUES(?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET slot=excluded.slot, is_ai=excluded.is_ai, name=excluded.name, score=excluded.score, data=excluded.data'),
    natAll: db.prepare('SELECT * FROM nations ORDER BY id'),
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
    q.natPut.run(id, accountId ?? null, slot, name, isAI ? 1 : 0, score, JSON.stringify({ ...rest, cells: packCells(cells) }));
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
      const ids = (full ? [...world.nations.keys()] : [...world.dirty]).sort((a, b) => a - b), /* küçük id önce: adasını kaybeden eski yuvasını bırakmadan yeni sahibi yazılamaz */ rel = full || world.dirtyRel;
      tx(() => {
        for (const id of ids) { const n = world.nations.get(id); if (n) putNation(n, afield?.get(id)); }
        if (rel) { q.relDel.run(); for (const [k, r] of world.relations) q.relPut.run(k, JSON.stringify(r)); }
        saveMeta(world);
      });
      for (const id of ids) world.dirty.delete(id);
      if (rel) world.dirtyRel = false;
    },
    load(world) {
      for (const r of q.natAll.all()) {
        const d = JSON.parse(r.data);
        const n = { ...d, id: r.id, accountId: r.account_id, slot: r.slot, name: r.name, isAI: !!r.is_ai, score: r.score, cells: unpackCells(d.cells) };
        world.nations.set(n.id, n); world.slots.set(n.slot, n.id);
      }
      for (const r of q.relAll.all()) world.relations.set(r.k, JSON.parse(r.data));
      const get = (k) => { const r = q.metaGet.get(k); return r ? JSON.parse(r.v) : null; };
      const m = get('market'); if (m) { world.market = m.market; world.marketState = m.state; }
      world.news = get('news') || []; const w = get('weather'); if (w) world.weather = w;
    },
    accounts: () => db.prepare('SELECT id,name FROM accounts ORDER BY id').all(),
    /** Kayıtların tam kopyası: <veri>/yedek/ada-<tarih>.db ; dosya adını döndürür, alınamazsa fırlatır */
    backup() { const dir = join(dataDir, 'yedek'); mkdirSync(dir, { recursive: true }); const d = new Date(), p = (v, n = 2) => String(v).padStart(n, '0'), name = `ada-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}-${p(d.getMilliseconds(), 3)}.db`; db.prepare('VACUUM INTO ?').run(join(dir, name)); return name; },
    backups() { try { return readdirSync(join(dataDir, 'yedek')).filter((f) => /^ada-.*\.db$/.test(f)).sort().reverse(); } catch { return []; } },
    /** Eski dünyayı siler, verilen dünyayı yazar; ikisi tek işlemdir */
    wipe(world, accounts = false) { tx(() => { db.exec('DELETE FROM nations; DELETE FROM relations; DELETE FROM meta;'); if (accounts) db.exec("DELETE FROM sessions; DELETE FROM accounts; DELETE FROM bans WHERE kind='acc'"); for (const n of world.nations.values()) putNation(n); for (const [k, r] of world.relations) q.relPut.run(k, JSON.stringify(r)); saveMeta(world); }); world.dirty.clear(); world.dirtyRel = false; },
    close() { if (!closed) { closed = true; db.close(); } },
  };
}
