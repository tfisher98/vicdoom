// sprspike.mjs <out.png> -- spike of the sprite display: 7 x-expanded, y-expanded multicolour sprites (X = 16 + 48c: 84 columns, the outer 2 on each side under the border) in 4 rows of 42 lines (Y = 46, 88, 130, 172),
// each row's sprites taking their data from a pointer table that the raster IRQ at the seam (line Y_k, the last line of the row before) selects with one $d018 write: the pointer tables are the last 8 bytes of
// eight 1K "screens" (k + 4 * buffer), the 4 sprites of a column are the 4 blocks of one page. The Y registers of the next row are written in the same IRQ, after cycle 56 (the compare of the retrigger is at cycle 55).
// The screen is blank by the illegal mode ($d011 bit 6, 5); the pattern: pixel row 0 of each sprite white (11), 1-19 green (10, k even) or red (01, k odd), 20 red (01). The screenshot is checked against the runs
// of the colours down the first sprite column: green 36, red 2, white 2, red 40, white 2, green 38, red 2, white 2, red 40 (lines 51-214: the first 4 lines of the field are under the top border), then black.
//   env: PRE (nops before the $d018 store), W (the loop count before the Y stores), DEN=1 (no badlines: DEN off at line 43, on at 49), BUF=0|1, YS (YSCROLL, default 3), PAL=1
import { writeFileSync, existsSync, unlinkSync, readFileSync } from 'fs';
import { resolve } from 'path';
import { inflateSync } from 'zlib';
import { assemble } from './asm.mjs';
import { runToExit } from './vice.mjs';
await import('../vendor/lest/src/d64lib.js');
const [png] = process.argv.slice(2);
const PRE = +(process.env.PRE ?? 0), W = +(process.env.W ?? 6), DEN = process.env.DEN === '1', BUF = +(process.env.BUF ?? 0), YS = +(process.env.YS ?? 3), PAL = process.env.PAL === '1';
const Y0 = 46, YK = k => Y0 + 42 * k;
const hx = n => '$' + n.toString(16);
const TB = +(process.env.TB ?? 4 * BUF), PB = +(process.env.PB ?? BUF);
const d018 = (k, b) => (((TB + k) << 4) | 0x04);
const regs = [0, 1, 2, 3, 4, 5, 6].map(c => hx(0xd001 + 2 * c));
let uid = 0;
const handler = (name, next, nextLine, o) => {
  let s = `${name}: sta ${name}a+1\n        stx ${name}x+1\n`;
  if (o.d011 !== undefined) s += `        lda #${o.d011}\n        sta $d011\n`;
  if (o.d018 !== undefined) s += '        nop\n'.repeat(PRE) + `        lda #${o.d018}\n        sta $d018\n`;
  if (o.y !== undefined) {
    if (o.wait) s += `        ldx #${o.wait}\n${name}w: dex\n        bne ${name}w\n`;
    s += `        lda #${o.y}\n` + regs.map(r => `        sta ${r}\n`).join('');
  }
  s += `        lda #${nextLine}\n        sta $d012\n        lda #<${next}\n        sta $fffe\n        lda #>${next}\n        sta $ffff\n        asl $d019\n${name}x: ldx #0\n${name}a: lda #0\n        rti\n`;
  return s;
};
const chain = [];
if (DEN) chain.push(['hDenOff', 43, { d011: 0x68 | YS }]);
chain.push(['hY1', 47, { y: YK(1) }]);
if (DEN) chain.push(['hDenOn', 49, { d011: 0x78 | YS }]);
chain.push(['hS1', YK(1), { d018: d018(1, BUF), y: YK(2), wait: W }]);
chain.push(['hS2', YK(2), { d018: d018(2, BUF), y: YK(3), wait: W }]);
chain.push(['hS3', YK(3), { d018: d018(3, BUF), y: YK(0), wait: W }]);
chain.push(['hS0', 216, { d018: d018(0, BUF) }]);
let hs = ''; chain.forEach(([n, line, o], i) => { const [nn, nl] = chain[(i + 1) % chain.length]; hs += handler(n, nn, chain[(i + 1) % chain.length][1], o); });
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
        sta $01	; the character ROM is hidden from the VIC (it shows at offset $1000-$1fff of every block otherwise)
        lda #$7f
        sta $dc0d
        sta $dd0d
        lda $dc0d
        lda $dd0d
        lda $dd00
        and #$fc
        ora #$02
        sta $dd00
        lda #0
        sta $d020
        lda #6
        sta $d020
        lda #0
        sta $d021
        lda #$08
        sta $d016
        lda #${d018(0, BUF)}
        sta $d018
        lda #$7f
        sta $d015
        sta $d017
        sta $d01c
        sta $d01d
        lda #$60
        sta $d010
        lda #2
        sta $d025
        lda #1
        sta $d026
        ldx #6
sc:     lda #5
        sta $d027,x
        dex
        bpl sc
${[0, 1, 2, 3, 4, 5, 6].map(c => `        lda #${16 + 48 * c & 255}\n        sta ${hx(0xd000 + 2 * c)}\n`).join('')}        lda #${YK(0)}
${regs.map(r => `        sta ${r}\n`).join('')}        lda #${chain[0][1]}
        sta $d012
        lda #<${chain[0][0]}
        sta $fffe
        lda #>${chain[0][0]}
        sta $ffff
        lda #${0x78 | YS}
        sta $d011
        lda #$ff
        sta $d019
        lda #1
        sta $d01a
        cli
