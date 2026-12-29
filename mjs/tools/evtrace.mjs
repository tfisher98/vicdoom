// evtrace.mjs <d64> <imgDir> <skip> <n> -- breakpoints on the interrupt entries (x128): the sequence of (name line:cycle)
import { runScenario } from './scenario.mjs';
import { SCENARIOS } from '../tests/scenarios.mjs';
const [d64, img, skip = '7800', nev = '60'] = process.argv.slice(2);
const sc = { ...SCENARIOS.level1, name: 'evtrace', hits: 410, checkpoints: [], maxEarly: 100000 };
process.env.SCREPLY = process.env.SCREPLY ?? '60000';
const names = ['cqNmi', 'cqIrq51', 'cqIrq210', 'cqSync'], by = {};
let calls = 0; const seq = [];
await runScenario(d64, img, sc, {
  setup: async (mon, addr) => { for (const n of names) { by[addr(n).toString(16).padStart(4, '0')] = n; await mon.cmd(`break ${addr(n).toString(16)}`); } },
  onEarly: async (o) => {
    calls++; if (calls < +skip || seq.length >= +nev) return;
    const m = /\(Stop on\s+exec ([0-9a-f]+)\)\s+(\d+)\/\$[0-9a-f]+,\s+(\d+)\//.exec(o); if (!m) return;
    seq.push(`${by[m[1].padStart(4, '0')] ?? m[1]} ${m[2]}:${m[3]}`);
  },
});
console.log(seq.join(' | '));
