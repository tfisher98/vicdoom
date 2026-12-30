// test-objlists.mjs <d64> <imgDir> -- the objects' sector lists (mapAsm.asm: moveObjectToSector, takeObjectOut, the lists sectorFirstObj / sectorNextObj / sectorPrevObj) on the headless machine:
// 6000 random moves and removals (also of the objects that are out of the world) of the objects of level 1 are run through the routines and, after each, the lists (walked from the first object of every sector) and objSec are compared with a model.
import { runScenarioFast } from './tools/scenfast.mjs';
import { SCENARIOS } from './tests/scenarios.mjs';
const [d64, img] = process.argv.slice(2);
const r = await runScenarioFast(d64, img, { ...SCENARIOS.level1, name: 'objlists', hits: 440, checkpoints: [] });
const m = r.machine, A = n => m.addr(n), M = m.m0;
const NSEC = 64, NOBJ = M[A('numObj')];
const call = (pc, a, x = 0) => { const c = m.cpu; c.push(0xff); c.push(0xf9); c.a = a; c.x = x; c.pc = pc; for (let i = 0; i < 1e5 && c.pc !== 0xfffa; i++) m.step(); if (c.pc !== 0xfffa) throw new Error('no return'); };
// the model: sector of each object, from the game's own lists first
const sector = Array.from({ length: NOBJ }, (_, o) => M[A('objSec') + o]);
const walk = s => { const l = []; for (let o = M[A('sectorFirstObj') + s], n = 0; o !== 0xff && n < 100; o = M[A('sectorNextObj') + o], n++) l.push(o); return l; };
const check = () => {
  for (let s = 0; s < NSEC; s++) {
    const got = walk(s).sort((a, b) => a - b), want = sector.map((v, o) => v === s ? o : -1).filter(o => o >= 0);
    if (got.join() !== want.join()) return `sector ${s}: list ${got} want ${want}`;
    // the back links: prev of each is the one before it in the walk
    const w = walk(s); for (let i = 0; i < w.length; i++) if (M[A('sectorPrevObj') + w[i]] !== (i ? w[i - 1] : 0xff)) return `sector ${s}: prev of ${w[i]}`;
  }
  for (let o = 0; o < NOBJ; o++) if (M[A('objSec') + o] !== sector[o]) return `objSec of ${o}: ${M[A('objSec') + o]} want ${sector[o]}`;
  return null;
};
let bad = check(), n = 0, ops = 0; if (bad) console.log('start:', bad);
let seed = 4242; const rnd = k => { seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff; return (seed >> 8) % k; };
for (; n < 6000 && !bad; n++) {
  const o = rnd(NOBJ);
  ops++;
  // an object that is out of the world (objSec = $ff) is moved again (the missile slot at the next shot) and, as a mistake the game could make, taken out again: its prev / next pointers are stale then,
  // and applying them damaged the lists (an object in two lists, a list that loops: the renderer's walk of a sector's objects never ended)
  if (rnd(60) === 0) { call(A("takeObjectOut"), o); sector[o] = 0xff; }
  else { const s = rnd(90) === 0 ? 0xff : rnd(NSEC); call(A('moveObjectToSector'), s, o); sector[o] = s; }
  bad = check(); if (bad) console.log(`after ${n} operations (object ${o}):`, bad);
}
console.log(`${bad ? 'FAIL' : 'PASS'}: ${ops} moves and removals of ${NOBJ} objects, the sector lists and objSec ${bad ? 'differ from the model' : 'equal the model after every one'}`);
process.exit(bad ? 1 : 0);
