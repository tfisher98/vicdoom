// test-clash.mjs <d64> <imgDir> -- the colour clash's second colour RAM chip (HALFRES, asm/charhalf.asm), on the headless machine (tools/machine.mjs: two chips; the port $01's bit 0 is the one the CPU sees at $d800, boot value $73):
//   cqFlushB: chip B's cells of the buffer drawn (0..39 or 40..79) become chip A's with the clash list's colours over them (in the order of the list: the later one wins); the other cells of B and all of A are left alone; the port is $73 again
//   cqFrame: the split of the buffer shown (cqSplS0 / cqSplS1) becomes the line (53 + 4 * band) and the vector of the IRQ 51's next, no split the IRQ 210 at line 210
//   the split's IRQ (cqIrqSpl): the VIC's chip bit (bit 1) is 0 and the next is the IRQ 210 at 210; the IRQ 219 sets it to 1 again; A is kept
import { runScenarioFast } from './tools/scenfast.mjs';
import { SCENARIOS } from './tests/scenarios.mjs';
const [d64, img] = process.argv.slice(2);
const r = await runScenarioFast(d64, img, { ...SCENARIOS.level1, name: 'clash', hits: 440, checkpoints: [] });
const m = r.machine, A = n => m.addr(n), M = m.m0;
const call = (pc, a = 0, x = 0) => { const c = m.cpu; c.push(0xff); c.push(0xf9); c.a = a; c.x = x; c.pc = pc; for (let i = 0; i < 3e6 && c.pc !== 0xfffa; i++) m.step(); if (c.pc !== 0xfffa) throw new Error('no return from $' + pc.toString(16)); };
const callRti = (pc, a) => { const c = m.cpu; c.push(0xff); c.push(0xfa); c.push(0x04); c.a = a; c.pc = pc; for (let i = 0; i < 1e5 && c.pc !== 0xfffa; i++) m.step(); if (c.pc !== 0xfffa) throw new Error('no rti from $' + pc.toString(16)); return c.a; };
let seed = 424242; const rnd = n => { seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff; return (seed >> 8) % n; };
let cases = 0, bad = 0; const fail = s => { bad++; if (bad < 8) console.log('  FAIL:', s); };
// cqFlushB
for (let rep = 0; rep < 40; rep++) for (const b of [0, 40]) {
  const a = Array.from({ length: 1024 }, () => rnd(16)); for (let q = 0; q < 1024; q++) { m.col[q] = a[q]; m.colB[q] = 5; }
  const n = 1 + rnd(32), list = Array.from({ length: n }, () => [b + rnd(40), 9 + rnd(7)]);
  M[A('cqBack')] = b; M[A('cqClN')] = n; list.forEach(([p, c], i) => { M[A('cqClP') + i] = p; M[A('cqClC') + i] = c; });
  M[1] = 0x73; call(A('cqFlushB')); cases++;
  const want = Array.from({ length: 40 }, (_, i) => a[b + i]); list.forEach(([p, c]) => { want[p - b] = c & 15; });
  for (let i = 0; i < 80; i++) { const inB = i >= b && i < b + 40, gotB = m.colB[i], wantB = inB ? want[i - b] : 5; if (gotB !== wantB) { fail(`buffer ${b}, B cell ${i}: ${gotB}, wanted ${wantB}`); break; } }
  for (let q = 0; q < 1024; q++) if (m.col[q] !== a[q]) { fail(`A cell ${q} changed`); break; }
  if (M[1] !== 0x73) fail(`the port is $${M[1].toString(16)} after the flush`);
}
// cqFrame: the latch
for (const [s0, s1, show] of [[0xff, 0xff, 0], [5, 0xff, 0], [0xff, 17, 40], [39, 3, 40], [0, 20, 0], [39, 0xff, 0], [0xff, 0xff, 40]]) {
  M[A('cqSplS0')] = s0; M[A('cqSplS1')] = s1; M[A('cqShow')] = show; M[A('cqSplRas')] = 0; M[A('cqSplVec')] = 0; call(A('cqFrame')); cases++;
  const sp = show ? s1 : s0, ras = sp < 40 ? 53 + 4 * sp : 210, vec = sp < 40 ? A('cqIrqSpl') & 255 : A('cqIrq210') & 255;
  if (M[A('cqSplRas')] !== ras || M[A('cqSplVec')] !== vec) fail(`split ${sp}: line ${M[A('cqSplRas')]} vector $${M[A('cqSplVec')].toString(16)}, wanted ${ras} $${vec.toString(16)}`);
}
// the split's IRQ and the IRQ 219
M[1] = 0x73; M[A('cqJmp') + 1] = 0; const ra = callRti(A('cqIrqSpl'), 0x42); cases++;
if ((M[1] & 2) !== 0 || (M[1] & 0xfd) !== (0x73 & 0xfd)) fail(`the split's IRQ: the port is $${M[1].toString(16)}`);
if (M[A('cqJmp') + 1] !== (A('cqIrq210') & 255) || m.vic[0x12] !== 210 || ra !== 0x42) fail(`the split's IRQ: the next is $${M[A('cqJmp') + 1].toString(16)}, line ${m.vic[0x12]}, A $${ra.toString(16)}`);
callRti(A('cqIrq219'), 0x42); cases++;
if (M[1] !== 0x73) fail(`the IRQ 219: the port is $${M[1].toString(16)}, wanted $73`);
console.log(`${bad ? 'FAIL' : 'PASS'}: ${cases} cases (the flush into chip B with the clash list over A's cells, the split's line and vector, the VIC's chip bit), ${bad} wrong`);
process.exit(bad ? 1 : 0);
