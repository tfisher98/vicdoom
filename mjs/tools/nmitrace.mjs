// nmitrace.mjs <d64> <imgDir> [frames] (PAL=1 for -pal): level 1 after the first 7800 stops: every entry of cqNmi is a stop (x128): the line and cycle of its first instruction, by line and overall (the window is 30-41, see README)
import { runScenario } from './scenario.mjs';
import { SCENARIOS } from '../tests/scenarios.mjs';
const [d64, img, frames = '6'] = process.argv.slice(2);
const sc = { ...SCENARIOS.level1, name: 'nmitrace', hits: 400 + +frames, checkpoints: [], maxEarly: 100000 };
process.env.SCREPLY = process.env.SCREPLY ?? '60000';
let on = false, calls = 0, hitsOn = 0, raw = 0;
const by = new Map(), all = new Map();
await runScenario(d64, img, sc, {
  setup: async (mon, addr) => { await mon.cmd(`break ${addr('cqNmi').toString(16)}`); },
  onEarly: async (o, mon) => {
    calls++; if (calls < 7800) return; hitsOn++;
    if (raw++ < 2) console.log('raw:', JSON.stringify(o).slice(0, 400));
    const m = /\(Stop on\s+exec [0-9a-f]+\)\s+(\d+)\/\$[0-9a-f]+,\s+(\d+)\//.exec(o); if (!m) return;
    const lin = +m[1], cyc = +m[2];
    const e = by.get(lin) ?? { n: 0, h: {} }; e.n++; e.h[cyc] = (e.h[cyc] ?? 0) + 1; by.set(lin, e);
  },
  onHit: async (h) => { if (h === 400) on = true; },
});
for (const [lin, e] of [...by].sort((a, b) => a[0] - b[0])) console.log(`line ${lin}: ${e.n} NMIs`, Object.entries(e.h).sort((a, b) => a[0] - b[0]).map(([c, n]) => `${c}x${n}`).join(' '));
console.log('cycles overall:', [...all].sort((a, b) => a[0] - b[0]).map(([c, n]) => `${c}x${n}`).join(' '), '| stops', calls, 'after on', hitsOn);
