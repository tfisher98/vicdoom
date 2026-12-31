// mzpspike.mjs -- a spike in VICE x128: with the MMU's page-0 pointer ($d507/$d508) moved to page $20, where do the CPU's accesses to $00/$01 (the 8502's port) go, and the other zero-page ones?
// Builds a PRG (SYS 7181), runs it with interrupts off, reads the results from $1d00.. with the monitor.
import { writeFileSync, mkdirSync } from 'fs';
import { join } from 'path';
import { session } from './vice.mjs';
const R = 0x1d00, P = 0x20;      // results; the page page 0 moves to
const code = [];
const e = (...b) => code.push(...b);
const lo = a => a & 255, hi = a => a >> 8;
const lda_abs = a => e(0xad, lo(a), hi(a)), sta_abs = a => e(0x8d, lo(a), hi(a)), lda_zp = z => e(0xa5, z), sta_zp = z => e(0x85, z), lda_imm = v => e(0xa9, v);
e(0x78);      // sei
lda_zp(0); sta_abs(R + 0);        // the port's DDR and data, as they are
lda_zp(1); sta_abs(R + 1);
lda_imm(0xaa); sta_abs(P << 8); lda_imm(0xbb); sta_abs((P << 8) + 1); lda_imm(0xcc); sta_abs((P << 8) + 2);      // markers in the page
lda_imm(P); sta_abs(0xd507); lda_imm(0); sta_abs(0xd508);      // page 0 -> page $20, bank 0
lda_zp(0); sta_abs(R + 2);        // read $00 under the relocation
lda_zp(1); sta_abs(R + 3);        // read $01
lda_abs(0x0001); sta_abs(R + 4);  // the same by an absolute address
lda_zp(2); sta_abs(R + 5);        // $02: the marker $cc if the relocation works
if (!process.env.NOSTA) { lda_abs(R + 0); sta_zp(0); lda_abs(R + 1); sta_zp(1); }      // write the DDR and the data back, unchanged (NOSTA=1: the control run without)
lda_abs(P << 8); sta_abs(R + 6);  // did RAM $2000 change?
lda_abs((P << 8) + 1); sta_abs(R + 7);
lda_imm(0x77); sta_zp(3); lda_abs((P << 8) + 3); sta_abs(R + 8);      // an ordinary zero-page write lands in the page
for (let i = 0; i < 8; i++) { lda_abs((P << 8) + i); sta_abs(R + 16 + i); }      // the page, as the CPU sees it with page 0 moved
lda_imm(0); sta_abs(0xd507); sta_abs(0xd508);      // back to the real page 0
for (let i = 0; i < 8; i++) { lda_abs((P << 8) + i); sta_abs(R + 24 + i); }      // and after
lda_imm(0x5a); sta_abs(R + 15);
const self = 0x1c0d + code.length; e(0x4c, lo(self), hi(self));      // jmp *
const prg = Buffer.from([0x01, 0x1c, 0x0b, 0x1c, 0x0a, 0x00, 0x9e, 0x37, 0x31, 0x38, 0x31, 0x00, 0x00, 0x00, ...code]);
mkdirSync('mjs/build/tmp', { recursive: true });
const f = join(process.cwd(), 'mjs/build/tmp/mzpspike.prg'); writeFileSync(f, prg);
const hx = v => v.toString(16).padStart(2, '0');
const out = await session(f, async mon => {
  const r = await mon.mem(R, 32), page = await mon.mem(P << 8, 8), pc = mon.pcOf(await mon.cmd('r'));
  return { r, page, pc };
}, { settleMs: +(process.env.SETTLE ?? 8000), label: 'mzpspike' });
const r = out.r;
console.log('done flag', hx(r[15]), '(5a = the program ran to its end); pc $' + out.pc.toString(16));
console.log('before relocation: $00 =', hx(r[0]), '$01 =', hx(r[1]));
console.log('relocated reads:   lda $00 =', hx(r[2]), ' lda $01 =', hx(r[3]), ' lda $0001 (abs) =', hx(r[4]), ' lda $02 =', hx(r[5]), '(marker cc: the page is page 0)');
console.log('after sta $00 / sta $01 of the unchanged values: RAM $2000 =', hx(r[6]), '(marker aa), RAM $2001 =', hx(r[7]), '(marker bb)');
console.log('sta $03 of 77 landed in RAM $2003:', hx(r[8]));
console.log('page $20 seen by the program, relocated:', r.slice(16, 24).map(hx).join(' '), ' after restoring:', r.slice(24, 32).map(hx).join(' '));
console.log('page $20 by the monitor:', out.page.map(hx).join(' '));
