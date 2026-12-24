// bigshot.mjs <d64> <imgDir> <outPrefix> [hit,hit,...] -- play level 1 in x128 (the `level1` walk), capture the whole memory at the given game-loop hits and render each as a PNG
// (tools/vicshot.mjs). One VICE. For looking at what a build draws: the view window, the HUD around it.
import { writeFileSync } from 'fs';
import { execFileSync } from 'child_process';
import { runScenario } from './scenario.mjs';
import { SCENARIOS } from '../tests/scenarios.mjs';
const [d64, img, prefix, hitsArg = '420,520,560,640'] = process.argv.slice(2);
const hits = hitsArg.split(',').map(Number);
const sc = { ...SCENARIOS.level1, name: 'bigshot', hits: Math.max(...hits) + 2, checkpoints: hits, extraMem: [[0, 0x10000]] };
const r = await runScenario(d64, img, sc);
for (const h of hits) {
  const mem = Uint8Array.from(r.checkpoints[h]?.mem_0 ?? []);
  if (mem.length !== 65536) { console.log('hit', h, 'no 64K'); continue; }
  writeFileSync(`${prefix}-${h}.bin`, mem);
  execFileSync(process.execPath, [new URL('./vicshot.mjs', import.meta.url).pathname.replace(/^\/(\w:)/, '$1'), `${prefix}-${h}.bin`, `${prefix}-${h}.png`, '3'], { stdio: 'inherit' });
}
