// cqspike.mjs <textures> <walls.json> <outDir> <out.d64> [frameIndex] -- the CHARQUAD pair loop on x128, under the game's own machine state:
//   * the MMU CR is $0e (bank 0, KERNAL ROM at $c000-$ffff, I/O visible), as the game runs; the KERNAL IRQ is live and chained through $0314 to a game-like handler (it bumps a counter
//     that lives in bank 0 only, then `jmp $ff33`, the ROM's interrupt exit, as playSoundIrq does)
//   * RCR $d506 = $07: the bottom 16K is shared by both banks (screen, charset, zero page, the draw loop and its arrays live there); the top is not shared
//   * asm/cqexpand.asm builds the column-stride textures into bank 1 from the 3.3 KB texture file at $a000 (in bank 0); stride tables and xlate are copied into bank 1 from the image
//   * each column pair is drawn with interrupts OFF and bank 1 selected for that pair only (sei / CR=$7e / pair / CR=$0e / cli): an IRQ can wait about 750 cycles, and no vector is
//     needed in bank 1 (there the RAM vectors are empty)
//   the flat emulator checks the screen codes and counts the cycles of the whole pass; x128 checks the banks, the screen, the IRQs and times 6 passes with the display on.
import { writeFileSync } from 'fs';
process.env.CQ_LIB = '1';
const Q = await import('./charquad.mjs');
const { assemble } = await import('./asm.mjs');
const { CPU } = await import('./emu.mjs');
const { session } = await import('./vice.mjs');
const { moduleLines } = await import('./cqlib.mjs');
await import('../vendor/lest/src/d64lib.js');
const [, , texFile, , , outD64, frameArg = '30'] = process.argv;
const { readFileSync } = await import('fs');
const raw = readFileSync(texFile);
const hex = (n, w = 4) => '$' + n.toString(16).padStart(w, '0');
const M = { H1: 0x10, H2: 0x11, COL: 0x12, TCA: 0x14, TCB: 0x16, SRC: 0x18, CHARSET: 0x2800, HARR: 0x3000, PLO: 0x3050, PHI: 0x30a0, BUF: 0x3100, RES: 0x3200, SCR: 0x0400, COLB: 0x4000, STRIDE: 0xb000, XLATE: 0xb600, END: 0xb700, GH: 0x2200, GCNT: 0x2300, TEX: 0xa000 };
const L = []; const o = s => L.push(...s.split(/\r?\n/));
o(`H1 = ${M.H1}`); o(`H2 = ${M.H2}`); o(`COL = ${M.COL}`); o(`TCA = ${M.TCA}`); o(`TCB = ${M.TCB}`); o(`SRC = ${M.SRC}`);
for (const k of ['HARR', 'PLO', 'PHI', 'BUF', 'RES', 'SCR', 'STRIDE', 'XLATE']) o(`${k}A = ${hex(M[k])}`);
// the expander's equates
o(`CQ_TEXSRC = ${hex(M.TEX)}`); o(`CQ_COLDST = ${hex(M.COLB)}`); o(`CQ_NTEX = ${raw.length / 128}`); o(`CQ_CFG_B1 = $4e`);
o('cqSRC = $20'); o('cqDST = $22'); o('cqCOLN = $24'); o('cqTEXN = $25'); o('cqPGN = $26'); o('cqR = $27'); o('cqBASE = $28'); o('cqSH = $29');
o('cqPIX = $0900'); o('cqTUA = $0920'); o('cqTLA = $0940'); o('cqBUA = $0960'); o('cqBLA = $0980'); o('cqOUT = $09a0');
o('* = $1c01'); o('!word bend'); o('!word 10'); o('!byte $9e,$37,$31,$38,$31,0'); o('bend: !word 0');
o(`start:  sei
        cld
        lda #$0e
        sta $ff00
        lda #$07
        sta $d506
        lda #<gh
        sta $314
        lda #>gh
        sta $315
        lda #$4e
        sta $ff00
        lda #$a5
        sta $b800
        lda #$c5
        sta $1b00
        lda #$0e
        sta $ff00
        lda #$5a
        sta $b800
        ldx #0
        lda $b800
        cmp #$5a
        bne t1a
        inx
t1a:    lda $1b00
        cmp #$c5
        bne t2a
        inx
t2a:    lda #$4e
        sta $ff00
        lda $b800
        cmp #$a5
        bne t4a
        inx
t4a:    lda #$0e
        sta $ff00
        stx RESA
        lda #1
        sta RESA+2
        cli`);
