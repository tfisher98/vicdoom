// winsweep.mjs <d64> <imgDir> [stepUnits=2] [angleStep=4] -- the windows' test level (a TESTLEVEL=1 build) from many poses: every step units of both rooms (the sectors 0 and 1), every angleStep of the 64 angles, three frames each from a snapshot of the machine: no crash,
// no stalled frame, and a tally of what the frame drew (how many windows were walked, how many pairs have a range of rows, how many queue entries). A crash prints the last instructions.
import { runScenarioFast } from './scenfast.mjs';
import { SCENARIOS } from '../tests/scenarios.mjs';
import { readFileSync } from 'fs';
import { join } from 'path';
import { BAND_PAGE } from '../generators/charhalf.mjs';
const [d64, img, st = '2', ast = '4'] = process.argv.slice(2);
const STEP = +st, ASTEP = +ast;
const syms = JSON.parse(readFileSync(join(img, 'syms.json'), 'utf8')), A = n => { if (syms[n] === undefined) throw new Error('no symbol ' + n); return syms[n]; };
const labels = Object.entries(syms).filter(([k, v]) => typeof v === 'number' && v >= 0x100 && v < 0xff00 && !/_L[0-9A-F]{4}\b|^__/.test(k)).sort((a, b) => a[1] - b[1]);
const nameOf = pc => { let lo = 0, hi = labels.length - 1, r = '?'; while (lo <= hi) { const m = (lo + hi) >> 1; if (labels[m][1] <= pc) { r = labels[m][0] + '+' + (pc - labels[m][1]); lo = m + 1; } else hi = m - 1; } return r; };
const snapshot = m => { const s = { own: {}, cpu: {} }; for (const [k, v] of Object.entries(m)) { if (ArrayBuffer.isView(v)) s.own[k] = v.slice(); else if (typeof v === 'number' || typeof v === 'boolean') s.own[k] = v; } for (const [k, v] of Object.entries(m.cpu)) if (typeof v === 'number' || typeof v === 'boolean') s.cpu[k] = v; return s; };
const restore = (m, s) => { for (const [k, v] of Object.entries(s.own)) { if (ArrayBuffer.isView(v)) m[k].set(v); else m[k] = v; } for (const [k, v] of Object.entries(s.cpu)) m.cpu[k] = v; };
const r = await runScenarioFast(d64, img, { ...SCENARIOS.level1, events: [...SCENARIOS.level1.events, { at: 301, poke: { _godMode: 1, _health: 100 } }], name: 'winsweep', hits: 320, checkpoints: [] });
const m = r.machine, M = m.m0, RI = A('_readInput'), c = m.cpu;
const ring = []; const o = m.step.bind(m); m.step = () => { ring.push(c.pc); if (ring.length > 40) ring.shift(); return o(); };
let cnt = 0, want = 3; delete m.hooks[RI];      // (the scenario's stop at this hit)
m.hooks[A('_displayRenderFrame')] = () => { cnt++; return cnt >= want ? 'stop' : undefined; };      // (a render takes several of the game's ticks: count renders, and stop at the start of the third: the second is complete)
const snap = snapshot(m), w16 = (a, v) => { M[a] = v & 255; M[a + 1] = (v >> 8) & 255; };
const CHECK = process.env.CHECK === '1', CHECK2 = process.env.CHECK === '2', CHECK3 = process.env.CHECK === '3', viol = [], ports = new Map(); let splits = 0, badB = 0;
const pix = (show, r, c) => { const j = r >> 1, code = m.m1[BAND_PAGE[j] + show + (c >> 1)]; const hb = (r & 1) ? ((c & 1) ? [2, 0] : [3, 1]) : ((c & 1) ? [6, 4] : [7, 5]); return (((code >> hb[0]) & 1) << 1) | ((code >> hb[1]) & 1); };
var violN = 0;
let frames = 0, stalled = 0, withWin = 0, winTotal = 0, ranged = 0, crashes = 0;
const bad = [];
if (process.env.POSE) { const [x, y, a, sec] = process.env.POSE.split(',').map(Number); restore(m, snap); M[A('_godMode')] = 1; M[A('_health')] = 100; w16(A('_playerx'), Math.round(x * 256)); w16(A('_playery'), Math.round(y * 256)); M[A('_playera')] = a; M[A('_playerSector')] = sec; cnt = 0; let ok; try { ok = m.run(6e6); } catch (e) { console.log('crash', e.message); ok = false; } console.log(ok ? 'the pose completed 3 frames' : 'STALLED: last pcs'); if (!ok) console.log(ring.map(p => p.toString(16) + ' ' + nameOf(p)).slice(-24).join('\n')); process.exit(0); }
for (const sec of [0, 1]) for (let y = -11; y <= 11; y += STEP) for (let x = sec === 0 ? -19 : 3; x <= (sec === 0 ? -1 : 21); x += STEP) for (let a = 0; a < 64; a += ASTEP) {
  restore(m, snap); M[A('_godMode')] = 1; M[A('_health')] = 100;
  w16(A('_playerx'), x * 256); w16(A('_playery'), y * 256); M[A('_playera')] = a; M[A('_playerSector')] = sec;
  if (CHECK) for (let q = 0; q < 64; q++) M[A('sectorFirstObj') + q] = 0xff;
  cnt = 0; ring.length = 0; let ok;
  try { ok = m.run(6e6); } catch (e) { crashes++; if (bad.length < 3) bad.push(`CRASH at (${x},${y}) angle ${a} sector ${sec}: ${e.message}\n   ` + ring.slice(-12).map(p => p.toString(16) + ' ' + nameOf(p)).join('\n   ')); continue; }
  frames++; if (!ok) { stalled++; if (bad.length < 3) bad.push(`stalled at (${x},${y}) angle ${a} sector ${sec}`); continue; }
  const n = M[A('wnN')]; if (n) { withWin++; winTotal += n; }
  if (CHECK3) {      // the processor port after the frame, and, when the shown buffer has a colour split, chip B's cells of it: each must be a multicolour colour (bit 3)
    ports.set(M[1], (ports.get(M[1]) ?? 0) + 1);
    const show = M[A('cqShow')], sp = M[A('cqSplS0') + (show ? 1 : 0)];
    if (sp < 40) { splits++; let bad = 0; for (let i = 0; i < 40; i++) if (!(m.colB[show + i] & 8)) bad++; const nclash = M[A('cqClN')], clash = new Set(); for (let q = 0; q < nclash; q++) clash.add(M[A('cqClP') + q]); let mism = 0; for (let i = 0; i < 40; i++) if (!clash.has(show + i) && (m.colB[show + i] & 15) !== (m.col[show + i] & 15)) mism++; if (mism) { badB++; if (viol.length < 10) viol.push(`(${x},${y}) angle ${a} sector ${sec}: split at band ${sp}: ${mism} of chip B's cells differ from chip A's and are not in the clash list (${nclash} clashes)`); }
    if (bad) { badB++; if (viol.length < 10) viol.push(`(${x},${y}) angle ${a} sector ${sec}: split at band ${sp}, ${bad} of chip B's 40 cells have bit 3 clear`); } }
  }
  if (CHECK2 && n) {      // the same frame with the window drawn as a plain wall: the columns outside the window's span must be the same pixels
    const show = M[A('cqShow')], x0 = M[A('wnXa')], x1 = M[A('wnXb')]; const img1 = []; for (let col = 0; col < 80; col++) for (let r = 0; r < 80; r++) img1.push(pix(show, r, col));
    restore(m, snap); M[A('_godMode')] = 1; M[A('_health')] = 100; w16(A('_playerx'), x * 256); w16(A('_playery'), y * 256); M[A('_playera')] = a; M[A('_playerSector')] = sec; M[A('wnOff')] = 1; cnt = 0;
    const ok2 = m.run(6e6); const show2 = M[A('cqShow')]; let bad2 = -1, nd = 0;
    if (ok2) for (let col = 0; col < 80; col++) { if (col >= x0 && col < x1) continue; let diff = 0; for (let r = 0; r < 80; r++) if (img1[col * 80 + r] !== pix(show2, r, col)) diff++; if (diff) { nd++; if (bad2 < 0) bad2 = col; } }
    if (nd) { violN += nd; if (viol.length < 14) viol.push(`(${x},${y}) angle ${a} sector ${sec}: window columns [${x0},${x1}): ${nd} columns outside differ from the plain-wall render, the first is column ${bad2}`); }
  }
  if (CHECK) { const show = M[A('cqShow')]; for (let col = 0; col < 80; col++) { const h = M[A('wnMk') + col] ? M[A('wnFH') + col] : M[A('cqH') + col]; for (let r = 0; r < 80; r++) { const d = r < 40 ? 39 - r : r - 40; if (d >= h + 2 && pix(show, r, col) !== 0) { if (viol.length < 12) viol.push(`(${x},${y}) angle ${a} sector ${sec}: column ${col} (mark ${M[A('wnMk') + col]}, h ${h}) has a pixel at row ${r} (d ${d})`); viol.push = viol.push; violN = (typeof violN === 'undefined' ? 0 : violN) + 1; break; } } } }
  for (let p = 0; p < 40; p++) if (M[A('cqREa') + p] !== 20) ranged++;      // (the pass puts them back: after a frame none is left; counted by the walk below)
}
console.log(`${frames} frames from the poses of both rooms: ${crashes} crashes, ${stalled} stalled; ${withWin} frames walked a window (${winTotal} windows in all); ${ranged} pairs left with a range (must be 0)`);
if (CHECK3) { console.log('processor port after each frame:', [...ports].map(([k, v]) => '$' + k.toString(16) + ' x' + v).join(', '), `; frames with a colour split: ${splits}; with bad chip B cells: ${badB}`); for (const v of viol) console.log('  ' + v); }
if (CHECK || CHECK2) { console.log(`${violN} ${CHECK2 ? 'columns outside a window that differ from the plain-wall render' : 'columns with a pixel beyond their height'}`); for (const v of viol) console.log('  ' + v); }
for (const b of bad) console.log(b);
process.exit(crashes || stalled || ranged || violN || badB ? 1 : 0);
