// pageshot.mjs <d64> <imgDir> <out.png> [x y angle sector] [scale=4] -- the 3D view of the headless machine as a PNG, with no VICE: the game is played to frame 320 of the scenario (HIT=n), god mode on, the player put at the pose (units, angle 0..63, sector),
// three frames are run, and the 40 band pages of bank 1 are decoded: each char code is 2x2 pixels (bits 7,5 / 6,4 the upper row, 3,1 / 2,0 the lower: generators/charhalf.mjs hrcharset), the pattern 11 in the colour of
// the column pair's colour RAM cell. Without a pose: where the scenario is.  (TESTLEVEL=1 builds start on the windows' test level.)
import { writeFileSync } from 'fs';
import { deflateSync } from 'zlib';
import { join } from 'path';
import { readFileSync } from 'fs';
import { runScenarioFast } from './scenfast.mjs';
import { SCENARIOS } from '../tests/scenarios.mjs';
import { BAND_PAGE } from '../generators/charhalf.mjs';
const [d64, img, out, px, py, pa, ps, sc0] = process.argv.slice(2);
const SC = +(sc0 ?? 4), pose = px !== undefined && px !== '-';
const syms = JSON.parse(readFileSync(join(img, 'syms.json'), 'utf8')), A = n => { if (syms[n] === undefined) throw new Error('no symbol ' + n); return syms[n]; };
const LEVEL = +(process.env.LEVEL ?? 1), lv = SCENARIOS.levels, TO = 400 + (LEVEL - 2) * 200 + 70;      // LEVEL=n: by the game's own level path, as the levels scenario
const r = await runScenarioFast(d64, img, LEVEL === 1 ? { ...SCENARIOS.level1, events: [...SCENARIOS.level1.events, { at: 301, poke: { _godMode: 1, _health: 100 } }], name: 'pageshot', hits: +(process.env.HIT ?? 320), checkpoints: [] } : { name: 'pageshot', hits: TO + 1, events: lv.events.filter(e => e.at < TO), holds: lv.holds.slice(0, LEVEL - 1), checkpoints: [] });
const m = r.machine, M = m.m0, RI = A('_readInput');
M[A('_godMode')] = 1; M[A('_health')] = 100;      // (the imps of the test level kill a player who stands still)
if (process.env.NOOBJ) for (let q = 0; q < 64; q++) M[A('sectorFirstObj') + q] = 0xff;      // NOOBJ=1: no object in any sector
if (process.env.SNAP) { const sn = readFileSync(process.env.SNAP); if (sn.length !== 65536) throw new Error('SNAP: 64K expected'); let n = 0; for (const v of JSON.parse(readFileSync(join(img, 'vars.json'), 'utf8'))) if (v.addr > 1) for (let k = 0; k < v.size; k++, n++) M[v.addr + k] = sn[v.addr + k]; for (let a = 0xae00; a < 0xb750; a++, n++) M[a] = sn[a]; M[A('_godMode')] = 1; M[A('_health')] = 100; if (process.env.DEBUG) console.log('snapshot: ' + n + ' bytes of variables and the level data (MAPDATA) copied'); }      // SNAP=file: the variables (vars.json: zero page, DATA, BSS) and the level's data of a VICE snapshot (bsave 0 0 ffff) put into the machine, the code stays the build's: its level, objects, player
if (pose) {
  const w16 = (a, v) => { M[a] = v & 255; M[a + 1] = (v >> 8) & 255; };
  w16(A('_playerx'), Math.round(+px * 256)); w16(A('_playery'), Math.round(+py * 256)); M[A('_playera')] = +pa; M[A('_playerSector')] = +ps;
}
if (process.env.OBJ) { const [o, ox, oy, osec] = process.env.OBJ.split(',').map(Number); if (osec !== undefined) M[A('objSec') + o] = osec; M[A('objXlo') + o] = ox & 255; M[A('objXhi') + o] = (ox >> 8) & 255; M[A('objYlo') + o] = oy & 255; M[A('objYhi') + o] = (oy >> 8) & 255;
  const c = m.cpu, save = {}; for (const [k, v] of Object.entries(c)) if (typeof v === 'number' || typeof v === 'boolean') save[k] = v;      // the sector lists again from the positions (addObjectsToSectors), the registers kept
  c.push(0xff); c.push(0xf9); c.pc = A('_addObjectsToSectors'); for (let n = 0; n < 3e6 && c.pc !== 0xfffa; n++) m.step(); if (c.pc !== 0xfffa) throw new Error('addObjectsToSectors did not return'); Object.assign(c, save);
}      // OBJ=o,x,y[,sector]: an object moved (raw 8.8 coordinates) and put in a sector's list
let cnt = 0; delete m.hooks[RI];      // (the scenario's stop at this hit)
m.hooks[A('_displayRenderFrame')] = () => { cnt++; return cnt >= 3 ? 'stop' : undefined; };      // (a render takes several ticks: stop at the start of the third render: the second is complete)
const c0 = m.cpu.cycles, okRun = m.run(6e6);
if (process.env.DEBUG) console.log('renders counted', cnt, 'run returned', okRun, 'cycles used', m.cpu.cycles - c0);
if (process.env.DEBUG) console.log('player', (M[A('_playerx')] | M[A('_playerx') + 1] << 8) / 256, (M[A('_playery')] | M[A('_playery') + 1] << 8) / 256, 'angle', M[A('_playera')], 'sector', M[A('_playerSector')], 'level', M[A('_level')], 'cqH', [...M.subarray(A('cqH'), A('cqH') + 80)].join(','));
if (process.env.DEBUG && syms.wnMk) { const row = (n, k = 1) => [...M.subarray(A(n), A(n) + 80)].map((v, i) => i % k === 0 ? v : null).filter(v => v !== null).join(','); console.log('wnMk ', row('wnMk')); console.log('wnFH ', row('wnFH')); console.log('wnFarH', row('wnFarH')); console.log('cqH  ', row('cqH')); console.log('wnN', M[A('wnN')], 'wnX', M[A('wnXa')], M[A('wnXb')]); }
const show = M[A('cqShow')];      // the buffer the display shows (0 or 40): the one just drawn
const PAL = [[0, 0, 0], [255, 255, 255], [136, 0, 0], [170, 255, 238], [204, 68, 204], [0, 204, 85], [0, 0, 170], [238, 238, 119], [221, 136, 85], [102, 68, 0], [255, 119, 119], [51, 51, 51], [119, 119, 119], [170, 255, 102], [0, 136, 255], [187, 187, 187]];
const G = [PAL[0], PAL[7], PAL[14], null], W = 80, H = 80, px4 = new Uint8Array(W * H * 3);
for (let j = 0; j < 40; j++) for (let i = 0; i < 40; i++) {
  const code = m.m1[BAND_PAGE[j] + show + i], cell = m.col[show + i] & 15, c11 = PAL[cell & 7 ? cell : 2];
  const q = (h, l) => (((code >> h) & 1) << 1) | ((code >> l) & 1);
  [[q(7, 5), 2 * i, 2 * j], [q(6, 4), 2 * i + 1, 2 * j], [q(3, 1), 2 * i, 2 * j + 1], [q(2, 0), 2 * i + 1, 2 * j + 1]].forEach(([v, x, y]) => { const c = v === 3 ? c11 : G[v]; const o = (y * W + x) * 3; px4[o] = c[0]; px4[o + 1] = c[1]; px4[o + 2] = c[2]; });
}
// a PNG: the view scaled by SC in both directions
const w = W * SC * 2, h = H * SC, raw = Buffer.alloc((w * 3 + 1) * h);
for (let y = 0; y < h; y++) { raw[y * (w * 3 + 1)] = 0; for (let x = 0; x < w; x++) { const s = ((Math.floor(y / SC)) * W + Math.floor(x / (SC * 2))) * 3, o = y * (w * 3 + 1) + 1 + x * 3; raw[o] = px4[s]; raw[o + 1] = px4[s + 1]; raw[o + 2] = px4[s + 2]; } }
const crcT = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
const crc = b => { let c = -1; for (const v of b) c = crcT[(c ^ v) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };
const chunk = (t, d) => { const b = Buffer.alloc(12 + d.length); b.writeUInt32BE(d.length, 0); b.write(t, 4, 'latin1'); d.copy(b, 8); b.writeUInt32BE(crc(b.subarray(4, 8 + d.length)), 8 + d.length); return b; };
const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
writeFileSync(out, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
console.log(`saved ${out}${pose ? ` (player ${px},${py} angle ${pa} sector ${ps})` : ''}`);
