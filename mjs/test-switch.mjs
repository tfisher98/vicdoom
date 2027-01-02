// test-switch.mjs <d64> <imgDir> -- a switch is lit by changing its edge's appearance (edgeTex: type * 16 + appearance; the switch texture 5 -> the lit switch 7, drawn as the texture 5 with the cells of its pairs made white), on the headless machine,
// level 1 at a frame:
//   1. the tables: hwAppTex / hwAppFit (appearance -> texture, fit) are the ones the renderer is meant to have (the lit switch's texture is 5, a jamb's appearance 8-11 is the texture 7, fit 2)
//   2. for every switch edge of the level: _doEdgeSpecial lights it (its appearance 5 -> 7, the type is kept), does what its type says (the end of the level, the door of the next edge opened or removed, the door of the edge
//      before opened), and a door that shuts (_switchesDark) darkens the switch that opened it (types 5 and 7) but not the one that removed it (6); another appearance than 5 is never changed
//   3. _resetDoorClosedAmounts darkens every lit switch and shuts every door
import { runScenarioFast } from './tools/scenfast.mjs';
import { SCENARIOS } from './tests/scenarios.mjs';
const [d64, img] = process.argv.slice(2);
const r = await runScenarioFast(d64, img, { ...SCENARIOS.level1, name: 'switch', hits: 440, checkpoints: [] });
const m = r.machine, A = n => m.addr(n), M = m.m0;
const call = (pc, a = 0, x = 0, y = 0) => { const c = m.cpu; c.push(0xff); c.push(0xf9); c.a = a; c.x = x; c.y = y; c.pc = pc; for (let i = 0; i < 1e6 && c.pc !== 0xfffa; i++) m.step(); if (c.pc !== 0xfffa) throw new Error('no return'); return c.y; };
let cases = 0, bad = 0; const fail = s => { bad++; if (bad < 8) console.log('  FAIL:', s); };
const ET = A('edgeTex'), DS = A('doorStatus'), NE = M[A('numEdges')];
// 1. the tables
{
  const tex = Array.from({ length: 16 }, (_, i) => M[A('hwAppTex') + i]), fit = Array.from({ length: 16 }, (_, i) => M[A('hwAppFit') + i]);
  const wantTex = [0, 1, 2, 3, 4, 5, 6, 5, 7, 7, 7, 7, 0, 0, 0, 0], wantFit = [0, 0, 1, 0, 0, 1, 1, 1, 2, 2, 2, 2, 0, 0, 0, 0];
  cases++; if (tex.join() !== wantTex.join()) fail(`hwAppTex ${tex.join()} (wanted ${wantTex.join()})`);
  cases++; if (fit.join() !== wantFit.join()) fail(`hwAppFit ${fit.join()} (wanted ${wantFit.join()})`);
}
// 2. the switches of level 1 (the ones on walls have the switch texture 5)
const switches = []; for (let e = 0; e < NE; e++) if ((M[ET + e] & 0xc0) === 0x40) switches.push(e);
if (!switches.length) throw new Error('no switch in level 1');
for (const e of switches) {
  const byte = M[ET + e], type = byte >> 4, app = byte & 15, door = type === 7 ? e - 1 : e + 1, saveDoor = M[DS + door], saveEnd = M[A('_endLevel')];
  if (app !== 5) { const sv = M[DS + door]; call(A('_doEdgeSpecial'), e); cases++; if (M[ET + e] !== byte) fail(`switch ${e}: the appearance ${app} (not the switch texture) changed to ${M[ET + e] & 15}`); M[DS + door] = sv; continue; }   // (level 1 has switches on portals, which the renderer never draws: texture 0)
  M[A('_endLevel')] = 0; M[DS + door] = 1; call(A('_doEdgeSpecial'), e); cases++;
  if (M[ET + e] !== (type << 4 | 7)) fail(`switch ${e}: edgeTex ${M[ET + e].toString(16)} after the press, ${(type << 4 | 7).toString(16)} wanted`);
  if (type === 4 && M[A('_endLevel')] !== 1) fail(`switch ${e}: the level did not end`);
  if (type !== 4 && M[DS + door] !== 0) fail(`switch ${e} (type ${type}): the door ${door} is not open (${M[DS + door]})`);
  if (type === 4 && M[DS + door] !== 1) fail(`switch ${e}: the end switch changed the door ${door}`);
  // the door shuts: the switch that opened it goes dark, the one that removed it (6) and the end switch (4, no door) stay
  M[DS + door] = 1; call(A('_switchesDark'), 0, 0, door); cases++;
  const want = type === 5 || type === 7 ? type << 4 | 5 : type << 4 | 7;
  if (M[ET + e] !== want) fail(`switch ${e} (type ${type}): edgeTex ${M[ET + e].toString(16)} after its door shut, ${want.toString(16)} wanted`);
  // another appearance is left alone
  M[ET + e] = type << 4 | 2; call(A('_doEdgeSpecial'), e); cases++; if (M[ET + e] !== (type << 4 | 2)) fail(`switch ${e}: the appearance 2 became ${M[ET + e] & 15}`);
  M[ET + e] = byte; M[DS + door] = saveDoor; M[A('_endLevel')] = saveEnd;
}
// not a switch: nothing happens
{ let e = 0; while (e < NE && (M[ET + e] & 0xc0) === 0x40) e++; const b = M[ET + e]; call(A('_doEdgeSpecial'), e); cases++; if (M[ET + e] !== b) fail(`edge ${e} (not a switch) changed`); }
// 3. a new level start
{
  const save = Array.from({ length: NE }, (_, e) => M[ET + e]), saveDs = Array.from({ length: NE }, (_, e) => M[DS + e]);
  for (const e of switches) if ((M[ET + e] & 15) === 5) M[ET + e] = M[ET + e] & 0xf0 | 7;
  for (let e = 0; e < NE; e++) M[DS + e] = 0x55;
  call(A('_resetDoorClosedAmounts')); cases++;
  for (let e = 0; e < NE; e++) {
    const b = save[e], isSw = (b & 0xc0) === 0x40, isDoor = b >= 0x80;
    if (M[ET + e] !== b) fail(`edge ${e}: ${isSw ? 'a lit switch is not dark after the reset' : 'the reset changed a ' + (isDoor ? 'door' : 'plain edge')} (${M[ET + e].toString(16)})`);
    if (M[DS + e] !== (isDoor ? 1 : 0)) fail(`edge ${e}: doorStatus ${M[DS + e]} after the reset`);
  }
  for (let e = 0; e < NE; e++) { M[ET + e] = save[e]; M[DS + e] = saveDs[e]; }
}
// 4. the picture: the player 1.5 units in front of the first switch on a wall (the angles of a turn tried), the frame drawn with the switch dark and lit: only colour cells differ, and they are white (9) where lit
{
  const s8 = v => (v << 24) >> 24, slotsOf = s => { const base = M[A('secBaseLo') + s] | M[A('secBaseHi') + s] << 8, n = M[A('secNumVerts') + s]; return Array.from({ length: n }, (_, k) => { const v1 = M[A('slotVert') + base + k], v2 = M[A('slotVert') + base + (k + 1) % n]; return { e: M[A('slotEdge') + base + k], other: M[A('slotOther') + base + k], x1: s8(M[A('vertX') + v1]), y1: s8(M[A('vertY') + v1]), x2: s8(M[A('vertX') + v2]), y2: s8(M[A('vertY') + v2]) }; }); };
  const e = switches.find(q => (M[ET + q] & 15) === 5 && M[A('edgeSec1') + q] === 0xff);
  if (e === undefined) throw new Error('no switch on a wall in level 1');
  let sec = -1, g; for (let s = 0; s < 64 && sec < 0; s++) if (M[A('secNumVerts') + s] > 0) { g = slotsOf(s).find(q => q.e === e); if (g) sec = s; }
  const mx = (g.x1 + g.x2) / 2, my = (g.y1 + g.y2) / 2, len = Math.hypot(g.x2 - g.x1, g.y2 - g.y1), nx = -(g.y2 - g.y1) / len, ny = (g.x2 - g.x1) / len;
  const inside = (px, py) => slotsOf(sec).every(q => (q.x2 - q.x1) * (py - q.y1) - (q.y2 - q.y1) * (px - q.x1) <= 0);
  const sg = [1, -1].find(z => inside(mx + nx * z * 1.5, my + ny * z * 1.5)); if (sg === undefined) throw new Error('switch ' + e + ': no room in front');
  const px = mx + nx * sg * 1.5, py = my + ny * sg * 1.5, put = (a, w) => { for (const [v, lo] of [[px, '_playerx'], [py, '_playery']]) { const q = Math.round(v * 256) & 0xffff; M[A(lo)] = q & 255; M[A(lo) + 1] = q >> 8; } M[A('_playerSector')] = sec; M[A('_playera')] = a; };
  const render = () => { const back = M[A('cqBack')], c = m.cpu; c.push(0xff); c.push(0xf9); c.pc = A('_displayRenderFrame'); for (let i = 0; i < 5e6 && c.pc !== 0xfffa; i++) m.step(); if (c.pc !== 0xfffa) throw new Error('no return from the frame'); return Array.from(m.col.subarray(back, back + 40)); };
  const a0 = Math.round(Math.atan2(-nx * sg, -ny * sg) / (2 * Math.PI) * 64) & 63; let seen = 0, wrong = 0;
  for (const a of [a0, (a0 + 1) & 63, (a0 + 63) & 63]) {
    put(a); const dark = render(); M[ET + e] = M[ET + e] | 2; put(a); const lit = render(); M[ET + e] = M[ET + e] & ~2; cases++;
    const d = dark.map((v, i) => v === lit[i] ? -1 : i).filter(i => i >= 0); if (d.length) seen++;
    for (const i of d) if (lit[i] !== 9 || dark[i] === 9) { wrong++; fail(`switch ${e} at angle ${a}: the cell ${i} is ${dark[i]} dark and ${lit[i]} lit (9 wanted lit)`); }
  }
  cases++; if (!seen) fail(`switch ${e} (sector ${sec}, ${g.x1},${g.y1} - ${g.x2},${g.y2}): no pose in front of it shows it lit: the switch was not drawn or its colour did not change`);
}
console.log(`${bad ? 'FAIL' : 'PASS'}: ${switches.length} switches, ${cases} cases (the tables, a press lights it and does its work, its door shutting darkens it, the reset darkens all, the picture lit: white cells only), ${bad} wrong`);
process.exit(bad ? 1 : 0);
