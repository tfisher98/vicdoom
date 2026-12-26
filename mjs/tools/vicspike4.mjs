// vicspike4.mjs <out.png> -- the 4-line row display as designed: 42 half-height bands (raster 56-223) each reading the first 40 bytes of its own 1K page (buffer 1) or bytes 40-79 (buffer 2), then 3 normal
// 8-line HUD rows (224-247). One raster interrupt a frame (line 40) restarts a CIA2 timer whose NMI fires every 4 lines (NTSC: 260 cycles) and writes $d018 (page), $dd00 (VIC block) and $d011 (YSCROLL: the
// next badline) from tables indexed by the raster line it reads (each entry is repeated for the 3 lines the NMI can land in). Buffer 2: the 8-line row at raster 48 runs its 8 lines (YSCROLL stays 0 through
// the first two ticks): RC reaches 7, VCBASE becomes 40, and the bands from raster 56 read bytes 40-79. The hidden rows (48-55) and the 4th row (248-250) read a page of zeros (blank). Character ROM hidden
// from the VIC (processor port $01 bit 2). Page j: bytes 0-39 = code 5j+1, 40-79 = code 5j+3.   env: BUF=1|2|alt, PHASE
import { writeFileSync, existsSync, unlinkSync } from 'fs';
import { resolve } from 'path';
import { assemble } from './asm.mjs';
import { runToExit } from './vice.mjs';
await import('../vendor/lest/src/d64lib.js');
const [png] = process.argv.slice(2);
const BUF = process.env.BUF ?? '1', PHASE = +(process.env.PHASE ?? 560);
const NB = 42;
// pages: [block, page]; charset pages 12,13 in every block; block 0: 0 (zero page), 7 (the code), 8-9 (the tables); block 3: 4-7 are I/O for the CPU
const ok = (b, p) => p !== 12 && p !== 13 && !(b === 0 && [0, 7, 8, 9].includes(p)) && !(b === 3 && p >= 4 && p <= 7);
const pool = []; for (let b = 0; b < 4; b++) for (let p = 0; p < 16; p++) if (ok(b, p)) pool.push([b, p]);
const slots = pool.slice(0, NB + 3);             // 0..41 bands, 42 = blank, 43 = HUD for buffer 1, 44 = HUD for buffer 2
const DUMMY = NB, HUD1 = NB + 1, HUD2 = NB + 2;
const addr = slots.map(([b, p]) => b * 0x4000 + p * 0x400);
const codes = slots.map((_, j) => j < NB ? [(5 * j + 1) & 255, (5 * j + 3) & 255, 0, 0, 0] : j === DUMMY ? [0, 0, 0, 0, 0] : j === HUD1 ? [250, 251, 252, 0, 0] : [0, 250, 251, 252, 0]);
const dd = ([b]) => 3 - b, d018 = ([b, p]) => (p << 4) | 0x0c;
// the tables, one set per buffer
const tabs = [0, 1].map(buf => {
  const t18 = new Uint8Array(256), t00 = new Uint8Array(256), t11 = new Uint8Array(256);
  const dm = slots[DUMMY]; t18.fill(d018(dm)); t00.fill(dd(dm)); t11.fill(0x18);
  for (let g = 0; 52 + 4 * g <= 252; g++) {
    const L = 52 + 4 * g; let s;
    if (L < 56) s = DUMMY; else if (L < 56 + 4 * NB) s = (L - 56) / 4; else s = buf === 0 ? HUD1 : HUD2;
    let ys = L < 56 + 4 * NB ? (L & 7) : 0; if (buf === 1 && L === 52) ys = 0;
    for (let t = L - 3; t <= L - 1; t++) { t18[t] = d018(slots[s]); t00[t] = dd(slots[s]); t11[t] = 0x18 | ys; }
  }
  return { t18, t00, t11 };
});
const T = [[0x2000, 0x2100, 0x2200], [0x2300, 0x2400, 0x2500]];
let fill = '';
for (let s = 0; s < 5; s++) fill += `        lda code${s},x\n        ldy #39\nfs${s}:    sta (ptr),y\n        dey\n        bpl fs${s}\n        clc\n        lda ptr\n        adc #40\n        sta ptr\n`;
const bytes = (n, a) => `${n}:\n` + a.map(v => '!byte ' + v).join('\n') + '\n';
const L = `
ptr = $fb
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
        lda #<irq
        sta $fffe
        lda #>irq
        sta $ffff
        lda #<nmi
        sta $fffa
        lda #>nmi
        sta $fffb
; character sets: 4 copies at block*$4000 + $3000, glyph c = 8 x byte c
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
        adc #$30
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
; the pages: 5 rows of 40 bytes each
        ldx #0
fp:     lda pagehi,x
        sta ptr+1
        lda #0
        sta ptr
${fill}        inx
        cpx #${slots.length}
        jne fp
; the VIC block bits of $dd00 get the other bits as they are now
        lda $dd00
        and #$fc
        sta ddbase
        ldx #0
dl:     lda $2100,x
        ora ddbase
        sta $2100,x
        lda $2400,x
        ora ddbase
        sta $2400,x
        inx
        bne dl
        ldx #0
        lda #1
cl:     sta $d800,x
        sta $d900,x
        sta $da00,x
        sta $db00,x
        inx
        bne cl
        lda #${d018(slots[DUMMY])}
        sta $d018
        lda #$c8
        sta $d016
        lda #0
        sta $d020
        sta $d021
        lda #${BUF === '2' ? 1 : 0}
        sta buf
        lda #40
        sta $d012
        lda #$18
        sta $d011
        lda #$ff
        sta $d019
        lda #1
        sta $d01a
        cli
done:   jmp done
; once a frame, line 40: pick the tables, set the hidden row's page, restart the timer
irq:    pha
        txa
        pha
        lda #$ff
        sta $d019
        lda buf
        bne t2
        lda #$20
        sta tk1+2
        lda #$21
        sta tk2+2
        lda #$22
        sta tk3+2
        jmp t3
t2:     lda #$23
        sta tk1+2
        lda #$24
        sta tk2+2
        lda #$25
        sta tk3+2
t3:     ${BUF === 'alt' ? 'lda buf\n        eor #1\n        sta buf' : 'nop'}
        lda #${d018(slots[DUMMY])}
        sta $d018
        lda ddbase
        ora #${dd(slots[DUMMY])}
        sta $dd00
        lda #$18
        sta $d011
        lda #0
        sta $dd0e
        lda #$7f
        sta $dd0d
        lda $dd0d
        lda #<${PHASE}
        sta $dd04
        lda #>${PHASE}
        sta $dd05
        lda #$11
        sta $dd0e
        lda #<259
        sta $dd04
        lda #>259
        sta $dd05
        lda #$81
        sta $dd0d
        pla
        tax
        pla
        rti
; every 4 lines
nmi:    sta ta+1
        stx tx+1
        ldx $d012
tk1:    lda $2000,x
        sta $d018
tk2:    lda $2100,x
        sta $dd00
tk3:    lda $2200,x
        sta $d011
        lda $dd0d
ta:     lda #0
tx:     ldx #0
        rti
ddbase: !byte 0
buf:    !byte 0
blk:    !byte 0
${bytes('pagehi', addr.map(a => a >> 8))}${[0, 1, 2, 3, 4].map(s => bytes('code' + s, codes.map(c => c[s]))).join('')}`;
const r = assemble(L.split('\n'), { origin: 0x1c01 });
if (r.hi >= 0x2000) throw new Error('code reaches the tables: ' + r.hi.toString(16));
tabs.forEach((t, i) => { r.mem.set(t.t18, T[i][0]); r.mem.set(t.t00, T[i][1]); r.mem.set(t.t11, T[i][2]); });
const prg = Buffer.concat([Buffer.from([0x01, 0x1c]), Buffer.from(r.mem.subarray(0x1c01, 0x2600))]);
const d = D64.createEmpty('vicspike4', '1a'); d.writeFile('VICSPIKE4', new Uint8Array(prg), D64.FILE_TYPE_PRG);
const d64 = png + '.d64'; writeFileSync(d64, Buffer.from(d.toBlob ? new Uint8Array(await d.toBlob().arrayBuffer()) : d.data));
if (existsSync(png)) unlinkSync(png);
console.log(`${slots.length} pages; code ends $${r.hi.toString(16)}`);
const okRun = await runToExit(['-ntsc', '-warp', '-limitcycles', '20000000', '-40col', '-exitscreenshotvicii', resolve(png), '-autostart', resolve(d64), '-autostart-warp'], 240000, { label: 'vicspike4' });
console.log(okRun && existsSync(png) ? `saved ${png}` : 'NO screenshot');
