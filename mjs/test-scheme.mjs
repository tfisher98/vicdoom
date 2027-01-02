// test-scheme.mjs <d64> <imgDir> -- the colour schemes of the sectors (secColor, one byte a sector of the level, 0-2), on the headless machine, level 1 at a frame:
//   1. the table cqSchemes (the global colours $d021 $d022 $d023 of each scheme): 0 black, yellow, blue (the game's own), 1 the yellow light gray, 2 dark gray, light green, green
//   2. after a frame is drawn the VIC has the colours of the scheme of the sector the player is in; another sector's scheme does not change them; the scheme follows the player into a sector of another scheme
//      (and back), and a scheme number the game does not have (4 and up) is the scheme 0; the schemes 2 and 3 (3 has the scheme 0's colours) set the skybox flag (cqSkyOn) and its base (5 * the angle mod 160), the others clear the flag
//   3. the level's tables have the sizes of the format: 160 vertices, 240 edges, a colour byte for each of the 64 sectors, and doorStatus covers all the edges
import { runScenarioFast } from './tools/scenfast.mjs';
import { SCENARIOS } from './tests/scenarios.mjs';
const [d64, img] = process.argv.slice(2);
const r = await runScenarioFast(d64, img, { ...SCENARIOS.level1, name: 'scheme', hits: 440, checkpoints: [] });
const m = r.machine, A = n => m.addr(n), M = m.m0;
let cases = 0, bad = 0; const fail = s => { bad++; if (bad < 8) console.log('  FAIL:', s); };
const render = () => { const c = m.cpu; c.push(0xff); c.push(0xf9); c.pc = A('_displayRenderFrame'); for (let i = 0; i < 5e6 && c.pc !== 0xfffa; i++) m.step(); if (c.pc !== 0xfffa) throw new Error('no return from the frame'); };
const SCHEMES = [[0, 7, 6], [0, 15, 6], [11, 13, 5], [0, 7, 6]];      // (3: the scheme 0's colours, with the skybox)
// 1. the table
{ for (let s = 0; s < 4; s++) for (let k = 0; k < 3; k++) { cases++; if (M[A('cqSchemes') + 3 * s + k] !== SCHEMES[s][k]) fail(`cqSchemes[${s}][${k}] = ${M[A('cqSchemes') + 3 * s + k]}, ${SCHEMES[s][k]} wanted`); } }
// 2. the VIC's colours
const sec = M[A('_playerSector')], SC = A('secColor'), regs = () => [m.vic[0x21] & 15, m.vic[0x22] & 15, m.vic[0x23] & 15];
const other = Array.from({ length: M[A('mapAsm__numSectors')] }, (_, i) => i).find(i => i !== sec);
const save = Array.from({ length: 64 }, (_, i) => M[SC + i]);
for (const s of [0, 1, 2, 1, 0, 2, 7, 3, 0, 3, 3, 1, 4, 0]) {
  M[SC + sec] = s; render(); cases++; const want = SCHEMES[s > 3 ? 0 : s], got = regs();
  const on = s === 2 || s === 3 ? 1 : 0; cases++; if (M[0x2a1] !== on) fail(`the scheme ${s}: the skybox flag is ${M[0x2a1]}, ${on} wanted`);
  if (on) { cases++; const b = 5 * (M[A('_playera')] & 31); if (M[0x2a0] !== b) fail(`the skybox base is ${M[0x2a0]}, 5 * the angle mod 160 = ${b} wanted`); }
  if (got.join() !== want.join()) fail(`the sector ${sec} has the scheme ${s}: the colours are ${got} (${want} wanted)`);
}
{ M[SC + sec] = 1; M[SC + other] = 2; render(); cases++; if (regs().join() !== SCHEMES[1].join()) fail(`another sector's scheme changed the colours: ${regs()}`); }
{ const sv = M[A('_playerSector')]; M[A('_playerSector')] = other; render(); cases++; if (regs().join() !== SCHEMES[2].join()) fail(`in sector ${other} (scheme 2) the colours are ${regs()}`); M[A('_playerSector')] = sv; render(); cases++; if (regs().join() !== SCHEMES[1].join()) fail(`back in sector ${sv} (scheme 1) the colours are ${regs()}`); }
for (let i = 0; i < 64; i++) M[SC + i] = save[i];
// 3. the sizes
{ const n = (a, b) => A(b) - A(a); const want = [['vertX', 'vertY', 160], ['vertY', 'edgeTex', 160], ['edgeTex', 'edgeSec1', 240], ['edgeSec1', 'edgeSec2', 240], ['edgeSec2', 'edgeLen', 240], ['secColor', 'objXhi', 64]];
  for (const [a, b, sz] of want) { cases++; if (A(a) && A(b) && n(a, b) !== sz) fail(`${a} to ${b}: ${n(a, b)} bytes, ${sz} wanted`); }
  cases++; if (A('objXlo') - A('doorStatus') < 240) fail(`doorStatus has ${A('objXlo') - A('doorStatus')} bytes, 240 wanted`); }
console.log(`${bad ? 'FAIL' : 'PASS'}: ${cases} cases (the scheme table, the global colours of the player's sector's scheme after a frame, a move into a sector of another scheme, a scheme number over 2, the table sizes), ${bad} wrong`);
process.exit(bad ? 1 : 0);
