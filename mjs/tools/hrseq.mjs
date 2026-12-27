// hrseq.mjs <d64> <imgDir> <from> <count> <outDir> -- play level 1 and save what VICE shows (the monitor's `screenshot`) at every frame from <from> on, <count> of them: s_<frame>.png. For looking for a glitch that is only there some frames
import { resolve } from 'path';
import { mkdirSync, existsSync } from 'fs';
import { runScenario } from './scenario.mjs';
import { SCENARIOS } from '../tests/scenarios.mjs';
const [d64, img, from, count, outDir] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const sc = { ...SCENARIOS.level1, name: 'hrseq', hits: +from + +count, checkpoints: [] };
process.env.SCREPLY = process.env.SCREPLY ?? '60000';
let n = 0;
await runScenario(d64, img, sc, { onHit: async (h, mon) => {
  if (h >= +from && h < +from + +count) { const f = resolve(outDir, `s_${h}.png`).split(String.fromCharCode(92)).join('/'); const r = await mon.cmd(`screenshot "${f}" 2`); if (n++ === 0) console.log('first reply:', JSON.stringify(r).slice(0, 200)); }
} });
console.log('saved', n, existsSync(resolve(outDir, `s_${from}.png`)) ? 'ok' : 'NO FILE');
