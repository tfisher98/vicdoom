// seqhash.mjs <d64> <imgDir> <out.json> [frames=240] [seed=1] -- the picture (the 40 band pages of bank 1, both buffers, hashed) after each frame of a run of frames of the test level, the player put at a new pose before every frame (a walk:
// small steps and turns, and every 16th frame a jump to another place): the buffers hold what the frames before drew, which is what the optimisation "draw only the rows of a pair that hold something" (cqFnb) must keep right. Two builds
// must give the same hashes (tools/seqcmp.mjs, or compare the files). The enemies are frozen (their think routine is an rts) so that the objects stand where they are whatever the code's size; OBJ=0 takes the objects away.
import { runScenarioFast } from './scenfast.mjs';
import { SCENARIOS } from '../tests/scenarios.mjs';
import { BAND_PAGE, CQ_FNB } from '../generators/charhalf.mjs';
import { readFileSync, writeFileSync } from 'fs';
import { join } from 'path';
import { createHash } from 'crypto';
const [d64, img, out, framesArg = '240', seedArg = '1'] = process.argv.slice(2);
const syms = JSON.parse(readFileSync(join(img, 'syms.json'), 'utf8')), A = n => syms[n];
const r = await runScenarioFast(d64, img, { ...SCENARIOS.level1, events: [...SCENARIOS.level1.events, { at: 301, poke: { _godMode: 1, _health: 100 } }], name: 'seqhash', hits: 320, checkpoints: [] }, { setup: m => { m.m0[A('_p_enemy_think')] = 0x60; } });
const m = r.machine, M = m.m0; delete m.hooks[A('_readInput')];
let cnt = 0; m.hooks[A('_displayRenderFrame')] = () => { cnt++; return cnt >= 2 ? 'stop' : undefined; };
const w16 = (a, v) => { M[a] = v & 255; M[a + 1] = (v >> 8) & 255; };
let seed = +seedArg * 7919 + 13; const rnd = n => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return (seed >> 8) % n; };
let x = -9 * 256, y = 0, a = 16, sec = 0;
const res = [];
for (let f = 0; f < +framesArg; f++) {
  if (f % 16 === 0) { sec = rnd(4) === 0 ? 1 : 0; x = (sec === 0 ? -19 + rnd(18) : 3 + rnd(18)) * 256 + rnd(256); y = (-11 + rnd(22)) * 256 + rnd(256); a = rnd(64); }
  else { const st = 1 + rnd(3); const ang = a * 2 * Math.PI / 64; x += Math.round(Math.cos(ang) * st * 24); y += Math.round(Math.sin(ang) * st * 24); a = (a + rnd(5) - 2 + 64) & 63;
    const lo = sec === 0 ? -19 * 256 : 3 * 256, hi = sec === 0 ? -1 * 256 : 21 * 256; x = Math.max(lo, Math.min(hi, x)); y = Math.max(-11 * 256, Math.min(11 * 256, y)); }
  M[A('_godMode')] = 1; M[A('_health')] = 100; if (process.env.OBJ === '0') for (let q = 0; q < 64; q++) M[A('sectorFirstObj') + q] = 0xff;
  if (process.env.FULL) m.m1.fill(+process.env.FULL, CQ_FNB, CQ_FNB + 80);      // FULL=80: every pair draws all its rows (cqFnb holds 4 * the rows; FULL=0: none held, must differ) (what the build before cqFnb did): the oracle, same build, same timing
  w16(A('_playerx'), x); w16(A('_playery'), y); M[A('_playera')] = a; M[A('_playerSector')] = sec; cnt = 0;
  if (!m.run(6e6)) { res.push('stalled'); continue; }
  const h = createHash('md5'); for (const p of BAND_PAGE) h.update(Buffer.from(m.m1.subarray(p, p + 80))); res.push(h.digest('hex'));
}
writeFileSync(out, JSON.stringify(res)); console.log(`${res.length} frames hashed`);
