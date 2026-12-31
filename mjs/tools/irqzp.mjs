// irqzp.mjs <d64> <imgDir> [from=420] [to=780] -- which zero-page bytes the interrupt handlers touch: every instruction executed between an interrupt's entry and its RTI is decoded (zp, zp,x/y bases, (zp) pointers, abs operands below $100);
// the interrupts per frame, their cycles, the entry points, the routines they run and the zero-page instructions
import { readFileSync } from 'fs';
import { join } from 'path';
import { Machine } from './machine.mjs';
import { runScenarioFast } from './scenfast.mjs';
import { SCENARIOS } from '../tests/scenarios.mjs';
const [d64, img, from = '420', to = '780'] = process.argv.slice(2);
const F = +from, T = +to;
const syms = JSON.parse(readFileSync(join(img, 'syms.json'), 'utf8'));
const RI = syms._readInput;
const names = new Map(); for (const [k, v] of Object.entries(syms)) if (typeof v === 'number' && v < 256 && !/^__|_L[0-9A-F]{4}$/.test(k)) names.set(v, (names.get(v) ? names.get(v) + '/' : '') + k);
const labels = Object.entries(syms).filter(([k, v]) => typeof v === 'number' && v >= 0x0100 && v < 0xff00 && !/_L[0-9A-F]{4}\b/.test(k) && !/^__/.test(k)).sort((a, b) => a[1] - b[1]);
const labelOf = pc => { let lo = 0, hi = labels.length - 1, r = '?'; while (lo <= hi) { const m = (lo + hi) >> 1; if (labels[m][1] <= pc) { r = labels[m][0]; lo = m + 1; } else hi = m - 1; } return r; };
const mode = op => {
  const cc = op & 3, bbb = (op >> 2) & 7;
  if (op === 0x20 || op === 0x4c || op === 0x6c) return 'jmp';
  if (cc === 1) return ['izx', 'zp', 'imm', 'abs', 'izy', 'zpx', 'absy', 'absx'][bbb];
  if (cc === 2) return ['imm', 'zp', 'acc', 'abs', 'x', op === 0x96 || op === 0xb6 ? 'zpy' : 'zpx', 'x', op === 0xbe ? 'absy' : 'absx'][bbb];
  if (cc === 0) return ['imm', 'zp', 'x', 'abs', 'br', 'zpx', 'x', 'absx'][bbb];
  return 'x';
};
let on = false, n = 0, inIrq = false, irqs = 0, irqCycles = 0, c0 = 0, c1 = 0, cy0 = 0;
const entry = new Map(), exec = new Map();
const orig = Machine.prototype.step, origChk = Machine.prototype.checkIrq;
Machine.prototype.checkIrq = function () {
  const c = this.cpu, p0 = c.pc, sp0 = c.sp;
  origChk.call(this);
  if (on && c.pc !== p0 && c.sp !== sp0 && !inIrq) {
    inIrq = true; irqs++; cy0 = c.cycles;
    const k = labelOf(c.pc) + ' $' + c.pc.toString(16); entry.set(k, (entry.get(k) ?? 0) + 1);
  }
};
Machine.prototype.step = function () {
  const c = this.cpu;
  if (c.pc === RI) { n++; if (n === F) { on = true; c0 = c.cycles; } if (n === T) { on = false; c1 = c.cycles; } }
  if (!on) return orig.call(this);
  if (inIrq) {
    const pc = c.pc, b1 = this.b1(pc), m = b1 ? this.m1 : this.m0;
    let e = exec.get(pc); if (!e) { e = { op: m[pc], lo: m[(pc + 1) & 0xffff], hi: m[(pc + 2) & 0xffff], n: 0 }; exec.set(pc, e); }
    e.n++;
    if (m[pc] === 0x40) { const r = orig.call(this); inIrq = false; irqCycles += c.cycles - cy0; return r; }
  }
  return orig.call(this);
};
await runScenarioFast(d64, img, { ...SCENARIOS.level1, name: 'irqzp', hits: T + 1, checkpoints: [] });
const frames = T - F;
console.log(`frames ${frames}: ${(irqs / frames).toFixed(2)} interrupts a frame, ${(irqCycles / frames).toFixed(0)} cycles a frame in them (${(100 * irqCycles / (c1 - c0)).toFixed(1)}% of the frame)`);
console.log('entry points:'); for (const [k, v] of entry) console.log('  ' + k.padEnd(30), (v / frames).toFixed(2), 'a frame');
const rc = new Map(); for (const [pc, e] of exec) { const r = labelOf(pc); rc.set(r, (rc.get(r) ?? 0) + e.n); }
console.log('instructions run in interrupts, by routine (a frame):'); for (const [k, v] of [...rc].sort((a, b) => b[1] - a[1]).slice(0, 30)) console.log('  ' + k.padEnd(30), (v / frames).toFixed(0).padStart(7));
console.log('zero-page instructions (pc, routine, opcode, operand, executed a frame):');
for (const [pc, e] of [...exec].sort((a, b) => a[0] - b[0])) { const md = mode(e.op); if (md === 'zp' || md === 'zpx' || md === 'zpy' || md === 'izy' || md === 'izx' || (md === 'abs' && (e.lo | e.hi << 8) < 0x100)) console.log('  $' + pc.toString(16), labelOf(pc).padEnd(28), e.op.toString(16).padStart(2, '0'), md.padEnd(4), '$' + e.lo.toString(16).padStart(2, '0'), (names.get(e.lo) ?? '?').padEnd(26), (e.n / frames).toFixed(1)); }
