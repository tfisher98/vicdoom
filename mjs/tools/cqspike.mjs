// cqspike.mjs <textures> <walls.json> <outDir> <out.d64> [frameIndex] -- step 2 of the CHARQUAD plan: the pair-drawing loop running from bank 1 data on x128.
//   build : a stand-alone PRG ($1c01): MMU shares the top and bottom 16K between the banks, copies the column-stride textures (charquad.mjs) into bank 1 at $4000, the stride
//           tables at $9600 and xlate at $9c00; the draw loop (12 unrolled rows per column pair, as designed) and its driver live in the shared bottom RAM; one frame's columns
//           (from the capture) are drawn into the 40x24 screen at $0400 in multicolour text mode with the generated charset at $2000.
//   check : (1) emu.mjs, flat memory: the screen codes equal the model's, and the cycle count of the pass; (2) x128 (VICE): banks really differ, the shared areas are shared, the
//           screen equals the model's, the pass is timed by CIA2 timer A with the display blanked and with it on and a raster IRQ firing mid-pass.
import { writeFileSync, mkdirSync } from 'fs';
process.env.CQ_LIB = '1';
const Q = await import('./charquad.mjs');
const { assemble } = await import('./asm.mjs');
const { CPU } = await import('./emu.mjs');
const { session } = await import('./vice.mjs');
await import('../vendor/lest/src/d64lib.js');
const [, , , , , outD64, frameArg = '30'] = process.argv;
const hex = (n, w = 4) => '$' + n.toString(16).padStart(w, '0');
// ---- memory map ----
const M = { H1: 0x10, H2: 0x11, COL: 0x12, TCA: 0x14, TCB: 0x16, SRC: 0x18, CHARSET: 0x2000, HARR: 0x2800, PLO: 0x2850, PHI: 0x28a0, BUF: 0x2a00, RES: 0x2b00, SCR: 0x0400, COLB: 0x4000, STRIDE: 0x9600, XLATE: 0x9c00, END: 0x9d00 };
// ---- the source ----
const L = [];
const o = s => L.push(...s.split(/\r?\n/));
o(`H1 = ${M.H1}`); o(`H2 = ${M.H2}`); o(`COL = ${M.COL}`); o(`TCA = ${M.TCA}`); o(`TCB = ${M.TCB}`); o(`SRC = ${M.SRC}`);
for (const k of ['HARR', 'PLO', 'PHI', 'BUF', 'RES', 'SCR', 'STRIDE', 'XLATE']) o(`${k}A = ${hex(M[k])}`);
o('IRQCNT = RESA+8');
o('* = $1c01'); o('!word bend'); o('!word 10'); o('!byte $9e,$37,$31,$38,$31,0'); o('bend: !word 0');
o(`start:  sei`);
o(`        lda #$3e`); o(`        sta $ff00`);                      // bank 0, all RAM, I/O visible
o(`        cld`); o(`        lda #$7f`); o(`        sta $dc0d`); o(`        sta $dd0d`); o(`        lda $dc0d`); o(`        lda $dd0d`);
o(`        lda #$0f`); o(`        sta $d506`);                      // RCR: share the top and the bottom 16K (bit 3 top, bit 2 bottom, size 11 = 16K), VIC bank 0
// bank test: T1 = banks differ, T2 = shared bottom is shared, T3 = shared top is shared
o(`        lda #$7e`); o(`        sta $ff00`);
o(`        lda #$a5`); o(`        sta $b000`); o(`        lda #$c5`); o(`        sta $1b00`); o(`        lda #$c3`); o(`        sta $e000`);
o(`        lda #$3e`); o(`        sta $ff00`);
o(`        lda #$5a`); o(`        sta $b000`);
o(`        ldx #0`);
o(`        lda $b000`); o(`        cmp #$5a`); o(`        bne t1a`); o(`        inx`); o(`t1a:`);           // bank 0 holds its own value
o(`        lda $1b00`); o(`        cmp #$c5`); o(`        bne t2a`); o(`        inx`); o(`t2a:`);           // bottom: written in bank 1, seen in bank 0
o(`        lda $e000`); o(`        cmp #$c3`); o(`        bne t3a`); o(`        inx`); o(`t3a:`);           // top: written in bank 1, seen in bank 0
o(`        lda #$7e`); o(`        sta $ff00`);
o(`        lda $b000`); o(`        cmp #$a5`); o(`        bne t4a`); o(`        inx`); o(`t4a:`);           // bank 1 kept its own
o(`        lda #$3e`); o(`        sta $ff00`);
o(`        stx RESA`);                                               // 4 when all four hold
// copy $4000-$9cff of bank 0 (the loaded image) to bank 1
o(`        lda #0`); o(`        sta SRC`); o(`        lda #$40`); o(`        sta SRC+1`);
o(`cp:     lda #$3e`); o(`        sta $ff00`); o(`        ldy #0`);
o(`c1:     lda (SRC),y`); o(`        sta BUFA,y`); o(`        iny`); o(`        bne c1`);
o(`        lda #$7e`); o(`        sta $ff00`);
o(`c2:     lda BUFA,y`); o(`        sta (SRC),y`); o(`        iny`); o(`        bne c2`);
o(`        inc SRC+1`); o(`        lda SRC+1`); o(`        cmp #>${hex(M.END)}`); o(`        bne cp`);
o(`        lda #$3e`); o(`        sta $ff00`);
// video: multicolour text, screen $0400, charset $2000
o(`        lda #$18`); o(`        sta $d018`); o(`        sta $d016`); o(`        lda #0`); o(`        sta $d020`); o(`        sta $d021`);
o(`        lda #$0b`); o(`        sta $d022`); o(`        lda #$0f`); o(`        sta $d023`);
o(`        lda #$09`); o(`        ldx #0`);
o(`cl:     sta $d800,x`); o(`        sta $d900,x`); o(`        sta $da00,x`); o(`        sta $db00,x`); o(`        inx`); o(`        bne cl`);
// pass A: display blank, no IRQ; calibrate the timer's own cost with an empty section
const tstart = `        lda #$ff\n        sta $dd04\n        sta $dd05\n        lda #$11\n        sta $dd0e`;
const tstop = n => `        lda #0\n        sta $dd0e\n        lda $dd04\n        sta RESA+${n}\n        lda $dd05\n        sta RESA+${n + 1}`;
o(`        lda #$0b`); o(`        sta $d011`);
o(tstart); o(tstop(16));                                                  // RES+16: empty
o(tstart); o(`        lda #$7e`); o(`        sta $ff00`); o(`        jsr drawall`); o(`        lda #$3e`); o(`        sta $ff00`); o(tstop(18));   // RES+18: the pass, display blank
// pass B: display on, raster IRQ every frame, 6 timed passes
o(`        lda #<irq`); o(`        sta $fffe`); o(`        lda #>irq`); o(`        sta $ffff`);
o(`        lda #$fa`); o(`        sta $d012`); o(`        lda #$1b`); o(`        sta $d011`); o(`        lda #$ff`); o(`        sta $d019`); o(`        lda #1`); o(`        sta $d01a`);
o(`        cli`);
o(`        ldy #0`);
o(`pb:     sty RESA+9`);
o(tstart); o(`        lda #$7e`); o(`        sta $ff00`); o(`        jsr drawall`); o(`        lda #$3e`); o(`        sta $ff00`);
o(`        lda #0`); o(`        sta $dd0e`); o(`        ldy RESA+9`); o(`        tya`); o(`        asl`); o(`        tax`); o(`        lda $dd04`); o(`        sta RESA+32,x`); o(`        lda $dd05`); o(`        sta RESA+33,x`);
o(`        iny`); o(`        cpy #6`); o(`        bne pb`);
o(`        sei`); o(`        lda #0`); o(`        sta $d01a`); o(`        lda #$a5`); o(`        sta RESA+1`);
o(`done:   jmp done`);
o(`irq:    pha`); o(`        txa`); o(`        pha`); o(`        tya`); o(`        pha`); o(`        lda #$ff`); o(`        sta $d019`); o(`        inc IRQCNT`); o(`        pla`); o(`        tay`); o(`        pla`); o(`        tax`); o(`        pla`); o(`        rti`);
// the driver
o(`drawall: ldy #0`);
o(`pl:     sty COL`); o(`        tya`); o(`        asl`); o(`        tax`);
o(`        lda HARRA,x`); o(`        sta H1`); o(`        lda HARRA+1,x`); o(`        sta H2`);
o(`        lda PLOA,x`); o(`        sta TCA`); o(`        lda PHIA,x`); o(`        sta TCA+1`); o(`        lda PLOA+1,x`); o(`        sta TCB`); o(`        lda PHIA+1,x`); o(`        sta TCB+1`);
o(`        jsr drawpair`); o(`        ldy COL`); o(`        iny`); o(`        cpy #40`); o(`        bne pl`); o(`        rts`);
// the 12 unrolled rows of the design (row k = k char rows out from the horizon: top at screen row 11-k, bottom at 12+k)
o(`drawpair:`);
for (let k = 0; k < 12; k++) {
  const sa = M.STRIDE + 128 * k;
  o(`        ldx H1`); o(`        ldy ${hex(sa)},x`); o(`        lda (TCA),y`); o(`        ldx #$aa`); o(`        sax xb${k}+1`); o(`        asl`); o(`        sax xt${k}+1`);
  o(`        ldx H2`); o(`        ldy ${hex(sa)},x`); o(`        lax (TCB),y`); o(`        ldy COL`);
  o(`        and #$55`); o(`xt${k}:    ora #0`); o(`        sta ${hex(M.SCR + (11 - k) * 40)},y`);
  o(`        lda XLATEA,x`); o(`xb${k}:    ora #0`); o(`        sta ${hex(M.SCR + (12 + k) * 40)},y`);
}
o(`        rts`);
const r = assemble(L, { origin: 0x1c01 });
const mem = r.mem, lab = n => r.labels.get(n).v ?? r.labels.get(n);
const codeEnd = r.hi + 1;
if (codeEnd > M.CHARSET) throw new Error(`code ends at ${hex(codeEnd)}, over the charset at ${hex(M.CHARSET)}`);
// ---- the data ----
mem.set(Q.charset, M.CHARSET);
mem.set(Q.STRIDE.flat(), M.STRIDE);
mem.set(Q.XLATE, M.XLATE);
const colAddr = n => M.COLB + 256 * Math.floor(n / 5) + 51 * (n % 5);
let maxEnd = 0;
Q.colData.forEach((t, ti) => t.forEach((c, ci) => { const a = colAddr(ti * 16 + ci); mem.set(c, a); maxEnd = Math.max(maxEnd, a + 51); }));
if (maxEnd > M.STRIDE) throw new Error(`columns end at ${hex(maxEnd)}`);
const fi = Math.min(+frameArg, Q.D.frames.length - 1), frame = Q.D.frames[fi];
const cols = Q.columnsOf(frame.walls), expect = Q.codesOf(cols);
for (let c = 0; c < 80; c++) {
  const w = cols[c], h = w ? Q.hInt(w.h) : 0, a = colAddr(w ? w.tex * 16 + w.texI : 0);
  mem[M.HARR + c] = h; mem[M.PLO + c] = a & 255; mem[M.PHI + c] = a >> 8;
}
const prg = Buffer.concat([Buffer.from([0x01, 0x1c]), Buffer.from(mem.subarray(0x1c01, M.END))]);
const d = D64.createEmpty('cqspike', '1a'); d.writeFile('CQSPIKE', new Uint8Array(prg), D64.FILE_TYPE_PRG);
writeFileSync(outD64, Buffer.from(d.toBlob ? new Uint8Array(await d.toBlob().arrayBuffer()) : d.data));
console.log(`spike: code ${hex(0x1c0d)}-${hex(codeEnd - 1)} (${codeEnd - 0x1c0d} B incl. stub), drawpair ${hex(lab('drawpair'))}, frame hit ${frame.hit}; PRG ${prg.length} B -> ${outD64}`);
// ---- check 1: flat emulator ----
const flat = Uint8Array.from(mem);
{
  const cpu = new CPU(flat); cpu.sp = 0xee; const STOP = 0x0300;
  cpu.push((STOP - 1) >> 8); cpu.push((STOP - 1) & 255); cpu.pc = lab('drawall');
  cpu.run([STOP], 5e6);
  let bad = 0; for (let y = 0; y < 24; y++) for (let x = 0; x < 40; x++) if (flat[M.SCR + y * 40 + x] !== expect[y][x]) bad++;
  const dp = cpu.cycles;
  console.log(`emu (flat memory): the pass = ${dp} cycles (${(dp / 40).toFixed(1)} per pair; the loop alone is 12 x 59 = 708); screen codes differing from the model: ${bad} of 960`);
}
// ---- check 2: x128 ----
const res = await session(outD64, async mon => {
  const rd = async (a, n) => mon.mem(a, n);
  return { res: await rd(M.RES, 64), scr: await rd(M.SCR, 1000), pc: mon.pcOf(await mon.cmd('r')) };
}, { settleMs: +(process.env.SETTLE ?? 12000), extra: ['-40col'], label: 'cqspike' });
const R = res.res, w16 = a => R[a] | R[a + 1] << 8;
let bad = 0; for (let y = 0; y < 24; y++) for (let x = 0; x < 40; x++) if (res.scr[y * 40 + x] !== expect[y][x]) bad++;
const base = 0xffff - w16(16), el = n => 0xffff - w16(n);
console.log(`x128: marker ${hex(R[1], 2)} (a5 = finished)  bank tests ${R[0]}/4  IRQs ${R[8]}  final pc ${hex(res.pc)}`);
console.log(`      timer overhead (empty) ${base} cycles;  pass, display blank: ${el(18) - base} cycles`);
console.log(`      passes with display on + raster IRQ: ${[0, 1, 2, 3, 4, 5].map(i => el(32 + 2 * i) - base).join(', ')} cycles`);
console.log(`      screen codes differing from the model: ${bad} of 1000 (the last row of the screen is not drawn: ${40} cells)`);
