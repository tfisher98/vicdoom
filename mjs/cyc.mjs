// cyc.mjs <d64> <imgDir> [scenario] -- emulated cycles per game frame: the CPU clock VICE prints at every _readInput hit, differenced, over a scripted scenario.
// The same scenario drives the same game states in two builds, so the frame-by-frame cycle counts are comparable (the loading frames, which depend on host timing, are skipped).
import { runScenario } from './tools/scenario.mjs';
import { SCENARIOS } from './tests/scenarios.mjs';
const [d64, img, scn = 'level1', from = '430', to = '770'] = process.argv.slice(2);
const sc = { ...SCENARIOS[scn], checkpoints: [] };
const clk = new Map();
await runScenario(d64, img, sc, { onReply: (h, text) => { if (h > 0) { const m = /([0-9]+) *[\r\n]+\(C:/.exec(text); if (m) clk.set(h, +m[1]); } } });
const d = []; for (let h = +from; h < +to; h++) if (clk.has(h) && clk.has(h + 1)) d.push(clk.get(h + 1) - clk.get(h));
d.sort((a, b) => a - b);
const mean = d.reduce((s, x) => s + x, 0) / d.length;
console.log(JSON.stringify({ frames: d.length, mean: Math.round(mean), median: d[d.length >> 1], min: d[0], max: d.at(-1), total: d.reduce((s, x) => s + x, 0) }));
