// wallcompare.mjs <refD64> <refImg> <newD64> <newImg> [level=1] [stepFrames=6] [angleStep=1] -- the wall drawing of two builds, column for column.
// The poses are taken from the walk of the scenario in the reference build (level 1, or level 4 by the game's own level path): the player's position and sector every <stepFrames> frames; at each, every <angleStep>th of the
// 64 angles is poked and the frame drawn; what the walk made of it is read: cqH, cqPLO, cqPHI (the columns' height and texture pointer) and `filled`, 80 each. A difference is reported with its pose and column.
import { readFileSync } from 'fs';
import { join } from 'path';
import { runScenarioFast } from './scenfast.mjs';
import { SCENARIOS } from '../tests/scenarios.mjs';
import { BAND_PAGE } from '../generators/charhalf.mjs';
const [rd, ri, nd, ni, level = '1', step = '6', astep = '1'] = process.argv.slice(2);
const L = +level, STEP = +step, ASTEP = +astep, PAGES = process.env.PAGES === '1';      // PAGES=1: compare the 40 band pages of bank 1 (the picture) instead of the column arrays
const lv = SCENARIOS.levels;
const H0 = 400 + (L - 2) * 200;      // the levels scenario starts level L at this frame
const scen = (from, to) => L === 1 ? { ...SCENARIOS.level1, name: 'wc', hits: to, checkpoints: [] }
  : { name: 'wc', hits: to, events: lv.events.filter(e => e.at < to), holds: lv.holds.slice(0, L - 1), checkpoints: [] };
