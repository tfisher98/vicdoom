// profile.mjs <d64> <imgDir> [from] [to] -- where does a game frame's time go? Play level 1 in x128, capture the whole memory (and A, X, Y, SP) at the start of game-loop iterations,
// replay each iteration in the 6502 emulator (tools/emu.mjs, with cycle counts) and attribute every cycle to the routine it ran in. Output: build/profile.json and a table.
//   An iteration = _readInput's entry to its next entry: the loop body (input, enemies, render, HUD). Hardware reads ($d012 raster etc.) are stubbed.
//   Categories: STACK = the cc65 software-stack helpers (pusha, pushax, ldaxysp, incsp..., decsp...); PROMO = the 16-bit helpers cc65 uses for byte arithmetic (tosaddax, aslax1, ...).
import { readFileSync, writeFileSync } from 'fs';
import { runScenario } from './tools/scenario.mjs';
import { SCENARIOS } from './tests/scenarios.mjs';
import { CPU } from './tools/emu.mjs';
const [d64, img, from = '430', to = '770'] = process.argv.slice(2);
const S = JSON.parse(readFileSync(`${img}/syms.json`, 'utf8'));
const sc = { ...SCENARIOS.colwalk, checkpoints: Array.from({ length: 12 }, (_, i) => Math.round(+from + (+to - +from) * i / 11)), extraMem: process.env.HALFRES === '1' ? [[0, 0x10000], [0x4000, 0xc000, 0x7e]] : [[0, 0x10000]] };     // HALFRES: bank 1 too (the CPU's view with CR = $7e), modelled below
const r = await runScenario(d64, img, sc);
const byAddr = new Map(); for (const [n, a] of Object.entries(S)) if (!/_L[0-9A-F]{4}$/.test(n) && !/^__/.test(n) && a >= 0x100 && a < 0xc000 && !byAddr.has(a)) byAddr.set(a, n);
const STACK = /^(pusha|pusha0|push0|pushax|pushw|pushwysp|pushw0sp|ldaxysp|ldax0sp|staxysp|stax0sp|incsp[1-8]|decsp[1-8]|addysp|subysp|pushbysp|ldaxidx|staspidx|ldai|ldaxi|popa|popsreg)$/;
const PROMO = /^(tos[a-z]*ax|aslax[0-9]|asrax[0-9]|shrax[0-9]|asleax[0-9]|asreax[0-9]|incax[0-9]|decax[0-9]|incaxy|decaxy|axlong|bnega|bneg|bool[a-z]+|ldiv|udiv|mul|mul8|div|umul|toslong|tosult|tosugt|tosule|tosuge|negax|complax)$/;
const pcCyc = new Map();
const stackBy = new Map(), promoBy = new Map(), agg = new Map(), tot = { cycles: 0, iters: 0, stack: 0, promo: 0 };
for (const hit of Object.keys(r.checkpoints).map(Number)) {
  const st = r.checkpoints[hit], mem = Uint8Array.from(st.mem_0 ?? []), regs = st.__regs; if (mem.length !== 65536 || !regs) continue;
  const cpu = new CPU(mem); [cpu.a, cpu.x, cpu.y, cpu.sp] = regs; cpu.pc = S._readInput;
  if (process.env.HALFRES === '1') {      // bank 1 by CR bit 6 at $ff00: the pass's stores into the pages must not land in the game's code
    let cr = 0x0e; const b1 = new Uint8Array(65536); b1.set(st.mem_4000_7e ?? [], 0x4000);
    cpu.rd = a => { a &= 0xffff; return a === 0xff00 ? cr : a >= 0x4000 && (cr & 0x40) ? b1[a] : mem[a]; };
    cpu.wr = (a, v) => { a &= 0xffff; v &= 255; if (a === 0xff00) cr = v; else if (a >= 0x4000 && (cr & 0x40)) b1[a] = v; else mem[a] = v; };
  }
  // I/O stubs: the raster register walks, so waits terminate
  let ras = 0; const rd = cpu.rd.bind(cpu); cpu.rd = a => { a &= 0xffff; if (a === 0xd012) { ras = (ras + 5) & 255; return ras; } return rd(a); };
  const stack = [{ name: '_readInput', inc: 0, start: 0 }]; const rec = (name, ex) => { const e = agg.get(name) ?? agg.set(name, { ex: 0, inc: 0, calls: 0 }).get(name); e.ex += ex; return e; };
  let last = 0, steps = 0, ret = false;
  const flush = () => { const d = cpu.cycles - last; last = cpu.cycles; if (!stack.length) return; const top = stack.at(-1).name; rec(top, d);
    const kind = STACK.test(top) ? stackBy : PROMO.test(top) ? promoBy : null; if (kind) { let k = stack.length - 1; while (k > 0 && (STACK.test(stack[k].name) || PROMO.test(stack[k].name))) k--; const who = stack[k].name; kind.set(who, (kind.get(who) ?? 0) + d); } };
  while (steps++ < 3e6) {
    const op = mem[cpu.pc];
    if (op === 0x20) { flush(); const tgt = mem[cpu.pc + 1] | mem[cpu.pc + 2] << 8; const nm = byAddr.get(tgt) ?? '$' + tgt.toString(16); stack.push({ name: nm, start: cpu.cycles }); rec(nm, 0).calls++; }
    else if (op === 0x4c) { const tgt = mem[cpu.pc + 1] | mem[cpu.pc + 2] << 8; const nm = byAddr.get(tgt); if (nm && stack.length) { flush(); stack.at(-1).name = nm; rec(nm, 0).calls++; } }   // a tail call / a helper's jump: the frame continues as that routine
    else if (op === 0x60) { flush(); const f = stack.pop(); if (f) { const e = rec(f.name, 0); e.inc += cpu.cycles - f.start; } }
    const pc0 = cpu.pc, c0 = cpu.cycles;
    cpu.step();
    pcCyc.set(pc0, (pcCyc.get(pc0) ?? 0) + cpu.cycles - c0);
    if (cpu.pc === S._readInput && steps > 1) { flush(); break; }
  }
  if (steps >= 3e6) { console.log(`hit ${hit}: no loop end in 3M steps (pc $${cpu.pc.toString(16)})`); continue; }
  tot.iters++; tot.cycles += cpu.cycles;
}
let stackC = 0, promoC = 0; for (const [n, e] of agg) { if (STACK.test(n)) stackC += e.ex; if (PROMO.test(n)) promoC += e.ex; }
console.log(`${tot.iters} game-loop iterations replayed: ${Math.round(tot.cycles / tot.iters)} cycles each (VICE measures ~240,000 per frame on the level 1 walk)`);
console.log(`software-stack helpers: ${(100 * stackC / tot.cycles).toFixed(1)}% of all cycles (${Math.round(stackC / tot.iters)} per iteration);  16-bit promotion helpers: ${(100 * promoC / tot.cycles).toFixed(1)}% (${Math.round(promoC / tot.iters)} per iteration)`);
console.log('\nroutine                          exclusive/iter   %     calls/iter   inclusive/iter');
const rows = [...agg].map(([n, e]) => ({ name: n, ex: e.ex / tot.iters, inc: e.inc / tot.iters, calls: e.calls / tot.iters })).sort((a, b) => b.ex - a.ex);
for (const x of rows.slice(0, 40)) console.log(x.name.padEnd(32), String(Math.round(x.ex)).padStart(10), (100 * x.ex * tot.iters / tot.cycles).toFixed(1).padStart(6), x.calls.toFixed(1).padStart(10), String(Math.round(x.inc)).padStart(14), STACK.test(x.name) ? ' STACK' : PROMO.test(x.name) ? ' PROMO' : '');
const top = m => [...m].sort((a, b) => b[1] - a[1]).slice(0, 18);
console.log('\nsoftware-stack cycles per iteration, by the function that incurs them:'); for (const [n, c] of top(stackBy)) console.log('  ' + n.padEnd(34), String(Math.round(c / tot.iters)).padStart(7), (100 * c / tot.cycles).toFixed(2).padStart(6) + '%');
console.log('\n16-bit promotion-helper cycles per iteration, by function:'); for (const [n, c] of top(promoBy).slice(0, 10)) console.log('  ' + n.padEnd(34), String(Math.round(c / tot.iters)).padStart(7), (100 * c / tot.cycles).toFixed(2).padStart(6) + '%');
writeFileSync('mjs/build/profile.json', JSON.stringify({ iters: tot.iters, cyclesPerIter: tot.cycles / tot.iters, rows }));
writeFileSync('mjs/build/profile-pc.json', JSON.stringify({ iters: tot.iters, pc: [...pcCyc].map(([a, c]) => [a, c / tot.iters]) }));
process.exit(0);
