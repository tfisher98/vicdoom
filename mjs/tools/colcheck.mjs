// colcheck.mjs -- replay displayRenderFrame from a 64K state in the 6502 emulator and check every drawColumn call: it must write 2 * min(h, 32) rows to the view buffer.
//   import { colcheck } from './colcheck.mjs';  colcheck(mem /* Uint8Array(65536) */, syms)  ->  { calls, bad: [{ call, h, curX, rows, want }] }
// (drawColumnTransparent is not checked: it skips transparent texels on purpose.) The state is modified (the frame is rendered into it).
import { CPU } from './emu.mjs';
export function colcheck(mem, S) {
  const cpu = new CPU(mem); cpu.sp = 0xee; const STOP = 0x0300;
  cpu.push((STOP - 1) >> 8); cpu.push((STOP - 1) & 255); cpu.pc = S._displayRenderFrame;
  const BUF = 0xbe00, calls = []; let cur = null;
  const wr = cpu.wr.bind(cpu);
  cpu.wr = (a, v) => { a &= 0xffff; if (cur && a >= BUF && a < BUF + 512 && cpu.pc >= S._drawColumn && cpu.pc < S._drawColumnTransparent) cur.rows++; wr(a, v); };
  cpu.run([STOP], 20e6, c => {
    if (c.pc === S._drawColumn) { const sp = mem[2] | mem[3] << 8; cur = { h: c.a, curX: mem[sp + 2] << 24 >> 24, rows: 0 }; calls.push(cur); }
    else if (c.pc === S._drawColumnTransparent) cur = null;
  });
  const bad = calls.map((c, i) => ({ call: i, ...c, want: 2 * Math.min(c.h, 32) })).filter(c => c.rows !== c.want);
  return { calls: calls.length, bad };
}
