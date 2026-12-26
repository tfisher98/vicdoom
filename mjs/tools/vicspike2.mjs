// vicspike2.mjs <out.png> -- 4-line rows from a timer interrupt (YSCROLL bit 2 toggled every 4 lines), each row read from the FIRST 40 BYTES OF A DIFFERENT 1K PAGE (VC stays 0 because RC never reaches 7):
// the page is chosen per band by $d018 (matrix bits) and by the VIC block bits of $dd00, so rows can come from all four 16K blocks of RAM bank 0. Every block has its own copy of the character set
// at offset $2000 (glyph c = 8 lines of the byte c: a distinct stripe pattern per code). Page j holds 40 x code (5j+1). Expect 43 different stripe patterns down the screen.
import { writeFileSync, existsSync, unlinkSync } from 'fs';
import { resolve } from 'path';
import { assemble } from './asm.mjs';
import { runToExit } from './vice.mjs';
await import('../vendor/lest/src/d64lib.js');
const [png] = process.argv.slice(2);
const PHASE = +(process.env.PHASE ?? 190), PERIOD = 260;
// pages usable as a row: [block, page]. charset at offset $2000 (pages 8,9) in every block; block 0 and 2 show the character ROM image at offset $1000-$1fff (pages 4-7); block 0 page 0 is the zero page; block 3 pages 4-7 are I/O for the CPU
const CHAREN = process.env.CHAREN === '1';     // processor port $01 bit 2 = 1: the character ROM is hidden from the VIC (C128 mode)
const ok = (b, p) => !(p === 8 || p === 9) && !(!CHAREN && p >= 4 && p <= 7 && b !== 3) && !(b === 0 && p === 0) && !(b === 3 && p >= 4 && p <= 7) && !(b === 0 && p === 7);
const slots = []; for (let b = +(process.env.BFIRST ?? 0); b < +(process.env.BLOCKS ?? 4); b++) for (let p = 0; p < 16; p++) if (ok(b, p)) slots.push([b, p]);
const N = slots.length;
const d018 = slots.map(([b, p]) => (p << 4) | 8), dd = slots.map(([b]) => 3 - b);       // $dd00 bits 0-1 are inverted
const base = slots.map(([b, p]) => b * 0x4000 + p * 0x400);
const bytes = a => a.map(v => '!byte ' + v).join('\n');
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
${CHAREN ? '        lda $01\n        ora #$04\n        sta $01\n' : ''}        lda #$7f
        sta $dc0d
        sta $dd0d
        lda $dc0d
        lda $dd0d
        lda #<irq
        sta $fffe
        lda #>irq
        sta $ffff
        lda #<nmi
        sta $fffa
        lda #>nmi
        sta $fffb
; the character sets: 4 copies at block*$4000 + $2000, glyph c = 8 x byte c
        lda #0
        sta blk
cs:     lda blk
        asl
        asl
        asl
        asl
        asl
        asl
        clc
        adc #$20
        sta ptr+1
        lda #0
        sta ptr
        ldx #0
cs2:    ldy #7
        txa
cs3:    sta (ptr),y
        dey
        bpl cs3
        clc
        lda ptr
        adc #8
        sta ptr
        bcc cs4
        inc ptr+1
cs4:    inx
        bne cs2
        inc blk
        lda blk
        cmp #4
        bne cs
; the 40-byte rows
        ldx #0
rw:     lda addrlo,x
        sta ptr
        lda addrhi,x
        sta ptr+1
        txa
        asl
        asl
        stx tmpx
        clc
        adc tmpx
        clc
        adc #1
        sta tmpa
        ldy #0
rw2:    lda tmpa
        clc
        adc #2
        sta (ptr),y
        iny
        bne rw2
        ldy #39
rw3:    lda tmpa
        sta (ptr),y
        dey
        bpl rw3
        inx
        cpx #${N}
        bne rw
        ldx #0
        lda #1
cl:     sta $d800,x
        sta $d900,x
        sta $da00,x
        sta $db00,x
        inx
        bne cl
        lda #$14
        sta $d018
        lda #$1b
        sta $d011
        lda #$c8
        sta $d016
        lda #0
        sta $d020
        sta $d021
        sta st
        lda #50
        sta $d012
        lda $d011
        and #$7f
        sta $d011
        lda #$ff
        sta $d019
        lda #1
        sta $d01a
        cli
done:   jmp done
nmi:    rti
; set band X: matrix page and VIC block
setband: lda d018t,x
        sta $d018
        lda $dd00
        and #$fc
        ora ddt,x
        sta $dd00
        rts
irq:    sta sa
        stx sx
        lda $d019
        and #1
        beq tim
        lda #$ff
        sta $d019
        lda st
        bne bottom
        ldx #0
        jsr setband
        lda #1
        sta j
        lda #<${PHASE}
        sta $dc04
        lda #>${PHASE}
        sta $dc05
        lda #$11
        sta $dc0e
        lda #$81
        sta $dc0d
        lda #1
        sta st
        sta first
        lda #240
        sta $d012
        jmp out
bottom: lda #0
        sta $dc0e
        lda #$7f
        sta $dc0d
        lda $dc0d
        lda #$1b
        sta $d011
        lda #$14
        sta $d018
        lda $dd00
        ora #3
        sta $dd00
        lda #0
        sta st
        lda #50
        sta $d012
        jmp out
tim:    lda $dc0d
        lda first
        beq tg
        lda #0
        sta first
        lda #<${PERIOD - 1}
        sta $dc04
        lda #>${PERIOD - 1}
        sta $dc05
tg:     lda $d011
        eor #$04
        sta $d011
        ldx j
        cpx #${N}
        bcs out
        jsr setband
        inc j
out:    ldx sx
        lda sa
        rti
sa:     !byte 0
sx:     !byte 0
st:     !byte 0
first:  !byte 0
j:      !byte 0
blk:    !byte 0
tmpx:   !byte 0
tmpa:   !byte 0
ptr = $fb
d018t:
${bytes(d018)}
ddt:
${bytes(dd)}
addrlo:
${bytes(base.map(a => a & 255))}
addrhi:
${bytes(base.map(a => a >> 8))}
`;
const r = assemble(L.split('\n'), { origin: 0x1c01 });
const prg = Buffer.concat([Buffer.from([0x01, 0x1c]), Buffer.from(r.mem.subarray(0x1c01, r.hi + 1))]);
const d = D64.createEmpty('vicspike2', '1a'); d.writeFile('VICSPIKE2', new Uint8Array(prg), D64.FILE_TYPE_PRG);
const d64 = png + '.d64'; writeFileSync(d64, Buffer.from(d.toBlob ? new Uint8Array(await d.toBlob().arrayBuffer()) : d.data));
if (existsSync(png)) unlinkSync(png);
console.log('labels', JSON.stringify(Object.fromEntries([...r.labels].filter(([k]) => ['j','d018t','ddt','setband','tim','irq','st'].includes(k)).map(([k, v]) => [k, (v.v ?? v).toString(16)]))));
console.log(`${N} pages in ${new Set(slots.map(s => s[0])).size} blocks`);
const okRun = await runToExit(['-ntsc', '-warp', '-limitcycles', '20000000', '-40col', '-exitscreenshotvicii', resolve(png), '-autostart', resolve(d64), '-autostart-warp'], 240000, { label: 'vicspike2' });
console.log(okRun && existsSync(png) ? `saved ${png}` : 'NO screenshot');
