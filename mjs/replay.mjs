// replay.mjs <dump.bin> [out.bin] -- run displayRenderFrame from a 64K memory dump in the 6502 emulator (tools/emu.mjs) and log every column drawn.
// The dump holds the game's state (position, angle, level data, tables), so this re-renders the frame as the program would, off the machine, where it can be traced.
import { readFileSync, writeFileSync } from 'fs';
import { execFileSync } from 'child_process';
import { CPU } from './tools/emu.mjs';
const [dump, out] = process.argv.slice(2);
const mem = new Uint8Array(readFileSync(dump));
const S = JSON.parse(readFileSync('mjs/build/img/syms.json', 'utf8'));
const cpu = new CPU(mem); cpu.sp = 0xee;
const STOP = 0x0300;
cpu.push((STOP - 1) >> 8); cpu.push((STOP - 1) & 255); cpu.pc = S._displayRenderFrame;
const calls = [];
const spw = () => mem[2] | mem[3] << 8;
const onStep = c => {
  if (c.pc === S._drawColumn || c.pc === S._drawColumnTransparent) {
    const sp = spw(), b = i => mem[sp + i];
    calls.push({ kind: c.pc === S._drawColumn ? 'col' : 'trn', h: c.a, curY: (b(0) | b(1) << 8) << 16 >> 16, curX: b(2) << 24 >> 24, texI: b(3), tex: b(4), pc: c.pc });
  }
};
const steps = cpu.run([STOP], 20e6, onStep);
console.log(`displayRenderFrame returned after ${steps} instructions; ${calls.length} column calls`);
const cols = calls.filter(c => c.kind === 'col');
const hs = cols.map(c => c.h); console.log('drawColumn h: min', Math.min(...hs), 'max', Math.max(...hs), ' calls with h > 32:', hs.filter(h => h > 32).length, ' h >= 64:', hs.filter(h => h >= 64).length);
writeFileSync('mjs/build/replay-calls.json', JSON.stringify(calls));
if (out) writeFileSync(out, mem);
