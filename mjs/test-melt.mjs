// test-melt.mjs <d64> <imgDir> -- meltScreen on the HALFRES view (the headless machine): after a level 1 frame is shown, the columns of the shown buffer run down the 40 bands: every column is its old cells moved down by k bands,
// the top k empty. A level won (health > 0) melts for 180 frames and returns; a death (health 0) melts until RETURN is read.
import { runScenarioFast } from './tools/scenfast.mjs';
import { SCENARIOS } from './tests/scenarios.mjs';
import { BAND_PAGE } from './generators/charhalf.mjs';
const [d64, img] = process.argv.slice(2);
if (process.env.HALFRES !== '1') { console.log('PASS: (not a HALFRES build: the melt of the other views is the original\'s or none)'); process.exit(0); }
let bad = 0;
for (const health of [100, 0]) {
  const r = await runScenarioFast(d64, img, { ...SCENARIOS.level1, name: 'melt', hits: 440, checkpoints: [] });
  const m = r.machine, A = n => m.addr(n), show = m.m0[A('cqShow')];
  const cells = () => Array.from({ length: 40 }, (_, c) => Array.from({ length: 40 }, (_, j) => m.m1[BAND_PAGE[j] + show + c]));      // [column][band]
  const before = cells();
  let frames = 0, reads = 0;
  m.hooks[A('_waitForRaster')] = () => { frames++; };
  m.hooks[A('_readInput')] = () => { if (health === 0 && ++reads >= 300) m.poke('ctrlKeys', 1); };
  const cpu = m.cpu; cpu.push(0xff); cpu.push(0xf9); cpu.a = health; cpu.pc = A('_meltScreen');
  const t0 = cpu.cycles; let n = 0;
  while (cpu.pc !== 0xfffa && n++ < 4e7) m.step();
  const after = cells(); let ks = 0;
  for (let c = 0; c < 40; c++) {
    let ok = -1; for (let k = 0; k <= 40 && ok < 0; k++) if (after[c].every((v, j) => v === (j < k ? 0 : before[c][j - k]))) ok = k;
    if (ok < 0) { bad++; console.log(`health ${health}: column ${c} is not its old cells moved down`); } else ks += ok;
  }
  const nz = c => c.flat().filter(v => v !== 0).length, ret = cpu.pc === 0xfffa, cyc = cpu.cycles - t0;
  console.log(`health ${health}: ${ret ? 'returned' : 'DID NOT RETURN'} after ${frames} frames (${(cyc / 1e6).toFixed(1)}M cycles), ${nz(before)} cells of the view were not empty, ${nz(after)} are`);
  if (!ret || nz(after) > nz(before) / 5 || (health > 0 && frames !== 180) || (health === 0 && frames < 300)) bad++;
}
console.log(`${bad ? 'FAIL' : 'PASS'}: the HALFRES melt`);
process.exit(bad ? 1 : 0);
