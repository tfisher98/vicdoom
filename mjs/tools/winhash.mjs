// winhash.mjs <d64> <imgDir> <out.json> [posStep=3] [angleStep=8] -- the picture (the 40 band pages of bank 1, hashed) of the test level at the poses of tools/winsweep.mjs, for comparing two builds (tools/winhashcmp.mjs)
import { runScenarioFast } from './scenfast.mjs';
import { SCENARIOS } from '../tests/scenarios.mjs';
import { BAND_PAGE } from '../generators/charhalf.mjs';
import { readFileSync, writeFileSync } from 'fs';
import { join } from 'path';
import { createHash } from 'crypto';
const [d64, img, out, stepArg = '3', astepArg = '8'] = process.argv.slice(2);
const STEP = +stepArg, ASTEP = +astepArg;
const syms = JSON.parse(readFileSync(join(img, 'syms.json'), 'utf8')), A = n => syms[n];
const snapshot = m => { const s = { own: {}, cpu: {} }; for (const [k, v] of Object.entries(m)) { if (ArrayBuffer.isView(v)) s.own[k] = v.slice(); else if (typeof v === 'number' || typeof v === 'boolean') s.own[k] = v; } for (const [k, v] of Object.entries(m.cpu)) if (typeof v === 'number' || typeof v === 'boolean') s.cpu[k] = v; return s; };
const restore = (m, s) => { for (const [k, v] of Object.entries(s.own)) { if (ArrayBuffer.isView(v)) m[k].set(v); else m[k] = v; } for (const [k, v] of Object.entries(s.cpu)) m.cpu[k] = v; };
const r = await runScenarioFast(d64, img, { ...SCENARIOS.level1, events: [...SCENARIOS.level1.events, { at: 301, poke: { _godMode: 1, _health: 100 } }], name: 'winhash', hits: 320, checkpoints: [] });
const m = r.machine, M = m.m0; delete m.hooks[A('_readInput')];
let cnt = 0; m.hooks[A('_displayRenderFrame')] = () => { cnt++; return cnt >= 3 ? 'stop' : undefined; };
const snap = snapshot(m), w16 = (a, v) => { M[a] = v & 255; M[a + 1] = (v >> 8) & 255; };
const res = {};
for (const sec of [0, 1]) for (let y = -11; y <= 11; y += STEP) for (let x = sec === 0 ? -19 : 3; x <= (sec === 0 ? -1 : 21); x += STEP) for (let a = 0; a < 64; a += ASTEP) {
  restore(m, snap); M[A('_godMode')] = 1; M[A('_health')] = 100; if (process.env.NOOBJ) for (let q = 0; q < 64; q++) M[A('sectorFirstObj') + q] = 0xff; w16(A('_playerx'), x * 256); w16(A('_playery'), y * 256); M[A('_playera')] = a; M[A('_playerSector')] = sec; cnt = 0;
  if (!m.run(6e6)) { res[`${x},${y},${a},${sec}`] = 'stalled'; continue; }
  const h = createHash('md5'); for (const p of BAND_PAGE) h.update(Buffer.from(m.m1.subarray(p, p + 80))); res[`${x},${y},${a},${sec}`] = h.digest('hex');
}
writeFileSync(out, JSON.stringify(res)); console.log(`${Object.keys(res).length} poses hashed`);
