// geoprof.mjs <d64> <imgDir> [from=420] [to=780] [top=45] -- cycles per game frame on the headless machine, by routine, over the frames from..to of the level 1 walk (the scenario of tools/fpstest.mjs, once through):
// every instruction's cycles are counted at its address; an address belongs to the nearest label at or before it that is not a local one (the translation's `_L` + hex branch targets).
// Prints the mean cycles of a frame (IRQs and everything in it), then the routines, the biggest first, and the sums of the groups named in GEO (comma separated routine names).
import { readFileSync } from 'fs';
import { join } from 'path';
import { Machine } from './machine.mjs';
import { runScenarioFast } from './scenfast.mjs';
import { SCENARIOS } from '../tests/scenarios.mjs';
const [d64, img, from = '420', to = '780', top = '45'] = process.argv.slice(2);
const F = +from, T = +to;
const syms = JSON.parse(readFileSync(join(img, 'syms.json'), 'utf8'));
const RI = syms._readInput;
const cyc = new Float64Array(65536);
let on = false, n = 0, c0 = 0, c1 = 0;
const orig = Machine.prototype.step;
Machine.prototype.step = function () {
  if (this.cpu.pc === RI) { n++; if (n === F) { on = true; c0 = this.cpu.cycles; } if (n === T) { on = false; c1 = this.cpu.cycles; } }
  if (!on) return orig.call(this);
  const cy0 = this.cpu.cycles, pc = this.cpu.pc, r = orig.call(this); cyc[pc] += this.cpu.cycles - cy0; return r;
};
const sc = { ...SCENARIOS.level1, name: 'geoprof', hits: T + 1, checkpoints: [] };
await runScenarioFast(d64, img, sc);
const frames = T - F;
const labels = Object.entries(syms).filter(([k, v]) => typeof v === 'number' && v >= 0x1000 && v < 0xff00 && !/_L[0-9A-F]{4}\b/.test(k) && !/^__/.test(k)).sort((a, b) => a[1] - b[1]);
const by = new Map();
let li = 0, cur = null;
for (let a = 0x1000; a < 0xff00; a++) {
  while (li < labels.length && labels[li][1] <= a) { cur = labels[li][0]; li++; }
  if (cyc[a]) by.set(cur, (by.get(cur) ?? 0) + cyc[a]);
}
const total = (c1 - c0) / frames;
const chunks = JSON.parse(readFileSync(join(img, 'chunks.json'), 'utf8')).filter(c => c.end > c.start);
const modOf = pc => { const c = chunks.find(c => pc >= c.start && pc < c.end); return c ? c.id : (pc >= 0x4000 ? 'bank1 (pair routines, objects, tables)' : '?'); };
const byMod = new Map(); for (let a = 0; a < 65536; a++) if (cyc[a]) { const k = modOf(a); byMod.set(k, (byMod.get(k) ?? 0) + cyc[a]); }
console.log('by module chunk:'); for (const [k, v] of [...byMod].sort((x, y) => y[1] - x[1]).slice(0, 22)) console.log('  ' + k.padEnd(34), (v / frames).toFixed(0).padStart(8), (100 * v / frames / total).toFixed(1).padStart(6) + '%');
console.log(`frames ${F}..${T}: ${total.toFixed(0)} cycles a frame (${frames} frames)`);
const rows = [...by].sort((a, b) => b[1] - a[1]);
let acc = 0; for (const [k, v] of rows.slice(0, +top)) { acc += v; console.log(k.padEnd(34), (v / frames).toFixed(0).padStart(8), (100 * v / frames / total).toFixed(1).padStart(6) + '%'); }
console.log('top', top, 'sum', (acc / frames).toFixed(0), `(${(100 * acc / frames / total).toFixed(1)}%)`);
if (process.env.MODS) { const want = process.env.MODS.split(','); const lab = new Map(); let li2 = 0, cur2 = null; for (let a = 0x1000; a < 0xff00; a++) { while (li2 < labels.length && labels[li2][1] <= a) { cur2 = labels[li2][0]; li2++; } if (cyc[a] && want.some(w => modOf(a).startsWith(w))) lab.set(cur2, (lab.get(cur2) ?? 0) + cyc[a]); } let s = 0; for (const [k, v] of [...lab].sort((x, y) => y[1] - x[1]).slice(0, +(process.env.TOPN ?? 30))) { s += v; console.log('  ' + k.padEnd(36), (v / frames).toFixed(0).padStart(7)); } console.log('  listed sum', (s / frames).toFixed(0)); }
if (process.env.GEO) { let g = 0; for (const k of process.env.GEO.split(',')) g += by.get(k) ?? 0; console.log('GEO group:', (g / frames).toFixed(0), `(${(100 * g / frames / total).toFixed(1)}%)`); }
