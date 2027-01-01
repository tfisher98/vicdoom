// test-pickups.mjs <d64> <imgDir> -- checkForPickups against the rules of src/vicdoom.c, on the headless machine (tools/machine.mjs): level 1 is played to a frame, then 4000 cases
// (an object of every type in the player's sector or in a sector across one of its edges (a door open or closed), near the player or not, with armor, shells, bullets, health, weapons and the random draw varied) are run through the routine itself, and what it did to the
// player's numbers, the weapons, the key cards, the object, the HUD and the message is compared with a model written from the C.
import { runScenarioFast } from './tools/scenfast.mjs';
import { SCENARIOS } from './tests/scenarios.mjs';
const [d64, img] = process.argv.slice(2);
const r = await runScenarioFast(d64, img, { ...SCENARIOS.level1, name: 'pickups', hits: 440, checkpoints: [] });
const m = r.machine, A = n => m.addr(n), M = m.m0;
const w16 = (a, v) => { M[a] = v & 255; M[a + 1] = v >> 8 & 255; }, r16 = a => M[a] | M[a + 1] << 8;
const s8 = v => (v << 24) >> 24;
const NAMES = ['armor', 'combatArmor', 'shells', 'bullets', 'health', 'weapon', 'keyCard', 'numItemsGot'];
const addr = { armor: A('_armor'), combatArmor: A('_combatArmor'), shells: A('_shells'), bullets: A('_bullets'), health: A('_health'), weapon: A('_weapon'), keyCard: A('keyCard'), numItemsGot: A('_numItemsGot') };
const W = A('_weapons'), isPickup = t => M[A('isPickup') + t] !== 0;
const psec = M[A('_playerSector')], O = 3, NSEC = 64;                              // the object: number 3, the only one in any sector's list
const nv = M[A('secNumVerts') + psec], base = M[A('secBaseLo') + psec] | M[A('secBaseHi') + psec] << 8;
const edges = Array.from({ length: nv }, (_, i) => ({ other: M[A('slotOther') + base + i], edge: M[A('slotEdge') + base + i] })).filter(e => e.other !== 0xff);
const call = (pc, a, x = 0) => { const c = m.cpu; c.push(0xff); c.push(0xf9); c.a = a ?? 0; c.x = x; c.pc = pc; for (let i = 0; i < 2e6 && c.pc !== 0xfffa; i++) m.step(); if (c.pc !== 0xfffa) throw new Error('no return from $' + pc.toString(16)); };
// the model, from the C
function model(s, type, near, rnd, reach) {
  const o = { ...s, weapons: [...s.weapons], objType: type, removed: false, hud: 0, msg: null };
  if (!isPickup(type) || !near || !reach) return o;
  let pick = type, remove = 1;
  if (type === 20) { o.objType = 19; remove = 0; pick = 7; }
  else if ((type === 17 && s.weapons[3]) || (type === 18 && s.weapons[4])) pick = 7;
  let got = true;
  switch (pick) {
    case 5: if (o.armor >= 100) got = false; else { o.armor = 100; o.combatArmor = 0; } break;
    case 6: if (o.armor >= 200) got = false; else { o.armor = 200; o.combatArmor = 1; } break;
    case 7:
      if (o.weapons[3] && o.shells < 50 && (rnd & 64)) o.shells = Math.min(50, o.shells + 4);
      else if (o.bullets < 99) o.bullets = Math.min(99, o.bullets + 10);
      else got = false; break;
    case 8: if (s8(o.health) >= 100) got = false; else o.health = Math.min(100, s8(o.health) + 25) & 255; break;
    case 9: o.keyCard |= 2; break; case 10: o.keyCard |= 4; break; case 11: o.keyCard |= 8; break;
    case 16: o.weapons[1] = 1; o.weapon = 1; break; case 17: o.weapons[3] = 1; o.weapon = 3; break; case 18: o.weapons[4] = 1; o.weapon = 4; break;
    default: got = false;
  }
  if (!got) return o;
  o.hud = 1; o.msg = pick;
  if (remove) { o.removed = true; o.numItemsGot = (o.numItemsGot + 1) & 255; }
  return o;
}
let seed = 987654321; const rnd = n => { seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff; return (seed >> 8) % n; };
const pick = a => a[rnd(a.length)];
let bad = 0, cases = 0, picked = 0;
const NEAR = [[0, 0], [100, -60], [-200, 150]], FAR = [[1500, 0], [0, -2500], [3000, 3000]];
for (let k = 0; k < 4000; k++) {
  const type = rnd(27), near = rnd(4) > 0, d = pick(near ? NEAR : FAR), rv = pick([0, 64, 255, 63]);
  const s = { armor: pick([0, 50, 99, 100, 150, 199, 200, 255]), combatArmor: rnd(2), shells: pick([0, 20, 46, 49, 50]), bullets: pick([0, 50, 89, 90, 98, 99]), health: pick([1, 50, 75, 76, 99, 100, 150]),
    weapon: pick([0, 2]), keyCard: pick([1, 3, 15]), numItemsGot: pick([0, 7, 255]), weapons: [1, rnd(2), 1, rnd(2), rnd(2)] };
  // the state
  for (const n of NAMES) M[addr[n]] = s[n]; M.set(s.weapons, W);
  // where he is: in his own sector, or in the one across an edge whose door is open or (now and then) closed
  const across = edges.length && rnd(3) === 0 ? pick(edges) : null, closed = across && rnd(3) === 0, sec = across ? across.other : psec;
  if (across) M[A('doorStatus') + across.edge] = closed ? 1 : 0;
  for (let q = 0; q < NSEC; q++) M[A('sectorFirstObj') + q] = 0xff;
  M[A('sectorFirstObj') + sec] = O; M[A('sectorNextObj') + O] = 0xff;
  M[A('objType') + O] = type; M[A('objSec') + O] = sec;
  M[A('objXlo') + O] = (r16(A('_playerx')) + d[0]) & 255; M[A('objXhi') + O] = ((r16(A('_playerx')) + d[0]) >> 8) & 255;
  M[A('objYlo') + O] = (r16(A('_playery')) + d[1]) & 255; M[A('objYhi') + O] = ((r16(A('_playery')) + d[1]) >> 8) & 255;
  // the real distance rule: the routine's own P_ApproxDistance of the difference (< 3), asked first
  const dx = (M[A('objXlo') + O] | M[A('objXhi') + O] << 8) - r16(A('_playerx')), dy = (M[A('objYlo') + O] | M[A('objYhi') + O] << 8) - r16(A('_playery'));
  M[A('tmp1')] = dx & 255; M[A('tmp2')] = dx >> 8 & 255; M[A('tmp3')] = dy & 255; M[A('tmp4')] = dy >> 8 & 255;      /* (by name: tmp1 and tmp2 are not neighbours when they float) */ call(A('_P_ApproxDistance')); const isNear = m.cpu.a < 3;
  for (const n of NAMES) M[addr[n]] = s[n]; M.set(s.weapons, W); M[A('objType') + O] = type; M[A('objSec') + O] = sec;
  // the hooks: the random draw, the HUD calls, the message
  let hud = 0, msgs = []; const hooks = [];
  const hook = (n, f) => { const a = A(n); hooks.push(a); m.hooks[a] = f; };
  hook('_P_Random', () => { m.cpu.a = rv; m.cpu.nz(rv); m.rts(); });
  for (const n of ['_drawHudAmmo', '_drawHudHealth', '_drawHudArmor', '_preparePickupMessage']) hook(n, () => { if (n === '_drawHudAmmo') hud++; m.rts(); });
  hook('_printCentered', () => { msgs.push(m.cpu.a | m.cpu.x << 8); m.rts(); });
  call(A('_checkForPickups'));
  for (const a of hooks) m.hooks[a] = undefined;
  const e = model(s, type, isNear, rv, !closed), got = { armor: M[addr.armor], combatArmor: M[addr.combatArmor], shells: M[addr.shells], bullets: M[addr.bullets], health: M[addr.health], weapon: M[addr.weapon], keyCard: M[addr.keyCard], numItemsGot: M[addr.numItemsGot],
    weapons: Array.from(M.subarray(W, W + 5)), objType: M[A('objType') + O], removed: M[A('objSec') + O] === 0xff, hud, msgs };
  const name = e.msg === null ? null : r16(A('_pickupNames') + 2 * (e.msg - 5));
  let ok = NAMES.every(n => e[n] === got[n]) && e.weapons.every((v, i) => v === got.weapons[i]) && e.objType === got.objType && e.removed === got.removed && e.hud === got.hud && got.msgs.length === (e.msg === null ? 0 : 2);
  if (ok && e.msg !== null) ok = got.msgs[1] === name;
  cases++; if (e.msg !== null) picked++;
  if (!ok) { bad++; if (bad <= 8) console.log(`case ${k}: type ${type} near ${isNear} rnd ${rv} state ${JSON.stringify(s)}\n   want ${JSON.stringify({ ...e, msg: e.msg })}\n   got  ${JSON.stringify(got)} name ${name}`); }
}
console.log(`${bad ? 'FAIL' : 'PASS'}: ${cases} cases (${picked} picked something up), ${bad} differ from the model`);
process.exit(bad ? 1 : 0);
