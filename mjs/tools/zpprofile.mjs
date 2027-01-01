// zpprofile.mjs <d64> <imgDir> [out=mjs/layout/zpweights.json] [from=420] [to=780] -- the profile the layout engine's zero-page promotion ranks by: for each variable (by name), the cycles a frame its zero-page form saves,
// from the instructions executed over the frames from..to of the level 1 walk (the scenario of tools/fpstest.mjs). An access with an absolute operand costs one cycle more than the zero-page one (RMW too);
// of the indexed forms only the stores and read-modify-writes (STA abs,x 5 -> 4, INC abs,x 7 -> 6) do: a load abs,x costs the same (4) as zp,x, abs,y has no zero-page form (not counted).
// A variable that is in zero page now is counted by its accesses all the same (the cycle it saves over the absolute form). Names that share an address share the count.
// The names are the build's (build/img/vars.json): run it on the build the weights are for, rebuild, and the engine places by what the frames did.
import { readFileSync, writeFileSync } from 'fs';
import { join } from 'path';
import { Machine } from './machine.mjs';
import { runScenarioFast } from './scenfast.mjs';
import { SCENARIOS } from '../tests/scenarios.mjs';
const [d64, img, out = 'mjs/layout/zpweights.json', from = '420', to = '780'] = process.argv.slice(2);
const F = +from, T = +to;
const syms = JSON.parse(readFileSync(join(img, 'syms.json'), 'utf8'));
const vars = JSON.parse(readFileSync(join(img, 'vars.json'), 'utf8')).filter(v => v.size >= 1 && !v.overlay);
const RI = syms._readInput;
const mode = op => {
  const cc = op & 3, bbb = (op >> 2) & 7;
  if (op === 0x20 || op === 0x4c || op === 0x6c) return 'jmp';
  if (cc === 1) return ['izx', 'zp', 'imm', 'abs', 'izy', 'zpx', 'absy', 'absx'][bbb];
  if (cc === 2) return ['imm', 'zp', 'acc', 'abs', 'x', op === 0x96 || op === 0xb6 ? 'zpy' : 'zpx', 'x', op === 0xbe ? 'absy' : 'absx'][bbb];
  if (cc === 0) return ['imm', 'zp', 'x', 'abs', 'br', 'zpx', 'x', 'absx'][bbb];
  return 'x';
};
const STORE_X = new Set([0x9d, 0x1e, 0x3e, 0x5e, 0x7e, 0xde, 0xfe]);      // STA abs,x and the RMWs abs,x: one cycle more than zp,x
const seen = new Map();
let on = false, n = 0;
const orig = Machine.prototype.step;
Machine.prototype.step = function () {
  if (this.cpu.pc === RI) { n++; if (n === F) on = true; if (n === T) on = false; }
  if (!on) return orig.call(this);
  const pc = this.cpu.pc, b1 = this.b1(pc), m = b1 ? this.m1 : this.m0, k = (b1 ? 65536 : 0) + pc;
  let e = seen.get(k); if (!e) { e = { op: m[pc], lo: m[(pc + 1) & 0xffff], hi: m[(pc + 2) & 0xffff], n: 0 }; seen.set(k, e); }
  e.n++;
  return orig.call(this);
};
await runScenarioFast(d64, img, { ...SCENARIOS.level1, name: 'zpprofile', hits: T + 1, checkpoints: [] });
const frames = T - F, byAddr = new Map();
for (const v of [...vars].sort((p, q) => p.size - q.size)) for (let i = 0; i < v.size; i++) if (!byAddr.has(v.addr + i)) byAddr.set(v.addr + i, v);      // the smallest variable covering an address owns it (a hand-named one runs to the next name: its size is an upper bound)
const w = {};
for (const e of seen.values()) {
  const md = mode(e.op); let a = -1;
  if (md === 'zp') a = e.lo; else if (md === 'abs' && (e.lo | e.hi << 8) >= 0x100 && (e.lo | e.hi << 8) < 0xd000) a = e.lo | e.hi << 8; else if (md === 'absx' && STORE_X.has(e.op)) a = e.lo | e.hi << 8;
  if (a < 0) continue;
  for (const v of vars) if (v.addr === byAddr.get(a)?.addr) w[v.name] = (w[v.name] ?? 0) + e.n / frames;      // every name at that address
}
const rows = Object.entries(w).filter(([, c]) => c >= 0.05).sort((a, b) => b[1] - a[1]);
writeFileSync(out, JSON.stringify(Object.fromEntries(rows.map(([k, c]) => [k, +c.toFixed(2)])), null, 1) + '\n');
console.log(`${rows.length} variables, ${rows.reduce((s, [, c]) => s + c, 0).toFixed(0)} accesses a frame -> ${out}`);
for (const [k, c] of rows.slice(0, 12)) console.log('  ' + k.padEnd(28), c.toFixed(1).padStart(8));
