// test-switch.mjs <d64> <imgDir> -- a switch is lit (white) while the door it works is open, the end-of-level switch once it is pressed (HALFRES: hsSwitch in asm/hrwalls.asm marks the pairs of its columns, cqSwApply in
// asm/charhalf.asm gives them the colour after the pass), on the headless machine: level 1 at a frame, then for every switch edge of it: the columns 10..19 are given the switch's texture page and a height, the others another page;
//   the door shut (or the level not ended): nothing is marked; the door open (or _endLevel set): exactly the pairs 5..9 are, cqSwApply sets their cells of the buffer drawn to white (9), and the marks are gone.
import { runScenarioFast } from './tools/scenfast.mjs';
import { SCENARIOS } from './tests/scenarios.mjs';
const [d64, img] = process.argv.slice(2);
const r = await runScenarioFast(d64, img, { ...SCENARIOS.level1, name: 'switch', hits: 440, checkpoints: [] });
const m = r.machine, A = n => m.addr(n), M = m.m0;
const call = (pc, a = 0, x = 0) => { const c = m.cpu; c.push(0xff); c.push(0xf9); c.a = a; c.x = x; c.pc = pc; for (let i = 0; i < 1e6 && c.pc !== 0xfffa; i++) m.step(); if (c.pc !== 0xfffa) throw new Error('no return'); };
const NE = M[A('numEdges')], swPage = M[A('cqTexPage') + 5];
const switches = []; for (let e = 0; e < NE; e++) if ((M[A('edgeTex') + e] & 0xc0) === 0xc0) switches.push(e);
if (!switches.length) throw new Error('no switch in level 1');
let cases = 0, bad = 0; const fail = s => { bad++; if (bad < 8) console.log('  FAIL:', s); };
const marks = () => Array.from({ length: 40 }, (_, p) => M[A('cqSwM') + p] ? p : -1).filter(p => p >= 0).join(',');
const prep = e => {
  M[A('hsG')] = e; M[A('dwCL')] = 10; M[A('dwCR')] = 20; M[A('dwPage')] = swPage; M.fill(0, A('cqSwM'), A('cqSwM') + 40); M[A('cqSwAny')] = 0;
  for (let x = 0; x < 80; x++) { const sw = x >= 10 && x < 20; M[A('cqH') + x] = 12; M[A('cqPHI') + x] = (sw ? swPage : M[A('cqTexPage') + 14]) + 1; }
};
for (const e of switches) {
  const prop = (M[A('edgeTex') + e] & 0x38) >> 3, door = prop === 3 ? e - 1 : e + 1, save = M[A('doorStatus') + door], saveEnd = M[A('_endLevel')];
  // not pressed / door shut
  M[A('_endLevel')] = 0; M[A('doorStatus') + door] = 1; prep(e); call(A('hsSwitch')); cases++; if (marks() !== '') fail(`switch ${e} (prop ${prop}): marked ${marks()} with the door shut`);
  // pressed / door open
  M[A('_endLevel')] = 1; M[A('doorStatus') + door] = 0; prep(e); call(A('hsSwitch')); cases++;
  if (marks() !== '5,6,7,8,9') fail(`switch ${e} (prop ${prop}): marked ${marks()} with the door open / the level ended`);
  // another texture's page in the middle of it: not marked
  prep(e); M[A('cqPHI') + 14] = M[A('cqPHI') + 15] = M[A('cqTexPage') + 14] + 1; call(A('hsSwitch')); cases++;
  if (marks() !== '5,6,8,9') fail(`switch ${e}: pair 7 holds another texture's columns and was marked: ${marks()}`);
  // the cells
  m.col.fill(5); M[A('cqBack')] = 40; prep(e); call(A('hsSwitch')); call(A('cqSwApply')); cases++;
  const cells = Array.from({ length: 80 }, (_, q) => m.col[q]); const lit = cells.map((v, q) => v === 9 ? q : -1).filter(q => q >= 0).join(',');
  if (lit !== '45,46,47,48,49' || cells.filter(v => v !== 9 && v !== 5).length || marks() !== '' || M[A('cqSwAny')]) fail(`switch ${e}: the cells ${lit}, marks ${marks()}, any ${M[A('cqSwAny')]}`);
  M[A('doorStatus') + door] = save; M[A('_endLevel')] = saveEnd; M[A('cqBack')] = 0;
}
console.log(`${bad ? 'FAIL' : 'PASS'}: ${switches.length} switches, ${cases} cases (lit only with the door open or the level ended, only the switch's own columns, the marks cleared), ${bad} wrong`);
process.exit(bad ? 1 : 0);
