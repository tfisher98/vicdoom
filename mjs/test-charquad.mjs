// test-charquad.mjs <frames|levels> <d64> <imgDir> -- what the game-state baselines cannot say about a CHARQUAD=1 build (they are only valid for what is not drawn):
//   frames: level 1, played in x128, with the 64K memory captured at frames 520, 600, 640, 700: at each the 40x24 screen the VIC shows equals what the model (tools/charquad.mjs) makes of the
//           columns the game recorded, and the view is not empty (some column has a wall)
//   levels: the level change path (scenario `levels`: the end-of-level summary, the disk loads of levels 2-9 and their music) runs to its end -- it hung once, when the screen buffers sat on the
//           KERNAL's variables ($0a00). The state of that run is not compared: the summary's waits are timed by the IRQ, the frames in them are not the original's.
// One VICE per run; test-all runs the two modes as separate steps (a second VICE started by the same process after the first one's scenario stalled in one attempt).
import { readFileSync } from 'fs';
import { runScenario } from './tools/scenario.mjs';
import { SCENARIOS } from './tests/scenarios.mjs';
const [mode, d64, img] = process.argv.slice(2);
const fails = [];
if (mode === 'frames') {
  const { verifyDump } = await import('./tools/cqcheck.mjs');
  const S = JSON.parse(readFileSync(`${img}/syms.json`, 'utf8'));
  const cps = [520, 600, 640, 700];
  const r = await runScenario(d64, img, { ...SCENARIOS.level1, name: 'cq1', hits: 702, checkpoints: cps, extraMem: [[0, 0x10000]] });
  for (const hit of cps) {
    const m = Uint8Array.from(r.checkpoints[hit]?.mem_0 ?? []);
    if (m.length !== 65536) { fails.push(`no memory image at frame ${hit}`); continue; }
    const v = await verifyDump(m, S, img);
    console.log(`frame ${hit}: screen $${v.screen.toString(16)}, ${v.bad} of 960 cells differ, ${v.heights.filter(h => h > 0).length} columns with a wall`);
    if (v.bad) fails.push(`frame ${hit}: ${v.bad} cells differ from the model (rows ${v.rows}; pairs ${v.pairs})`);
    if (!v.heights.some(h => h > 0)) fails.push(`frame ${hit}: no wall in the view`);
  }
} else if (mode === 'levels') {
  const lv = SCENARIOS.levels;
  try { await runScenario(d64, img, { ...lv, checkpoints: [] }); console.log(`${lv.hits} frames through the summary screens and the loads of levels 2-9`); }
  catch (e) { fails.push(e.message); }
} else { console.error('usage: test-charquad.mjs frames|levels <d64> <imgDir>'); process.exit(2); }
console.log(fails.length ? 'FAIL ' + fails.join('; ') : 'PASS');
process.exit(fails.length ? 1 : 0);
