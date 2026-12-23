// zpprobe.mjs -- which zero-page bytes does ROM code (the KERNAL: file loading, the screen/PLOT/CHROUT calls, the keyboard scan) WRITE while the game runs?
// A tracepoint on stores to $02-$ff with the condition PC >= $c000 (KERNAL ROM; the game's own RAM code is below that) is set, and a scenario is run (title menu,
// new game, level loads, play). Every store is logged with its target and the ROM routine's PC. These are the zero-page bytes the layout engine must NOT give to a
// game variable (or must save and restore around the call).
//   node mjs/zpprobe.mjs [scenario] [out.json]
import { writeFileSync } from 'fs';
import { runScenario } from './tools/scenario.mjs';
import { SCENARIOS } from './tests/scenarios.mjs';
const sc = SCENARIOS[process.argv[2] ?? 'levels'];
const out = process.argv[3] ?? 'mjs/layout/zpprobe.json';
const hits = new Map();     // addr -> { n, pcs: Map(pc -> n), phase: Set }
let phase = 'boot';
const parse = (text, h) => {
  const L = text.split('\n');
  for (let i = 0; i < L.length; i++) {
    const m = /^#\d+ \(Trace store ([0-9a-f]{4})\)/.exec(L[i]); if (!m) continue;
    const pm = /^\.C:([0-9a-f]{4})/.exec(L[i + 1] ?? ''); const a = parseInt(m[1], 16), pc = pm ? parseInt(pm[1], 16) : 0;
    if (pc < 0xc000) continue;            // the condition on the tracepoint does not filter (PC is not what it compares): the game's own stores are dropped here
    const e = hits.get(a) ?? hits.set(a, { n: 0, pcs: new Map(), phases: new Set() }).get(a);
    e.n++; e.pcs.set(pc, (e.pcs.get(pc) ?? 0) + 1); e.phases.add(h <= 1 ? 'boot' : phase);   // the first hit's reply holds everything since reset
  }
};
await runScenario('mjs/build/doom128.d64', 'mjs/build/img', sc, {
  log: () => {},
  setup: async mon => { const r = await mon.cmd('trace store 0002 00ff if PC >= $c000'); console.log('tracepoint:', r.split('\n')[0]); },
  onReply: (h, text) => { phase = h < 300 ? 'title menu' : 'play / level loads'; parse(text, h); },
});
const rows = [...hits].sort((a, b) => a[0] - b[0]).map(([a, e]) => ({ addr: a, n: e.n, pcs: [...e.pcs].sort((x, y) => y[1] - x[1]).slice(0, 3).map(([pc, k]) => pc.toString(16)), phases: [...e.phases] }));
writeFileSync(out, JSON.stringify(rows));
console.log(`${rows.length} zero-page bytes written by ROM code:`);
for (const r of rows) console.log(`  $${r.addr.toString(16).padStart(2, '0')}  ${String(r.n).padStart(6)} stores  from ${r.pcs.map(p => '$' + p).join(' ')}  [${r.phases.join(', ')}]`);
