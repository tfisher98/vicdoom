// zpgain.mjs <d64> <imgDir> [from=420] [to=780] -- what zero-page addressing would save: per frame, the executed instructions that address a variable with an absolute (non-indexed) operand (1 cycle and 1 byte each as zero page),
// and the indexed ones (abs,x of a table that would fit zero page: 1 cycle for the opcodes that have a zp,x form); by variable and by module. Bank 0 and bank 1 code are told apart.
import { readFileSync } from 'fs';
import { join } from 'path';
import { Machine } from './machine.mjs';
import { runScenarioFast } from './scenfast.mjs';
import { SCENARIOS } from '../tests/scenarios.mjs';
const [d64, img, from = '420', to = '780'] = process.argv.slice(2);
const F = +from, T = +to;
const syms = JSON.parse(readFileSync(join(img, 'syms.json'), 'utf8'));
const vars = JSON.parse(readFileSync(join(img, 'vars.json'), 'utf8'));
const chunks = JSON.parse(readFileSync(join(img, 'chunks.json'), 'utf8')).filter(c => c.end > c.start);
const RI = syms._readInput;
// addressing mode of an opcode (the documented NMOS ones): 'abs' | 'absx' | 'absy' | other
const mode = op => {
  const cc = op & 3, bbb = (op >> 2) & 7;
  if (op === 0x20 || op === 0x4c || op === 0x6c) return 'jmp';
  if (cc === 1) return ['izx', 'zp', 'imm', 'abs', 'izy', 'zpx', 'absy', 'absx'][bbb];
  if (cc === 2) return [op === 0x82 ? 'imm' : 'imm', 'zp', 'acc', 'abs', 'x', op === 0x96 || op === 0xb6 ? 'zpy' : 'zpx', 'x', op === 0xbe ? 'absy' : 'absx'][bbb];
  if (cc === 0) return ['imm', 'zp', 'x', 'abs', 'br', 'zpx', 'x', 'absx'][bbb];
  return 'x';
};
const seen = new Map();      // `${bank}:${pc}` -> { op, lo, hi, n, cy }
let on = false, n = 0;
const orig = Machine.prototype.step;
Machine.prototype.step = function () {
  if (this.cpu.pc === RI) { n++; if (n === F) on = true; if (n === T) on = false; }
  if (!on) return orig.call(this);
  const pc = this.cpu.pc, b1 = this.b1(pc), m = b1 ? this.m1 : this.m0, k = (b1 ? 1 : 0) * 65536 + pc;
  let e = seen.get(k); if (!e) { e = { op: m[pc], lo: m[(pc + 1) & 0xffff], hi: m[(pc + 2) & 0xffff], n: 0, pc, b1 }; seen.set(k, e); }
  e.n++;
  return orig.call(this);
};
await runScenarioFast(d64, img, { ...SCENARIOS.level1, name: 'zpgain', hits: T + 1, checkpoints: [] });
const frames = T - F;
const varOf = a => vars.find(v => a >= v.addr && a < v.addr + Math.max(1, v.size));
const modOf = (pc, b1) => b1 ? 'bank1' : (chunks.find(c => pc >= c.start && pc < c.end)?.id ?? '?');
const byVar = new Map(), byMod = new Map(), totMod = new Map();
let absVar = 0, absOther = 0, idxVar = 0, instr = 0;
for (const e of seen.values()) {
  instr += e.n; const md = modOf(e.pc, e.b1); totMod.set(md, (totMod.get(md) ?? 0) + e.n);
  const m = mode(e.op), a = e.lo | e.hi << 8;
  if (m === 'abs' && a >= 0x100 && a < 0xd000) {
    const v = varOf(a);
    if (v) { absVar += e.n; byVar.set(v.name, (byVar.get(v.name) ?? 0) + e.n); byMod.set(md, (byMod.get(md) ?? 0) + e.n); } else absOther += e.n;
  } else if ((m === 'absx') && a >= 0x100 && a < 0xd000 && varOf(a)) { idxVar += e.n; }
}
console.log(`frames ${frames}: instructions/frame ${(instr / frames).toFixed(0)}; abs operand on a variable ${(absVar / frames).toFixed(0)} (1 cycle each as zp); on something else (selfmod, code, tables) ${(absOther / frames).toFixed(0)}; abs,x of a variable ${(idxVar / frames).toFixed(0)}`);
console.log('by module (variable accesses/frame, of instructions/frame):');
for (const [k, v] of [...byMod].sort((a, b) => b[1] - a[1]).slice(0, 14)) console.log('  ' + k.padEnd(30), (v / frames).toFixed(0).padStart(6), String((totMod.get(k) / frames).toFixed(0)).padStart(7));
console.log('top variables (accesses/frame, size):');
let cum = 0, bytes = 0;
for (const [k, v] of [...byVar].sort((a, b) => b[1] - a[1]).slice(0, 60)) { const vv = vars.find(x => x.name === k); cum += v; bytes += vv.size; console.log('  ' + k.padEnd(28), (v / frames).toFixed(1).padStart(7), String(vv.size).padStart(4), `cum ${(cum / frames).toFixed(0)} in ${bytes} B`); }

// ---- profile-ranked fill of the engine's pool (layout/zp.json): current occupants' zp accesses against the best candidates' abs accesses
const pool = new Set(JSON.parse(readFileSync('mjs/layout/zp.json', 'utf8')).pool);
const dyn = new Map();      // name -> accesses/frame (abs or zp, non-indexed)
for (const e of seen.values()) {
  const m = mode(e.op); const a = m === 'zp' ? e.lo : (m === 'abs' ? (e.lo | e.hi << 8) : -1);
  if (a < 0 || a >= 0xd000 || (m === 'abs' && a < 0x100)) continue;
  const v = varOf(a); if (v) dyn.set(v.name, (dyn.get(v.name) ?? 0) + e.n);
}
const inPool = v => v.addr < 256 && [...Array(v.size).keys()].every(i => pool.has(v.addr + i));
const cur = vars.filter(inPool), curDyn = cur.reduce((s, v) => s + (dyn.get(v.name) ?? 0), 0), curB = cur.reduce((s, v) => s + v.size, 0);
console.log(`pool ${pool.size} bytes; occupants ${cur.length} vars, ${curB} bytes, ${(curDyn / frames).toFixed(0)} accesses/frame`);
const cand = vars.filter(v => v.addr >= 256 && v.seg === 'BSS' && !v.overlay && v.size <= 8).map(v => ({ v, d: dyn.get(v.name) ?? 0 })).concat(cur.map(v => ({ v, d: dyn.get(v.name) ?? 0 })));
cand.sort((a, b) => b.d / b.v.size - a.d / a.v.size);
let used = 0, tot = 0, k = 0; const pick = [];
for (const c of cand) { if (used + c.v.size <= pool.size) { used += c.v.size; tot += c.d; pick.push(c); } }
console.log(`best fill by dynamic accesses per byte: ${pick.length} vars, ${used} bytes, ${(tot / frames).toFixed(0)} accesses/frame -> +${((tot - curDyn) / frames).toFixed(0)} cycles/frame over today`);
console.log('current occupants with the fewest accesses:', cur.map(v => [v.name, v.size, (dyn.get(v.name) ?? 0) / frames]).sort((a, b) => a[2] / a[1] - b[2] / b[1]).slice(0, 12).map(x => x[0] + '(' + x[1] + 'B,' + x[2].toFixed(1) + ')').join(' '));
