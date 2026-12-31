// irqtrace.mjs <d64> <imgDir> [frames] -- level 1: from frame 400 on, stop at every entry of the IRQ chain (cqIrq47 ... cqIrq251; before the chain: cqIrq) and tabulate the raster line and cycle the handler's first instruction is at (7 cycles of IRQ entry are already
// spent), per IRQ line S; and the sequence of lines (a late or missing IRQ shows as a line that does not follow). The monitor's `r` prints LIN and CYC as the last two numbers
import { runScenario } from './scenario.mjs';
import { SCENARIOS } from '../tests/scenarios.mjs';
const [d64, img, frames = '40'] = process.argv.slice(2);
const sc = { ...SCENARIOS.level1, name: 'irqtrace', hits: 400 + +frames, checkpoints: [], maxEarly: 100000 };
process.env.SCREPLY = process.env.SCREPLY ?? '60000';
let on = false, prev = null, raw = 0, calls = 0, hitsOn = 0;
const by = new Map(), seq = [], bad = [];
const parse = o => { const m = /\.;([0-9a-f]{4})\s.*?(\d+)\s+(\d+)\s*(?:\d+)?\s*$/m.exec(o) ?? null; return m ? { pc: parseInt(m[1], 16), lin: +m[2], cyc: +m[3] } : null; };
const r = await runScenario(d64, img, sc, {
  setup: async (mon, addr) => { const names = ['cqIrq47', 'cqIrq51', 'cqIrq210', 'cqIrq215', 'cqIrq219', 'cqIrq225', 'cqIrq227', 'cqIrq251', 'cqIrq227st']; let any = false; for (const n of names) { try { await mon.cmd(`break ${addr(n).toString(16)}`); any = true; } catch {} } if (!any) await mon.cmd(`break ${addr('cqIrq').toString(16)}`); },
  onEarly: async (o, mon) => {
    calls++;
    if (!on) return;
    hitsOn++;
    if (raw++ < 2) console.log('raw:', JSON.stringify(o).slice(0, 500));
    const m = /\(Stop on\s+exec [0-9a-f]+\)\s+(\d+)\/\$[0-9a-f]+,\s+(\d+)\//.exec(o); if (!m) return;
    const lin = +m[1], cyc = +m[2];
    const e = by.get(lin) ?? { n: 0, min: 999, max: -1, h: {} }; e.n++; e.min = Math.min(e.min, cyc); e.max = Math.max(e.max, cyc); e.h[cyc] = (e.h[cyc] ?? 0) + 1; by.set(lin, e);
    if (prev !== null) { const want = { 47: 51, 51: 210, 210: 215, 215: 219, 219: 225, 225: 227, 227: 251, 251: 47 }[prev]; if (lin !== want && !(lin === prev || lin === prev + 1 && (prev === 225 || prev === 227))) bad.push(`${prev} -> ${lin}`); }
    prev = lin;
  },
  onHit: async (h) => { if (h === 400) on = true; },
});
for (const [lin, e] of [...by].sort((a, b) => a[0] - b[0])) console.log(`line ${lin}: ${e.n} IRQs, cycle ${e.min}..${e.max}`, Object.entries(e.h).sort((a, b) => a[0] - b[0]).map(([c, n]) => `${c}x${n}`).join(' '));
console.log('early stops', calls, 'after on', hitsOn, 'lines', by.size);
console.log('sequence breaks:', bad.length, bad.slice(0, 30).join(', '));
