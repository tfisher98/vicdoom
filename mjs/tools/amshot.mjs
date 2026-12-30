// amshot.mjs <d64> <imgDir> <hit> <out.png> [keys] -- play level 1 to frame 500, press the automap key (CTRL), and save what VICE shows at the frame <hit> (the automap's loop counts frames too:
// readInput is called once per update). AM_EXIT=<hit>: press CTRL again there (back to the 3D view). [keys]: the move keys held from 515 to <hit> (a number: W = 8 forward, 2 = A left, 4 = D right, 1 = S back, $40 = fire = zoom 2, $80 = use = zoom 1)
import { resolve } from 'path';
import { existsSync } from 'fs';
import { runScenario } from './scenario.mjs';
import { SCENARIOS } from '../tests/scenarios.mjs';
const [d64, img, hit, out, keys] = process.argv.slice(2);
const CTRL = 0x40;
const sc = {
  ...SCENARIOS.level1, name: 'amshot', hits: +hit + 1, checkpoints: [],
  events: [...SCENARIOS.level1.events, { at: 500, poke: { ctrlKeys: CTRL } }, { at: 505, poke: { ctrlKeys: 0 } }, ...(process.env.AM_EXIT ? [...[0, 1, 2, 3, 4, 5].map(i => ({ at: +process.env.AM_EXIT + i, poke: { ctrlKeys: CTRL, storedCtrlKeys: CTRL } })), ...[6, 7, 8, 9].map(i => ({ at: +process.env.AM_EXIT + i, poke: { ctrlKeys: 0, storedCtrlKeys: 0 } }))] : [])],
  holds: [...SCENARIOS.level1.holds.filter(h => h.to < 500), ...(keys ? [{ from: 515, to: +hit, poke: { keys: +keys } }] : [])],
};
process.env.VICE_EXTRA = `-exitscreenshotvicii ${resolve(out).split(String.fromCharCode(92)).join('/')}`;
try { await runScenario(d64, img, sc, { onHit: async (h, mon) => { if (h === +hit) { try { await mon.cmd('quit', 20000); } catch {} throw new Error('quit'); } } }); } catch (e) { if (e.message !== 'quit') throw e; }
await new Promise(r => setTimeout(r, 1500));
console.log(existsSync(out) ? `saved ${out}` : 'NO screenshot');