// stride tables and xlate: bank 0 image -> bank 1 (through the shared buffer)
o(`        sei
        lda #0
        sta SRC
        lda #>${hex(M.STRIDE)}
        sta SRC+1
cp:     ldy #0
c1:     lda (SRC),y
        sta BUFA,y
        iny
        bne c1
        lda #$4e
        sta $ff00
c2:     lda BUFA,y
        sta (SRC),y
        iny
        bne c2
        lda #$0e
        sta $ff00
        inc SRC+1
        lda SRC+1
        cmp #>${hex(M.END)}
        bne cp
        cli
        lda #2
        sta RESA+2
        jsr _cq_expand
        lda #3
        sta RESA+2`);
// video: multicolour text, screen $0400, charset $2800
o(`        lda #$1a
        sta $d018
        lda #$18
        sta $d016
        lda #0
        sta $d020
        sta $d021
        lda #$0b
        sta $d022
        lda #$0f
        sta $d023
        lda #$09
        ldx #0
cl:     sta $d800,x
        sta $d900,x
        sta $da00,x
        sta $db00,x
        inx
        bne cl
        lda #$1b
        sta $d011`);
const tstart = '        lda #$ff\n        sta $dd04\n        sta $dd05\n        lda #$11\n        sta $dd0e';
const tstop = n => `        lda #0\n        sta $dd0e\n        lda $dd04\n        sta RESA+${n}\n        lda $dd05\n        sta RESA+${n + 1}`;
o(tstart); o(tstop(16));
o('        ldy #0\npb:     sty RESA+9');
o(tstart); o('        jsr drawall'); o(tstop(18).replace(/RESA\+(\d+)/g, (_, n) => 'RESA+' + n));
// store this pass's time at RES+32+2y
o('        ldy RESA+9\n        tya\n        asl\n        tax\n        lda RESA+18\n        sta RESA+32,x\n        lda RESA+19\n        sta RESA+33,x');
o('        iny\n        cpy #6\n        bne pb');
o(`        lda ${hex(M.GCNT)}
        sta RESA+8
        lda $ff00
        sta RESA+10
        lda #$a5
        sta RESA+1
done:   jmp done`);
// the driver: per pair, bank 1 only while the pair is drawn
o(`drawall: lda #$4e
        sta $ff00
        ldy #0
pl:     sty COL
        tya
        asl
        tax
        lda HARRA,x
        sta H1
        lda HARRA+1,x
        sta H2
        lda PLOA,x
        sta TCA
        lda PHIA,x
        sta TCA+1
        lda PLOA+1,x
        sta TCB
        lda PHIA+1,x
        sta TCB+1
        jsr drawpair
        ldy COL
        iny
        cpy #40
        bne pl
        lda #$0e
        sta $ff00
        rts`);
o('drawpair:');
for (let k = 0; k < 12; k++) {
  const sa = M.STRIDE + 128 * k;
  o(`        ldx H1
        ldy ${hex(sa)},x
        lda (TCA),y
        ldx #$aa
        sax xb${k}+1
        asl
        sax xt${k}+1
        ldx H2
        ldy ${hex(sa)},x
        lax (TCB),y
        ldy COL
        and #$55
xt${k}:    ora #0
        sta ${hex(M.SCR + (11 - k) * 40)},y
        lda XLATEA,x
xb${k}:    ora #0
        sta ${hex(M.SCR + (12 + k) * 40)},y`);
}
o('        rts');
L.push(...moduleLines(new URL('../asm/cqexpand.asm', import.meta.url).pathname.replace(/^\/(\w:)/, '$1')));
o(`* = ${hex(M.GH)}
gh:     inc ${hex(M.GCNT)}
        asl $d019
        jmp $ff33`);
