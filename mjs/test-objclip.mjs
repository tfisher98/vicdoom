// test-objclip.mjs <d64> <imgDir> -- the columns an object takes (HALFRES: _drawObject): its width on the screen, not on its sector's span. A demon (type 2) is drawn in controlled surroundings (walls as heights in cqH, the span of its sector):
//   * over the columns beside the span where the walls are FARTHER than it: drawn (a user's snapshot, level 3: the demon stood across a portal from the player and its left 5 texture columns were cut at the portal's edge);
//   * where the walls are nearer (their height is larger) or where nothing has taken the column (a sibling portal's sector has yet to draw there): not drawn, as before;
//   * an object close enough for W to be over 127 was not drawn at all (leftX + W overflowed a signed byte; leftX, 16 bits, went down to -191): drawn now.
import { runScenarioFast } from './tools/scenfast.mjs';
import { SCENARIOS } from './tests/scenarios.mjs';
const [d64, img] = process.argv.slice(2);
const r = await runScenarioFast(d64, img, { ...SCENARIOS.level1, name: 'objclip', hits: 440, checkpoints: [] });
const m = r.machine, A = n => m.addr(n), M = m.m0;
const w16 = (a, v) => { M[a] = v & 255; M[a + 1] = (v >> 8) & 255; };
M[A('objType') + 0] = 2;
const run = (vy, vx, xl, xr, wall) => {
  for (let i = 0; i < 80; i++) { M[A('cqH') + i] = wall(i - 40); M[A('cqPLO') + i] = 0; M[A('cqPHI') + i] = 0x40; }
  M[A('_drawObject_args') + 7] = 0; M[A('_drawObject_args')] = 0; w16(A('_drawObject_args') + 3, vy); w16(A('_drawObject_args') + 5, vx < 0 ? vx + 65536 : vx);
  M[A('_drawObjectsInSector_args')] = xr & 255; M[A('_drawObjectsInSector_args') + 1] = xl & 255;
  const c = m.cpu; c.push(0xff); c.push(0xf9); c.a = 0; c.x = 0; c.pc = A('_drawObject'); let steps = 0;
  for (; steps < 3e6 && c.pc !== 0xfffa; steps++) m.step(); if (c.pc !== 0xfffa) throw new Error('no return');
  const took = []; for (let i = 0; i < 80; i++) if (M[A('cqH') + i] !== wall(i - 40)) took.push(i - 40);
  return took.length ? `${took[0]}..${took[took.length - 1]}` : 'none';
};
const far = () => 16, near = () => 200, none = () => 0;
const cases = [
  ['inside the span', 548, 0, -40, 40, far, '-40..39'],
  ['across the left span edge, walls far beside it (the user\'s demon)', 548, 430, 18, 40, far, '-15..39'],
  ['across the left span edge, walls NEAR beside it', 548, 430, 18, 40, x => x < 18 ? near() : far(), '18..39'],
  ['across the left span edge, nothing taken outside the span', 548, 430, 18, 40, x => x < 18 ? none() : far(), '18..39'],
  ['across the right span edge, walls far beside it', 548, -430, -40, -18, far, '-40..14'],
  ['entirely beside the span, walls far', 548, -700, 0, 40, far, '-40..-6'],
  ['entirely beside the span, nothing taken', 548, -700, 0, 40, none, 'none'],
  ['very close (W 255), centre', 200, 0, -40, 40, far, '-40..39'],
  ['very close, left of centre (leftX below -128)', 200, -80, -40, 40, far, '-40..39'],
  ['far away, behind the walls', 4000, 100, -40, 40, far, 'none'],
];
let bad = 0;
for (const [name, vy, vx, xl, xr, wall, want] of cases) { const got = run(vy, vx, xl, xr, wall); if (got !== want) { bad++; console.log(`  FAIL: ${name}: ${got}, wanted ${want}`); } }
console.log(`${bad ? 'FAIL' : 'PASS'}: ${cases.length} cases of an object's columns against the span and the walls beside it, ${bad} wrong`);
process.exit(bad ? 1 : 0);
