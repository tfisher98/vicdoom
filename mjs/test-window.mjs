// test-window.mjs <d64> <imgDir> -- the windows' rules of the test level (a TESTLEVEL=1 build), on the headless machine:
//  1. the player who walks east from the spawn into the window (forward held, god mode) is stopped by its face: he never gets past x = 0, never into the windowsill's sector;
//  2. a monster's step (_try_move, an imp) across the face edge is blocked ($ff), one in the open room is not;
//  3. a fireball's step (the imp's shot, type 25) across the face edge goes through: the windowsill's sector; the wall beside the window still stops it.
import { runScenarioFast } from './tools/scenfast.mjs';
import { SCENARIOS } from './tests/scenarios.mjs';
const [d64, img] = process.argv.slice(2);
let bad = 0; const msgs = [], fail = s => { bad++; if (msgs.length < 6) msgs.push(s); };
// 1. the walk
{
  const sc = { ...SCENARIOS.level1, name: 'window-walk', hits: 700, events: [...SCENARIOS.level1.events, { at: 301, poke: { _godMode: 1, _health: 100 } }], holds: [{ from: 330, to: 690, poke: { keys: 0x08 } }], checkpoints: [] };
  let maxX = -99, sector = 0;
  const setup = m => { const o = m.step.bind(m), A = n => m.addr(n); m.step = () => { if (m.cpu.pc === A('_readInput')) { const v = m.m0[A('_playerx')] | m.m0[A('_playerx') + 1] << 8; maxX = Math.max(maxX, (v << 16 >> 16) / 256); if (m.m0[A('_playerSector')] !== 0) sector = m.m0[A('_playerSector')]; } return o(); }; };
  await runScenarioFast(d64, img, sc, { setup });
  if (maxX < -1.5) fail(`the player never reached the window (his largest x was ${maxX.toFixed(2)}): the walk did not test anything`);
  if (maxX > 0.1) fail(`the player walked through the window: his largest x was ${maxX.toFixed(2)}`);
  if (sector) fail(`the player's sector became ${sector}`);
}
// 2, 3. an object's step
{
  const r = await runScenarioFast(d64, img, { ...SCENARIOS.level1, name: 'window-step', hits: 320, checkpoints: [] });
  const m = r.machine, M = m.m0, A = n => m.addr(n), c = m.cpu;
  const OBJ = 0, IDX = A('_objIndex'), TRY = A('_try_move'), ARG = A('_try_move_args');
  const call = (a, x) => { const i0 = c.i, t2 = m.t2on; c.i = 1; m.t2on = false; c.push(0xff); c.push(0xf9); c.a = a; c.x = x; c.pc = TRY; for (let k = 0; k < 2e5 && c.pc !== 0xfffa; k++) m.step(); const out = c.a; c.i = i0; m.t2on = t2; return out; };
  const place = (type, x, y, sec) => { M[A('objType') + OBJ] = type; const fx = Math.round(x * 256), fy = Math.round(y * 256); M[A('objXlo') + OBJ] = fx & 255; M[A('objXhi') + OBJ] = (fx >> 8) & 255; M[A('objYlo') + OBJ] = fy & 255; M[A('objYhi') + OBJ] = (fy >> 8) & 255; M[A('objSec') + OBJ] = sec; M[IDX] = OBJ; };
  const step = (dx, dy) => { const fx = Math.round(dx * 256), fy = Math.round(dy * 256); M[ARG + 2] = fx & 255; M[ARG + 3] = (fx >> 8) & 255; return call(fy & 255, (fy >> 8) & 255); };
  for (const y of [-2, -1, 0, 1, 2]) {      // (a portal's outer unit at each end is wall for a step, as for a door)
    place(1, -0.5, y, 0); const imp = step(1.2, 0); if (imp !== 0xff) fail(`an imp at (-0.5,${y}) stepping east across the face got ${imp} (blocked = 255)`);
    place(25, -0.5, y, 0); const fb = step(1.2, 0); if (fb !== 2) fail(`a fireball at (-0.5,${y}) stepping east across the face got ${fb} (the windowsill = 2)`);
  }
  place(1, -8, 0, 0); const free = step(1, 0); if (free !== 0) fail(`an imp in the open room stepping 1 east got ${free} (its own sector = 0)`);
  place(25, -0.5, -8, 0); const fw = step(1.2, 0); if (fw !== 0xff) fail(`a fireball stepping into the wall beside the window got ${fw} (blocked = 255)`);
}
console.log(bad ? `FAIL: ${bad}: ${msgs.join(' | ')}` : "PASS: the player walking into the window is stopped, an imp's step across it is blocked, a fireball's goes through, the wall beside it blocks both");
process.exit(bad ? 1 : 0);