const FROM = L === 1 ? 430 : H0 + 70, TO = L === 1 ? 780 : H0 + 160;
const w = (M, a) => M[a] | M[a + 1] << 8;
// the machine's whole state, to put back before every pose: a pose that sends the game to a summary screen or the like must not leave the next one in the middle of it
const snapshot = m => { const s = { own: {}, cpu: {} }; for (const [k, v] of Object.entries(m)) { if (ArrayBuffer.isView(v)) s.own[k] = v.slice(); else if (typeof v === 'number' || typeof v === 'boolean') s.own[k] = v; } for (const [k, v] of Object.entries(m.cpu)) if (typeof v === 'number' || typeof v === 'boolean') s.cpu[k] = v; return s; };
const restore = (m, s) => { for (const [k, v] of Object.entries(s.own)) { if (ArrayBuffer.isView(v)) m[k].set(v); else m[k] = v; } for (const [k, v] of Object.entries(s.cpu)) m.cpu[k] = v; };
async function collect(d64, img, poses) {
  const syms = JSON.parse(readFileSync(join(img, 'syms.json'), 'utf8')), A = n => { if (syms[n] === undefined) throw new Error('no symbol ' + n); return syms[n]; };
  const got = []; let stalled = 0;
  let hit = 0;
  const setup = m => { const M = m.m0; const o = m.step.bind(m); m.step = () => { if (m.cpu.pc === A('_readInput')) { hit++; if (!poses && hit >= FROM && hit <= TO && (hit - FROM) % STEP === 0) got.push({ x: w(M, A('_playerx')), y: w(M, A('_playery')), s: M[A('_playerSector')] }); } return o(); }; };
  const r = await runScenarioFast(d64, img, scen(0, poses ? (L === 1 ? FROM + 1 : TO + 1) : TO + 1), { setup });
  if (!poses) {
    if (process.env.GRID) {      // every sector of the level: the centroid of its vertices and the points a quarter of the way from it to each of the first corners
      const M = r.machine.m0, nsec = 64;
      for (let s = 0; s < nsec; s++) { const n = M[A('secNumVerts') + s]; if (!n) continue; const base = M[A('secBaseLo') + s] | M[A('secBaseHi') + s] << 8; const vs = []; for (let i = 0; i < n; i++) { const v = M[A('slotVert') + base + i]; vs.push([M[A('vertX') + v], M[A('vertY') + v]]); } /* the map's coordinates wrap at 256: relative to the first vertex */ const ox = vs[0][0], oy = vs[0][1]; for (const p of vs) { p[0] = ((p[0] - ox + 128) & 255) - 128; p[1] = ((p[1] - oy + 128) & 255) - 128; } const cx = vs.reduce((q, p) => q + p[0], 0) / n, cy = vs.reduce((q, p) => q + p[1], 0) / n; const inside = (px, py) => { let c = false; for (let i = 0, j = n - 1; i < n; j = i++) { const [xi, yi] = vs[i], [xj, yj] = vs[j]; if (((yi > py) !== (yj > py)) && (px < (xj - xi) * (py - yi) / (yj - yi) + xi)) c = !c; } return c; }; const near = (px, py) => vs.every(([vx, vy]) => Math.hypot(vx - px, vy - py) > 1.2); const add = (px, py) => { if (inside(px, py) && near(px, py)) got.push({ x: (Math.round((px + ox) * 256) % 65536 + 65536) % 65536, y: (Math.round((py + oy) * 256) % 65536 + 65536) % 65536, s }); }; add(cx, cy); for (const [vx, vy] of vs) { add((cx * 3 + vx) / 4, (cy * 3 + vy) / 4); add((cx + vx) / 2, (cy + vy) / 2); } }
    }
    return got;
  }
  const m = r.machine, M = m.m0, RI = A('_readInput');
  let cnt = 0, want = 0;
  m.step = Object.getPrototypeOf(m).step.bind(m);          // (the hit counter of the setup is not needed now)
  m.hooks[RI] = () => { cnt++; return cnt >= want ? 'stop' : undefined; };
  const snap = snapshot(m), out = [];
  for (const p of poses) for (let ang = 0; ang < 64; ang += ASTEP) {
    restore(m, snap);
    M[A('_playerx')] = p.x & 255; M[A('_playerx') + 1] = p.x >> 8; M[A('_playery')] = p.y & 255; M[A('_playery') + 1] = p.y >> 8; M[A('_playera')] = ang; M[A('_playerSector')] = p.s;
    cnt = 0; want = 3; let okRun; try { okRun = m.run(6e6); } catch (e) { console.log(`  crashed at pose (${p.x}, ${p.y}, sector ${p.s}) angle ${ang}: ${e.message}`); throw e; }
    if (!okRun) { out.push({ p, ang, row: ['stalled'] }); stalled++; continue; }
    const row = []; if (PAGES) { for (const a of BAND_PAGE) for (let i = 0; i < 80; i++) row.push(m.m1[a + i]); } else for (const nme of ['cqH', 'cqPLO', 'cqPHI', 'filled']) for (let i = 0; i < 80; i++) row.push(M[A(nme) + i]);
    out.push({ p, ang, row });
  }
  if (stalled) console.log(`  (${stalled} of ${out.length} frames did not finish in the budget: the same must hold of both builds)`);
  return out;
}
const poses = await collect(rd, ri, null);
console.log(`${poses.length} poses from the walk of level ${L}`);
const A_ = await collect(rd, ri, poses), B_ = await collect(nd, ni, poses);
let bad = 0, total = A_.length; const names = PAGES ? BAND_PAGE.map((_, i) => 'page' + i) : ['cqH', 'cqPLO', 'cqPHI', 'filled'];
for (let k = 0; k < total; k++) {
  const a = A_[k].row, b = B_[k].row; if (a[0] === 'stalled' || b[0] === 'stalled') { if (a[0] !== b[0]) { bad++; if (bad <= 6) console.log(`  DIFF pose (${A_[k].p.x}, ${A_[k].p.y}, sector ${A_[k].p.s}) angle ${A_[k].ang}: one build stalled, the other did not`); } continue; } let d = -1; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) { d = i; break; }
  if (d >= 0) { bad++; if (bad <= 6) console.log(`  DIFF pose (${A_[k].p.x}, ${A_[k].p.y}, sector ${A_[k].p.s}) angle ${A_[k].ang}: ${names[Math.floor(d / 80)]}[${d % 80}] ref ${a[d]} new ${b[d]}`); }
}
const distinct = new Set(A_.map(r => r.row.join())).size;
if (distinct < total / 8) { console.log(`FAIL: only ${distinct} different frames among ${total}: the poses did not take`); process.exit(1); }
console.log(`${bad ? 'FAIL' : 'PASS'}: ${total} frames compared (${poses.length} poses x ${64 / ASTEP} angles, ${distinct} different), ${bad} differ`);
process.exit(bad ? 1 : 0);
