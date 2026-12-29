// vecspike.mjs -- spike: does the CR's bank select the IRQ and NMI vector, so that nothing but the bank-switch code has to be common?
//   $d506 = $06: the bottom 8K is common ($0000-$1fff); $2000-$3fff are each bank's own RAM. Bank 0 holds the handlers IRQ A ($2100) and NMI A ($2400) and a table at $2300 (value $11); bank 1
//   holds IRQ B ($2200), NMI B ($2500) and its own table at $2300 (value $22); each bank's vectors ($fffe, $fffa) point at its own handler, and the other slots hold traps (inc $fe / $ff).
//   The main code is in the common RAM ($1c0d-$1eff). Raster IRQ at line 100 and a CIA 2 timer NMI (20000 cycles) run all the time.
//   phase 1: CR = $3e (bank 0), phase 2: CR = $7e (bank 1), phase 3: CR flips between them at pseudo-random cycles for 20000 round trips.
// Results (8 bytes a phase at $1f00): irqA irqB nmiA nmiB tabIrq tabNmi trap1 trap0.   PAL=1: -pal
import { writeFileSync } from 'fs';
import { resolve } from 'path';
import { assemble } from './asm.mjs';
import { session } from './vice.mjs';
await import('../vendor/lest/src/d64lib.js');
const COMMON = `
        sei
        cld
        ldx #$ff
        txs
        lda #$3e
        sta $ff00
        lda #$7f
        sta $dc0d
        sta $dd0d
        lda $dc0d
        lda $dd0d
        lda #0
        sta $d01a
        lda $d506
        and #$c0
        ora #$06
        sta $d506
        lda #$00
        sta $fffe
        sta $fffa
        lda #$21
        sta $ffff
        lda #$24
        sta $fffb
        lda #$00
        sta $f0
        sta $f2
        lda #$30
        sta $f1
        lda #$21
        sta $f3
        lda #5
        sta $f4
cpg:    ldy #0
cby:    lda ($f0),y
        ldx #$7e
        stx $ff00
        sta ($f2),y
        ldx #$3e
        stx $ff00
        iny
        bne cby
        inc $f1
        inc $f3
        dec $f4
        bne cpg
        lda #$7e
        sta $ff00
        lda #$00
        sta $fffe
        sta $fffa
        lda #$22
        sta $ffff
        lda #$25
        sta $fffb
        lda #$3e
        sta $ff00
        lda #$1b
        sta $d011
        lda #100
        sta $d012
        lda #$20
        sta $dd04
        lda #$4e
        sta $dd05
        lda #1
        sta $f5
        lda #$3e
        jsr phase
        ldx #0
        jsr save
        lda #$7e
        jsr phase
        ldx #8
        jsr save
        jsr clear
        lda #$ff
        sta $d019
        lda $dd0d
        lda #$20
        sta $e0
        lda #$4e
        sta $e1
        lda #1
        sta $d01a
        lda #$81
        sta $dd0d
        lda #$11
        sta $dd0e
        cli
st:     lda $f5
        asl
        bcc nox
        eor #$1d
nox:    sta $f5
        and #$1f
        tax
        inx
        lda #$7e
        sta $ff00
sp1:    dex
        bne sp1
        lda $f5
        lsr
        lsr
        and #$0f
        tax
        inx
        lda #$3e
        sta $ff00
sp2:    dex
        bne sp2
        lda $e0
        bne n1
        dec $e1
n1:     dec $e0
        lda $e0
        ora $e1
        bne st
        sei
        lda #0
        sta $d01a
        lda #$7f
        sta $dd0d
        ldx #16
        jsr save
        lda #$a5
        sta $1f40
fin:    jmp fin

clear:  lda #0
        sta $fb
        sta $fc
        sta $f6
        sta $f7
        sta $f8
        sta $f9
        sta $fe
        sta $ff
        rts

phase:  pha
        jsr clear
        lda #$ff
        sta $d019
        lda $dd0d
        lda #1
        sta $d01a
        lda #$81
        sta $dd0d
        lda #$11
        sta $dd0e
        pla
        sta $ff00
        cli
        lda #5
        sta $fa
dl:     ldx #0
        ldy #0
d1:     dey
        bne d1
        dex
        bne d1
        dec $fa
        bne dl
        sei
        lda #$3e
        sta $ff00
        lda #0
        sta $d01a
        lda #$7f
        sta $dd0d
        rts

save:   lda $fb
        sta $1f00,x
        lda $fc
        sta $1f01,x
        lda $f6
        sta $1f02,x
        lda $f7
        sta $1f03,x
        lda $f9
        sta $1f04,x
        lda $f8
        sta $1f05,x
        lda $fe
        sta $1f06,x
        lda $ff
        sta $1f07,x
        rts
`;
const MAIN = `
* = $1c01
!word bend
!word 10
!byte $9e,$37,$31,$38,$31,0
bend: !word 0
${COMMON}
* = $2100
        asl $d019
        inc $fb
        pha
        lda $2300
        sta $f9
        pla
        rti
* = $2200
        asl $d019
        inc $ff
        rti
* = $2300
        !byte $11
* = $2400
        pha
        lda $dd0d
        inc $f6
        lda $2300
        sta $f8
        pla
        rti
* = $2500
        pha
        lda $dd0d
        inc $ff
        pla
        rti
`;
const BANK1 = `
* = $2100
        asl $d019
        inc $fe
        rti
* = $2200
        asl $d019
        inc $fc
        pha
        lda $2300
        sta $f9
        pla
        rti
* = $2300
        !byte $22
* = $2400
        pha
        lda $dd0d
        inc $fe
        pla
        rti
* = $2500
        pha
        lda $dd0d
        inc $f7
        lda $2300
        sta $f8
        pla
        rti
`;
const r = assemble(MAIN.split('\n'), { origin: 0x1c01 }), b = assemble(BANK1.split('\n'), { origin: 0x2100 });
if (r.labels.get('fin') >= 0x1f00) throw new Error('the main code is past $1f00');
for (let a = 0x2100; a < 0x2600; a++) r.mem[0x3000 + a - 0x2100] = b.mem[a];
const prg = Buffer.concat([Buffer.from([0x01, 0x1c]), Buffer.from(r.mem.subarray(0x1c01, 0x3500))]);
const d = D64.createEmpty('vec', '1a'); d.writeFile('VEC', new Uint8Array(prg), D64.FILE_TYPE_PRG);
const d64 = resolve('mjs/build/vecspike.d64'); writeFileSync(d64, Buffer.from(d.toBlob ? new Uint8Array(await d.toBlob().arrayBuffer()) : d.data));
const FIN = r.labels.get('fin');
let res;
for (let a = 0; a < 3 && !res; a++) {
  try {
    res = await session(d64, async mon => {
      await mon.cmd(`break ${FIN.toString(16)}`); await mon.cmd('x');
      return { m: await mon.mem(0x1f00, 24), flag: (await mon.mem(0x1f40, 1))[0] };
    }, { settleMs: 7000, label: 'vec' });
  } catch (e) { console.log('retry:', e.message); }
}
if (!res) { console.log('NO RESULT'); process.exit(1); }
const m = [...res.m], ph = p => ({ irqA: m[8 * p], irqB: m[8 * p + 1], nmiA: m[8 * p + 2], nmiB: m[8 * p + 3], tabI: m[8 * p + 4], tabN: m[8 * p + 5], trap1: m[8 * p + 6], trap0: m[8 * p + 7] });
const names = ['1: bank 0 (CR $3e)', '2: bank 1 (CR $7e)', '3: flipping 20000x'], P = [0, 1, 2].map(ph);
console.log(`finished: ${res.flag === 0xa5}`);
console.log('phase                 irqA irqB nmiA nmiB tab(irq) tab(nmi) trap1 trap0');
P.forEach((p, i) => console.log(`${names[i].padEnd(22)}${[p.irqA, p.irqB, p.nmiA, p.nmiB].map(v => String(v).padStart(4)).join(' ')}   $${p.tabI.toString(16).padStart(2, '0')}      $${p.tabN.toString(16).padStart(2, '0')}     ${String(p.trap1).padStart(3)}   ${String(p.trap0).padStart(3)}`));
const frame = process.env.PAL === '1' ? 19656 : 17095, p3 = P[2], nmis = p3.nmiA + p3.nmiB, irqs = p3.irqA + p3.irqB, expect = nmis * 20000 / frame;
const ok = (c, s) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${s}`); return c; };
const all = [
  ok(P[0].irqA > 20 && P[0].irqB === 0 && P[0].nmiA > 20 && P[0].nmiB === 0 && P[0].tabI === 0x11 && P[0].tabN === 0x11, 'bank 0 selected: only the bank 0 handlers run, and they read the bank 0 table'),
  ok(P[1].irqB > 20 && P[1].irqA === 0 && P[1].nmiB > 20 && P[1].nmiA === 0 && P[1].tabI === 0x22 && P[1].tabN === 0x22, 'bank 1 selected: only the bank 1 handlers run, and they read the bank 1 table'),
  ok(p3.irqA > 5 && p3.irqB > 5 && p3.nmiA > 5 && p3.nmiB > 5, `flipping: both banks' handlers ran (${p3.irqA}/${p3.irqB} IRQs, ${p3.nmiA}/${p3.nmiB} NMIs)`),
  ok(Math.abs(irqs - expect) <= 3, `flipping: no interrupt lost or doubled (${irqs} IRQs, expected ${expect.toFixed(1)} from ${nmis} NMIs)`),
  ok(P.every(p => p.trap0 === 0 && p.trap1 === 0), 'no trap slot ever ran'),
];
process.exit(all.every(Boolean) && res.flag === 0xa5 ? 0 : 1);
