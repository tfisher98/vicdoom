// bigshot2.mjs <d64> <imgDir> <outPrefix> -- level 1: stand, open the automap (CTRL) at hit 500, leave it (RETURN... CTRL again) at 560; captures at 490, 530, 600
import { writeFileSync } from 'fs';
import { execFileSync } from 'child_process';
import { runScenario } from './scenario.mjs';
import { SCENARIOS } from '../tests/scenarios.mjs';
const [d64, img, prefix] = process.argv.slice(2);
const hits = [490, 515, 545, 600];
const sc = { ...SCENARIOS.level1, name: 'bigshot2', hits: 604, holds: [{ from: 500, to: 504, poke: { ctrlKeys: 0x40, storedCtrlKeys: 0x40 } }, { from: 520, to: 526, poke: { keys: 0x08, storedKeys: 0x08 } }, { from: 560, to: 564, poke: { ctrlKeys: 0x40, storedCtrlKeys: 0x40 } }], checkpoints: hits, extraMem: [[0, 0x10000]] };
const r = await runScenario(d64, img, sc);
for (const h of hits) {
  const mem = Uint8Array.from(r.checkpoints[h]?.mem_0 ?? []);
  if (mem.length !== 65536) { console.log('hit', h, 'no 64K'); continue; }
  writeFileSync(`${prefix}-${h}.bin`, mem);
  execFileSync(process.execPath, [new URL('./vicshot.mjs', import.meta.url).pathname.replace(/^\/(\w:)/, '$1'), `${prefix}-${h}.bin`, `${prefix}-${h}.png`, '3'], { stdio: 'inherit' });
}