done:   jmp done
${hs}`;
const r = assemble(L.split('\n'), { origin: 0x1c01 });
if (r.hi >= 0x4000) throw new Error('code reaches the VIC block: ' + r.hi.toString(16));
// the VIC's block 1 ($4000): 8 pointer tables, then the sprite pages of the 2 buffers (blocks 8..15 = $6000..)
const page = (b, c) => 0x6000 + (7 * (b ? PB : 0) + c) * 0x100;
for (let k = 0; k < 4; k++) for (let c = 0; c < 7; c++) r.mem[0x4000 + (TB + k) * 0x400 + 0x3f8 + c] = ((page(BUF, c) - 0x4000) >> 6) + k;
for (let b = BUF; b <= BUF; b++) for (let c = 0; c < 7; c++) for (let k = 0; k < 4; k++) for (let row = 0; row < 21; row++) {
  const cs = [0xff, 0xaa, 0x55], v = cs[(k + (row === 0 ? 0 : row === 20 ? 2 : 1)) % 3];     // first, middle, last pixel row: white/green/red rotated by k, so that every seam changes colour
  for (let j = 0; j < 3; j++) r.mem[page(b, c) + 64 * k + 3 * row + j] = v;
}
r.mem[0x7fff] = 0; r.mem[0x79ff] = 0;
const prg = Buffer.concat([Buffer.from([0x01, 0x1c]), Buffer.from(r.mem.subarray(0x1c01, 0x8000))]);
const d = D64.createEmpty('sprspike', '1a'); d.writeFile('SPRSPIKE', new Uint8Array(prg), D64.FILE_TYPE_PRG);
const d64 = png + '.d64'; writeFileSync(d64, Buffer.from(d.toBlob ? new Uint8Array(await d.toBlob().arrayBuffer()) : d.data));
if (existsSync(png)) unlinkSync(png);
await runToExit([PAL ? '-pal' : '-ntsc', '-warp', '-limitcycles', '20000000', '-40col', '-exitscreenshotvicii', resolve(png), '-autostart', resolve(d64), '-autostart-warp'], 240000, { label: 'sprspike' });
if (!existsSync(png)) { console.log('NO screenshot'); process.exit(1); }
// the png: decoded (8 bit, no interlace)
const b = readFileSync(png); let p = 8, w = 0, h = 0, ct = 0; const idat = [];
while (p < b.length) { const n = b.readUInt32BE(p), t = b.toString('latin1', p + 4, p + 8), dd = b.subarray(p + 8, p + 8 + n); if (t === 'IHDR') { w = dd.readUInt32BE(0); h = dd.readUInt32BE(4); ct = dd[9]; } if (t === 'PLTE') { } if (t === 'IDAT') idat.push(dd); p += 12 + n; }
const bpp = ct === 2 ? 3 : ct === 6 ? 4 : 1, raw = inflateSync(Buffer.concat(idat)), stride = w * bpp, out = Buffer.alloc(h * stride);
for (let y = 0; y < h; y++) { const ft = raw[y * (stride + 1)]; for (let x = 0; x < stride; x++) { const v = raw[y * (stride + 1) + 1 + x], a = x >= bpp ? out[y * stride + x - bpp] : 0, u = y ? out[(y - 1) * stride + x] : 0, c = x >= bpp && y ? out[(y - 1) * stride + x - bpp] : 0; const pa = Math.abs(u - c), pb = Math.abs(a - c), pc = Math.abs(a + u - 2 * c); out[y * stride + x] = (v + (ft === 0 ? 0 : ft === 1 ? a : ft === 2 ? u : ft === 3 ? (a + u) >> 1 : (pa <= pb && pa <= pc ? a : pb <= pc ? u : c))) & 255; } }
const px = (x, y) => out.subarray((y * w + x) * bpp, (y * w + x) * bpp + 3).toString('hex');
const border = px(0, 0);
let xl = 0; { const ym = Math.floor(h / 2); while (xl < w && px(xl, ym) === border) xl++; }          // the window's left edge (x = 24)
const xs = xl + 10;
const runs = []; for (let y = 0; y < h; y++) { const c = px(xs, y); if (runs.length && runs[runs.length - 1][0] === c) runs[runs.length - 1][1]++; else runs.push([c, 1]); }
// names: border, then in order of appearance green, red, white (the colours of the first runs below the border)
const names = new Map([[border, 'B']]); const order = ['G', 'R', 'W'];
for (const [c] of runs) if (!names.has(c)) names.set(c, order.length ? order.shift() : '?' + c);
const got = runs.map(([c, n]) => `${names.get(c)}${n}`);
const i0 = got.findIndex((s, i) => i > 0 && s[0] === 'G');
const want = ['G36', 'R2', 'G2', 'R38', 'W2', 'R2', 'W38', 'G2', 'W2', 'G38', 'R2'];
const mine = got.slice(i0, i0 + want.length);
console.log(`PRE=${PRE} W=${W} DEN=${DEN ? 1 : 0} BUF=${BUF} ${PAL ? 'PAL' : 'NTSC'}: ${w}x${h}, window x=${xl}`);
console.log('runs:', got.join(' '));
console.log(mine.join(' ') === want.join(' ') ? 'PASS' : `FAIL (wanted ${want.join(' ')})`);
