// benchverify.mjs <imgDir> <mem64.bin> <bank1.b1> -- replay the frame the dump was taken at (tools/benchshot.mjs: the CPU's 64K at a _readInput stop, and $4000-$ffff of bank 1) in the emulator
// to get the list of transparent columns, and compare the bank 1 buffer of the dump (what the game drew in x128) with the model (tools/hrcheck.mjs verifyHR). Prints the calls and the cells that differ.
import { readFileSync } from 'fs';
import { CPU } from './emu.mjs';
import { verifyHR } from './hrcheck.mjs';
// pre = { m, m1 } at the entry of the render (the replay's start), post = { m, m1 } at the next frame's start: what the render drew
export async function verifyDump(img, pre, post = pre) {
  const { m, m1 } = post;
  const S = JSON.parse(readFileSync(`${img}/syms.json`, 'utf8'));
  const rm = Uint8Array.from(pre.m), cpu = new CPU(rm), calls = [];
  const rb1 = new Uint8Array(65536); rb1.set(pre.m1, 0x4000); let rcr = 0x0e;
  cpu.rd = q => { q &= 0xffff; return q === 0xff00 ? rcr : q >= 0x4000 && (rcr & 0x40) ? rb1[q] : rm[q]; };
  cpu.wr = (q, w) => { q &= 0xffff; w &= 255; if (q === 0xff00) rcr = w; else if (q === 0xff01) rcr = 0x3e; else if (q === 0xff02) rcr = 0x7e; else if (q >= 0x4000 && (rcr & 0x40)) rb1[q] = w; else rm[q] = w; };
  cpu.sp = 0xee; cpu.push(0x02); cpu.push(0xff); cpu.pc = S._displayRenderFrame;
  cpu.run([0x0300], 5e7, c => { if (c.pc === S._drawColumnTransparent) calls.push({ x: (((rm[S.dct_curX] << 24) >> 24) + 40), h: c.a, tex: rm[S.dct_texIndex], ti: rm[S.dct_texI], sy: rm[S.dct_texYStart], ht: rm[S.dct_texYEnd], curY: rm[S.dct_curY] | rm[S.dct_curY + 1] << 8 }); });
  const v = await verifyHR(m, m1, S, img, calls);      // the buffer VICE really drew and the heights and pointers it drew it from (the dump's, not the replay's: it has swapped the buffers), against the model with the columns the replay called
  return { v, calls };
}
if (process.argv[1]?.endsWith('benchverify.mjs')) {
  const [img, f0, f1] = process.argv.slice(2);
  const d = { m: readFileSync(f0), m1: readFileSync(f1) }, { v, calls } = await verifyDump(img, d);
  console.log(`${calls.length} transparent columns; ${v.bad} cells differ from the model`, v.diffs.join('; '));
  console.log(calls.map(c => `${c.x}:h${c.h}:t${c.tex}.${c.ti}:y${c.sy}+${c.ht}`).join(' '));
}
