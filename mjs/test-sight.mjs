// test-sight.mjs <d64> <imgDir> -- P_CheckSight (p_enemy.asm, with charhalf.asm's cqCheckNear) on the headless machine, level 1, against a model made from the level's own data:
//   true when the actor is in the player's sector, or was drawn this frame (MF_WASSEENTHISFRAME); else, when it is close (timeout < 10 and distance < 10, or distance < 3), only if an edge of its sector leads to the
//   player's sector and is not a closed door (edgeTex type bits $40, doorStatus low nibble not 0); false otherwise. Every pair of sectors, the doors shut and open, the combinations of timeout, distance and flag.
import { runScenarioFast } from './tools/scenfast.mjs';
import { SCENARIOS } from './tests/scenarios.mjs';
const [d64, img] = process.argv.slice(2);
const r = await runScenarioFast(d64, img, { ...SCENARIOS.level1, name: 'sight', hits: 440, checkpoints: [] });
const m = r.machine, A = n => m.addr(n), M = m.m0;
const call = (pc, a = 0) => { const c = m.cpu; c.push(0xff); c.push(0xf9); c.a = a; c.x = 0; c.pc = pc; for (let i = 0; i < 1e5 && c.pc !== 0xfffa; i++) m.step(); if (c.pc !== 0xfffa) throw new Error('no return from $' + pc.toString(16)); return c.a; };
const b = a => M[a];
const sectors = []; for (let s = 0; s < 64; s++) if (b(A('secNumVerts') + s) > 0) sectors.push(s);
const slots = s => { const n = b(A('secNumVerts') + s), base = b(A('secBaseLo') + s) | b(A('secBaseHi') + s) << 8; return Array.from({ length: n }, (_, i) => [b(A('slotOther') + base + i), b(A('slotEdge') + base + i)]); };
const doors = new Set(); for (const s of sectors) for (const [, e] of slots(s)) if ((b(A('edgeTex') + e) & 0xc0) === 0x40) doors.add(e);
const obj = 0, mob = 3;      // any object slot and mobj slot: the routine reads objSec[_objIndex], mobjFlags[mobjIndex], mobjTimeout[mobjIndex], _distanceFromPlayer, _playerSector
let cases = 0, bad = 0, yes = 0, claws = 0;
const fail = s => { bad++; if (bad < 8) console.log('  FAIL:', s); };
const model = (a, p, flags, timeout, dist, closed) => {
  if (a === p) return 1; if (flags & 4) return 1;
  if (!((timeout < 10 && dist < 10) || dist < 3)) return 0;
  return slots(a).some(([o, e]) => o === p && !(((b(A('edgeTex') + e) & 0xc0) === 0x40) && closed)) ? 1 : 0;
};
for (const closed of [1, 0]) {
  for (const e of doors) M[A('doorStatus') + e] = closed ? 1 : 0;
  for (const a of sectors) for (const p of sectors) for (const [flags, timeout, dist] of [[0, 0, 2], [0, 0, 5], [0, 50, 2], [0, 50, 5], [0, 9, 9], [0, 10, 9], [0, 0, 10], [4, 50, 30]]) {
    M[A('objSec') + obj] = a; M[A('_objIndex')] = obj; M[A('mobjIndex')] = mob; M[A('mobjFlags') + mob] = flags; M[A('mobjTimeout') + mob] = timeout; M[A('_distanceFromPlayer')] = dist; M[A('_playerSector')] = p;
    const got = call(A('_P_CheckSight')), want = model(a, p, flags, timeout, dist, closed); cases++; if (want) yes++;
    if (got !== want) fail(`sector ${a}, player in ${p}, flags ${flags}, timeout ${timeout}, distance ${dist}, doors ${closed ? 'shut' : 'open'}: ${got}, wanted ${want}`);
    if (!want && dist < 4 && a !== p && !(flags & 4)) claws++;
  }
}
console.log(`${bad ? 'FAIL' : 'PASS'}: ${cases} cases over ${sectors.length} sectors and ${doors.size} doors (${yes} sight, ${claws} that would have been in melee range without the rule), ${bad} wrong`);
process.exit(bad ? 1 : 0);
