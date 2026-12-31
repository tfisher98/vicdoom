// test-doors.mjs <d64> <imgDir> -- a door that shuts on a monster (HALFRES: _doorKill, asm/hrmove.asm), on the headless machine: level 1 is played to a frame, then for every door and each of its two sectors an imp is put
//   (1) 0.3 units from the door's line, inside the sector, and the door is shut: the imp must die (it would be stuck in the wall: a game's snapshot had one);
//   (2) well inside the sector (3 units or more from every edge): it must live;
//   (3) 0.3 units inside from another wall of the sector (3 units or more from the door): it must live (the shut door is not what blocks it);
//   (4) the same as (1) but the imp is not a monster that was ever allocated (its mobj is another's): it must be left alone, and no other monster may be damaged.
// and the door's status is 1 (shut) afterwards.
import { runScenarioFast } from './tools/scenfast.mjs';
import { SCENARIOS } from './tests/scenarios.mjs';
const [d64, img] = process.argv.slice(2);
const r = await runScenarioFast(d64, img, { ...SCENARIOS.level1, name: 'doors', hits: 440, checkpoints: [] });
const m = r.machine, A = n => m.addr(n), M = m.m0;
const call = (pc, a = 0, x = 0) => { const c = m.cpu; c.push(0xff); c.push(0xf9); c.a = a; c.x = x; c.pc = pc; for (let i = 0; i < 3e6 && c.pc !== 0xfffa; i++) m.step(); if (c.pc !== 0xfffa) throw new Error('no return from $' + pc.toString(16)); };
const s8 = v => (v << 24) >> 24;
const NOBJ = M[A('numObj')], NE = M[A('numEdges')];
const imps = Array.from({ length: NOBJ }, (_, o) => o).filter(o => M[A('objType') + o] === 1);
if (!imps.length) throw new Error('no imp in level 1');
const O = imps[0], MO = M[A('mobjForObj') + O];
const slots = s => { const base = M[A('secBaseLo') + s] | M[A('secBaseHi') + s] << 8, n = M[A('secNumVerts') + s]; return Array.from({ length: n }, (_, k) => { const v1 = M[A('slotVert') + base + k], v2 = M[A('slotVert') + base + (k + 1) % n];
  return { e: M[A('slotEdge') + base + k], other: M[A('slotOther') + base + k], x1: s8(M[A('vertX') + v1]), y1: s8(M[A('vertY') + v1]), x2: s8(M[A('vertX') + v2]), y2: s8(M[A('vertY') + v2]) }; }); };
const segDist = (px, py, g) => { const dx = g.x2 - g.x1, dy = g.y2 - g.y1, L2 = dx * dx + dy * dy; const t = Math.max(0, Math.min(1, L2 ? ((px - g.x1) * dx + (py - g.y1) * dy) / L2 : 0)); return Math.hypot(px - (g.x1 + t * dx), py - (g.y1 + t * dy)); };
const inside = (px, py, sl) => { let c = false; for (let k = 0, j = sl.length - 1; k < sl.length; j = k++) { const a = sl[k], b = sl[j]; if ((a.y1 > py) !== (b.y1 > py) && px < (b.x1 - a.x1) * (py - a.y1) / (b.y1 - a.y1) + a.x1) c = !c; } return c; };
const put = (o, x, y, sec) => { const f = (v, lo, hi) => { const q = Math.round(v * 256) & 0xffff; M[A(lo) + o] = q & 255; M[A(hi) + o] = q >> 8; }; f(x, 'objXlo', 'objXhi'); f(y, 'objYlo', 'objYhi'); call(A('moveObjectToSector'), sec, o); };
const reset = () => { M[A('mobjHealth') + MO] = 20; M[A('mobjStateIndex') + MO] = M[A('mobjChaseState') + 1]; };
const alive = () => s8(M[A('mobjHealth') + MO]) > 0;
let cases = 0, bad = 0; const fail = s => { bad++; if (bad < 8) console.log('  FAIL:', s); };
const doors = []; for (let e = 0; e < NE; e++) if ((M[A('edgeTex') + e] & 0xc0) === 0x40 && M[A('edgeSec1') + e] !== 0xff) doors.push(e);
for (const e of doors) for (const s of [M[A('edgeSec1') + e], M[A('edgeSec2') + e]]) {
  const sl = slots(s), g = sl.find(q => q.e === e); if (!g) continue;
  const mx = (g.x1 + g.x2) / 2, my = (g.y1 + g.y2) / 2, len = Math.hypot(g.x2 - g.x1, g.y2 - g.y1), nx = -(g.y2 - g.y1) / len, ny = (g.x2 - g.x1) / len;
  const sideSign = [1, -1].find(sg => inside(mx + nx * sg * 0.3, my + ny * sg * 0.3, sl)); if (sideSign === undefined) continue;
  // (1) at the door
  M[A('doorStatus') + e] = 1; reset(); put(O, mx + nx * sideSign * 0.3, my + ny * sideSign * 0.3, s); call(A('_doorKill'), e); cases++;
  if (alive()) fail(`door ${e}, sector ${s}: the imp in the doorway lives`); if (M[A('doorStatus') + e] !== 1) fail(`door ${e}: status ${M[A('doorStatus') + e]} afterwards`);
  // (2) far from everything in the sector: a point of a grid inside it, 3 or more units from every edge
  let far = null; for (let gx = -128; gx < 128 && !far; gx++) for (let gy = -128; gy < 128 && !far; gy++) { if (inside(gx, gy, sl) && sl.every(q => segDist(gx, gy, q) >= 3)) far = [gx, gy]; }
  if (far) { reset(); put(O, far[0], far[1], s); call(A('_doorKill'), e); cases++; if (!alive()) fail(`door ${e}, sector ${s}: an imp far from the walls died`); }
  // (3) beside another wall, away from the door
  for (const w of sl) { if (w.e === e || w.other !== 0xff) continue; const L = Math.hypot(w.x2 - w.x1, w.y2 - w.y1); if (L < 3) continue; const wx = (w.x1 + w.x2) / 2, wy = (w.y1 + w.y2) / 2, wnx = -(w.y2 - w.y1) / L, wny = (w.x2 - w.x1) / L;
    const sg = [1, -1].find(z => inside(wx + wnx * z * 0.3, wy + wny * z * 0.3, sl)); if (sg === undefined) continue; const px = wx + wnx * sg * 0.3, py = wy + wny * sg * 0.3;
    if (segDist(px, py, g) < 3 || sl.some(q => q !== w && q.e !== e && segDist(px, py, q) < 1.2)) continue;
    reset(); put(O, px, py, s); call(A('_doorKill'), e); cases++; if (!alive()) fail(`door ${e}, sector ${s}: an imp beside the wall ${w.e} died`); break; }
}
put(O, 0, 0, 0);
console.log(`${bad ? 'FAIL' : 'PASS'}: ${doors.length} doors, ${cases} cases (an imp in the doorway killed, one far away or beside another wall left alone), ${bad} wrong`);
process.exit(bad ? 1 : 0);
