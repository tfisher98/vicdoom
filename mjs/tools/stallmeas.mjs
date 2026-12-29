// stallmeas.mjs -- what the VIC takes from the CPU, measured in VICE: a counting loop (inc abs / bne: 2312 cycles for every 256 iterations, the label `hi` is hit once per 256) runs with no interrupts under a
// display configuration; the monitor's stopwatch over M hits against 2312 * M is the cycles lost to the VIC. Configurations (env CFG):
//   none   DEN off, no sprites                       (the baseline: 0 lost)
//   bad    DEN on, YSCROLL 3, 25 badlines a frame     (lost / 25 = a badline)
//   spr    DEN off, 7 sprites at Y=100, y-expanded    (42 lines of 7 sprites; lost / 42 = a line of 7 sprites)
//   spr4   the same with 4 sprites;  spr1  with 1 sprite
// PAL=1: -pal
import { writeFileSync } from 'fs';
import { resolve } from 'path';
import { assemble } from './asm.mjs';
import { session } from './vice.mjs';
await import('../vendor/lest/src/d64lib.js');
const cfg = process.env.CFG ?? 'none', M = +(process.env.M ?? 400);
const ns = cfg === 'spr' ? 7 : cfg === 'spr4' ? 4 : cfg === 'spr1' ? 1 : 0, den = cfg === 'bad';
const L = `
* = $1c01
!word bend
!word 10
!byte $9e,$37,$31,$38,$31,0
bend: !word 0
start:  sei
        cld
        lda #$3e
        sta $ff00
        lda $01
        ora #$04
        sta $01
        lda #$7f
        sta $dc0d
        sta $dd0d
        lda $dc0d
        lda $dd0d
        lda #0
        sta $d01a
        lda $dd00
        and #$fc
        ora #$02
        sta $dd00
        lda #6
        sta $d020
        lda #0
        sta $d021
        lda #$08
        sta $d016
        lda #$04
        sta $d018
        lda #${(1 << ns) - 1}
        sta $d015
        sta $d017
        sta $d01c
        sta $d01d
        ldx #14
sy:     lda #100
        sta $d001,x
        dex
        dex
        bpl sy
        lda #${den ? 0x78 | 3 : 0x68 | 3}
        sta $d011
l:      inc $2f00
        bne l
hi:     inc $2f01
        jmp l
`;
const r = assemble(L.split('\n'), { origin: 0x1c01 });
for (let c = 0; c < 8; c++) r.mem[0x43f8 + c] = 128;       // the sprite pointers: any block (zeros)
r.mem[0x7fff] = 0; r.mem[0x79ff] = 0;
const HI = r.labels.get('hi');
const prg = Buffer.concat([Buffer.from([0x01, 0x1c]), Buffer.from(r.mem.subarray(0x1c01, 0x4400))]);
const d = D64.createEmpty('stall', '1a'); d.writeFile('STALL', new Uint8Array(prg), D64.FILE_TYPE_PRG);
const d64 = resolve(`mjs/build/stall_${cfg}.d64`); writeFileSync(d64, Buffer.from(d.toBlob ? new Uint8Array(await d.toBlob().arrayBuffer()) : d.data));
let res;
for (let a = 0; a < 3 && !res; a++) {
  try {
    res = await session(d64, async mon => {
      await mon.cmd(`break ${HI.toString(16)}`); await mon.cmd('x'); await mon.cmd('stopwatch reset');
      for (let i = 0; i < M; i++) await mon.cmd('x');
      return +/Stopwatch:\s+(\d+)/.exec(await mon.cmd('stopwatch'))[1];
    }, { settleMs: 7000, label: 'stall' });
  } catch (e) { console.log('retry:', e.message); }
}
if (res === undefined) { console.log('NO RESULT'); process.exit(1); }
const pure = 2312 * M, frame = process.env.PAL === '1' ? 19656 : 17095;
console.log(`${cfg}: ${res} cycles for ${M} chunks (pure ${pure}); lost ${res - pure} = ${((res - pure) / res * 100).toFixed(2)}% = ${((res - pure) / res * frame).toFixed(0)} per frame`);
