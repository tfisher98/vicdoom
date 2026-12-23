// test-colcheck.mjs <d64> <imgDir> -- play level 1 in x128, capture the whole memory every 10 frames, replay each state's next frame in the emulator and count the drawColumn
// calls that draw the wrong number of rows (the same-height cache bug). One VICE; prints the count per build.
import { readFileSync } from 'fs';
import { runScenario } from './tools/scenario.mjs';
import { colcheck } from './tools/colcheck.mjs';
import { SCENARIOS } from './tests/scenarios.mjs';
const [d64, img] = process.argv.slice(2);
const S = JSON.parse(readFileSync(`${img}/syms.json`, 'utf8'));
const r = await runScenario(d64, img, SCENARIOS.colwalk);
let frames = 0, badFrames = 0, badCols = 0; const ex = [];
for (const hit of Object.keys(r.checkpoints).map(Number).sort((a, b) => a - b)) {
  const mem = Uint8Array.from(r.checkpoints[hit].mem_0 ?? []); if (mem.length !== 65536) { console.log('hit', hit, 'no 64K'); continue; }
  const c = colcheck(mem, S); frames++; if (c.bad.length) { badFrames++; badCols += c.bad.length; if (ex.length < 3) ex.push(`hit ${hit}: ${c.bad.map(b => `x=${b.curX + 16} h=${b.h} rows=${b.rows}/${b.want}`).join(', ')}`); }
}
console.log(`${d64.split(/[\/]/).pop()}: ${frames} frames replayed, ${badFrames} frames with columns drawn at the wrong height (${badCols} columns)`);
for (const e of ex) console.log('   ' + e);
