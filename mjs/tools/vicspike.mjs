// vicspike.mjs <out.png> -- does toggling bit 2 of $d011 every 4 raster lines (a timer interrupt) make 4-line character rows, and does the video matrix advance by a row each time?
// Screen row r is filled with the screen code r+1 (A, B, C ...): rows that advance show A B C ..., rows that repeat show the same letter. NTSC (65 cycles a line).
// env: PHASE = cycles from the top raster interrupt (line 50) to the first timer underflow (default 190), MODE = toggle | late (toggle at a different cycle of the line)
import { writeFileSync, existsSync, unlinkSync } from 'fs';
import { resolve } from 'path';
import { assemble } from './asm.mjs';
import { runToExit } from './vice.mjs';
await import('../vendor/lest/src/d64lib.js');
const [png] = process.argv.slice(2);
const PHASE = +(process.env.PHASE ?? 190), PERIOD = +(process.env.PERIOD ?? 260);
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
        lda #$7f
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
        ldx #0
        ldy #0
fill:   ; screen $0400: row r = code r+1
        lda #1
        sta rowc
        lda #<$0400
        sta ptr
        lda #>$0400
        sta ptr+1
rowl:   ldy #39
        lda rowc
fl2:    sta (ptr),y
        dey
        bpl fl2
        clc
        lda ptr
        adc #40
        sta ptr
        bcc fl3
        inc ptr+1
fl3:    inc rowc
        lda rowc
        cmp #26
        bne rowl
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
        lda #0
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
irq:    sta sa
        lda $d019
        and #1
        beq tim
        lda #$ff
        sta $d019
        lda st
        bne bottom
; top: start the timer so that its first underflow is PHASE cycles after the top of line 50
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
        lda #1
        sta first
        lda #240
        sta $d012
        lda sa
        rti
bottom: lda #0
        sta $dc0e
        lda #$7f
        sta $dc0d
        lda $dc0d
        lda #$1b
        sta $d011
        lda #0
        sta st
        lda #50
        sta $d012
        lda sa
        rti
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
        lda sa
        rti
sa:     !byte 0
st:     !byte 0
first:  !byte 0
rowc:   !byte 0
ptr = $fb
`;
const r = assemble(L.split('\n'), { origin: 0x1c01 });
const prg = Buffer.concat([Buffer.from([0x01, 0x1c]), Buffer.from(r.mem.subarray(0x1c01, r.hi + 1))]);
const d = D64.createEmpty('vicspike', '1a'); d.writeFile('VICSPIKE', new Uint8Array(prg), D64.FILE_TYPE_PRG);
const d64 = png + '.d64'; writeFileSync(d64, Buffer.from(d.toBlob ? new Uint8Array(await d.toBlob().arrayBuffer()) : d.data));
if (existsSync(png)) unlinkSync(png);
const ok = await runToExit(['-ntsc', '-warp', '-limitcycles', '20000000', '-40col', '-exitscreenshotvicii', resolve(png), '-autostart', resolve(d64), '-autostart-warp'], 240000, { label: 'vicspike' });
console.log(ok && existsSync(png) ? `saved ${png}` : 'NO screenshot');
