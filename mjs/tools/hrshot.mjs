// hrshot.mjs <d64> <imgDir> <hit> <out.png> -- play level 1 to frame <hit> and save what VICE shows (the monitor's `screenshot`)
import { resolve } from 'path';
import { existsSync } from 'fs';
import { runScenario } from './scenario.mjs';
import { SCENARIOS } from '../tests/scenarios.mjs';
const [d64, img, hit, out] = process.argv.slice(2);
const sc = { ...SCENARIOS.level1, name: 'hrshot', hits: +hit + 1, checkpoints: [] };
process.env.VICE_EXTRA = `-exitscreenshotvicii ${resolve(out).split(String.fromCharCode(92)).join('/')}`;
try { await runScenario(d64, img, sc, { onHit: async (h, mon) => { if (h === +hit) { try { await mon.cmd('quit', 20000); } catch {} throw new Error('quit'); } } }); } catch (e) { if (e.message !== 'quit') throw e; }
await new Promise(r => setTimeout(r, 1500));
console.log(existsSync(out) ? `saved ${out}` : 'NO screenshot');