const r = assemble(L, { origin: 0x1c01 });
const mem = r.mem, lab = n => { const v = r.labels.get(n); return v?.v ?? v; };
const codeEnd = Math.max(...[...r.labels.values()].map(v => v.v ?? v).filter(a => a < M.CHARSET));
if (lab('_cq_expand') + 400 > M.CHARSET) throw new Error('code runs into the charset');
// ---- the data ----
mem.set(Q.charset, M.CHARSET); mem.set(Q.STRIDE.flat(), M.STRIDE); mem.set(Q.XLATE, M.XLATE); mem.set(raw, M.TEX);
const colAddr = n => M.COLB + 64 * n;
const fi = Math.min(+frameArg, Q.D.frames.length - 1), frame = Q.D.frames[fi];
const cols = Q.columnsOf(frame.walls), expect = Q.codesOf(cols);
for (let c = 0; c < 80; c++) { const w = cols[c], h = w ? Q.hInt(w.h) : 0, a = colAddr(w ? w.tex * 16 + w.texI : 0); mem[M.HARR + c] = h; mem[M.PLO + c] = a & 255; mem[M.PHI + c] = a >> 8; }
const prg = Buffer.concat([Buffer.from([0x01, 0x1c]), Buffer.from(mem.subarray(0x1c01, Math.max(M.END, M.TEX + raw.length)))]);
const d = D64.createEmpty('cqspike', '1a'); d.writeFile('CQSPIKE', new Uint8Array(prg), D64.FILE_TYPE_PRG);
writeFileSync(outD64, Buffer.from(d.toBlob ? new Uint8Array(await d.toBlob().arrayBuffer()) : d.data));
console.log(`spike: main code ${hex(0x1c0d)}-${hex(lab('_cq_expand') + 314)}, drawpair ${hex(lab('drawpair'))}, frame hit ${frame.hit}; PRG ${prg.length} B -> ${outD64}`);
// ---- check 1: flat emulator, the whole pass (driver included, with its sei / CR / cli) ----
{
  const flat = Uint8Array.from(mem);
  // flat memory has no banks: put the columns where the expander would (run it first, same flat memory)
  const run = (pc, stop) => { const cpu = new CPU(flat); cpu.sp = 0xee; cpu.push((stop - 1) >> 8); cpu.push((stop - 1) & 255); cpu.pc = pc; cpu.run([stop], 4e8); return cpu.cycles; };
  const ce = run(lab('_cq_expand'), 0x0300);
  const dp = run(lab('drawall'), 0x0300);
  let bad = 0; for (let y = 0; y < 24; y++) for (let x = 0; x < 40; x++) if (flat[M.SCR + y * 40 + x] !== expect[y][x]) bad++;
  console.log(`emu (flat memory): expander ${ce} cycles; draw pass ${dp} cycles (${(dp / 40).toFixed(1)} per pair = 708 loop + ${((dp / 40) - 708).toFixed(1)} driver, bank switching and sei/cli); screen codes differing from the model: ${bad} of 960`);
}
// ---- check 2: x128 ----
const res = await session(outD64, async mon => ({ res: await mon.mem(M.RES, 64), scr: await mon.mem(M.SCR, 960), g0: await mon.mem(M.GCNT, 1), regs: await mon.cmd('r'), cols: await mon.mem(M.COLB, 64) }),
  { settleMs: +(process.env.SETTLE ?? 20000), extra: ['-40col'], label: 'cqspike' });
const R = res.res, w16 = a => R[a] | R[a + 1] << 8;
let bad = 0; for (let y = 0; y < 24; y++) for (let x = 0; x < 40; x++) if (res.scr[y * 40 + x] !== expect[y][x]) bad++;
const base = 0xffff - w16(16), el = n => 0xffff - w16(n);
console.log(`x128: marker ${hex(R[1], 2)} (a5 = finished)  bank tests ${R[0]}/3  game-IRQ counter = ${R[8]}, CR after the run ${hex(R[10], 2)}`);
console.log(`      timer overhead (empty) ${base} cycles; 6 passes with the display on and the game-like IRQ running: ${[0, 1, 2, 3, 4, 5].map(i => el(32 + 2 * i) - base).join(', ')} cycles`);
console.log(`      stage ${R[2]}; ${res.regs.trim().split(/\r?\n/).slice(0, 3).join(' | ')}`);
console.log(`      screen codes differing from the model: ${bad} of 960`);
if (bad) { const xs = new Set(), ys = new Set(); for (let y = 0; y < 24; y++) for (let x = 0; x < 40; x++) if (res.scr[y * 40 + x] !== expect[y][x]) { xs.add(x); ys.add(y); } console.log('      columns', [...xs].join(','), 'rows', [...ys].join(',')); }
