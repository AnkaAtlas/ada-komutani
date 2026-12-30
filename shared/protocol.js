// WebSocket iletileri JSON'dur; `t` alanı türdür. Yol: /ws . Ayrıntı: docs/CONTRACT.md
import { UNIT_TYPES, WEAPONS } from './config.js';

export const ENT_TYPES = [...UNIT_TYPES, 'player', 'missile', 'torpedo', 'bomb', 'crate'];
export const ENT_INDEX = Object.fromEntries(ENT_TYPES.map((t, i) => [t, i]));
export const WEAPON_IDS = Object.keys(WEAPONS);
export const WEAPON_INDEX = Object.fromEntries(WEAPON_IDS.map((t, i) => [t, i]));

export const F = { FIRING: 1, CROUCH: 2, SPRINT: 4, SWIM: 8, DRIVEN: 16, GEAR: 32, BURNER: 64, RELOAD: 128, CHUTE: 256, AIR: 512 };

const r2 = (v) => Math.round(v * 100) / 100, r4 = (v) => Math.round(v * 10000) / 10000;
/** Sunucu varlığı -> kompakt satır */
export const encodeEnt = (e) => [e.id, ENT_INDEX[e.type], e.nationId || 0, r2(e.x), r2(e.y), r2(e.z), r4(e.qx), r4(e.qy), r4(e.qz), r4(e.qw), r2(e.vx), r2(e.vy), r2(e.vz), Math.ceil(e.hp), e.flags | 0, r4(e.ay || 0), r4(e.ap || 0), r2(e.th || 0), e.pid || 0, e.sub || 0, e.maxHp | 0];
export const decodeEnt = (a) => ({ id: a[0], type: ENT_TYPES[a[1]], nationId: a[2], x: a[3], y: a[4], z: a[5], qx: a[6], qy: a[7], qz: a[8], qw: a[9], vx: a[10], vy: a[11], vz: a[12], hp: a[13], flags: a[14], ay: a[15], ap: a[16], th: a[17], pid: a[18], sub: a[19], maxHp: a[20] });
// ay: asker için mutlak bakış yaw'ı; araç için tarete göre gövde-bağıl yaw. ap: pitch (+ yukarı).
// sub: missile/torpedo/bomb için WEAPON_INDEX; player/rifleman için eldeki silahın WEAPON_INDEX'i.
