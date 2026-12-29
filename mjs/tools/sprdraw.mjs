// sprdraw.mjs -- spike 2 of the sprite display: the plot kernel as designed, in VICE. The zero page is remapped by the MMU ($d507/$d508) to a page that holds the kernel (3 copies, one per byte column of a
// sprite: their pointer tables differ), the stack page ($d509/$d50a) to the page of the 7 sprite columns' RAM being drawn, S = 5 (an IRQ and an NMI: 6 bytes, the first 6 bytes of the top sprite = pixel rows 0
// and 1, under the top border); the seam IRQs of spike 1 run all the time. 21 passes (7 sprites x 3 byte columns), 40 iterations of 8 pixels (4 columns x 2 rows) each; the pixels are textures of two copies
// (E for the columns 0, 2 of a byte, O for 1, 3: tools/sprmodel.mjs), the rows 2..81 of the 84 (hidden: 0, 1; 82, 83 unused). Then the sprite pages are read back from VICE and compared with the plain packer.
//   env: PAL=1
import { writeFileSync } from 'fs';
import { resolve } from 'path';
import { assemble } from './asm.mjs';
import { session } from './vice.mjs';
await import('../vendor/lest/src/d64lib.js');
const [outPrefix = 'mjs/build/sprdraw'] = process.argv.slice(2);
const hx = n => '$' + n.toString(16);
const W = 6, YS = 3, Y0 = 46, YK = k => Y0 + 42 * k;
const d018 = k => ((k << 4) | 0x04);
const regs = [0, 1, 2, 3, 4, 5, 6].map(c => hx(0xd001 + 2 * c));
// ---------------------------------------------------------------- the display: spike 1's IRQ chain
const handler = (name, next, nextLine, o) => {
  let s = `${name}: sta ${name}a+1\n        stx ${name}x+1\n`;
  if (o.d018 !== undefined) s += `        lda #${o.d018}\n        sta $d018\n`;
  if (o.y !== undefined) {
    if (o.wait) s += `        ldx #${o.wait}\n${name}w: dex\n        bne ${name}w\n`;
    s += `        lda #${o.y}\n` + regs.map(r => `        sta ${r}\n`).join('');
  }
  s += `        lda #${nextLine}\n        sta $d012\n        lda #<${next}\n        sta $fffe\n        lda #>${next}\n        sta $ffff\n        asl $d019\n${name}x: ldx #0\n${name}a: lda #0\n        rti\n`;
  return s;
};
const chain = [['hY1', 47, { y: YK(1) }], ['hS1', YK(1), { d018: d018(1), y: YK(2), wait: W }], ['hS2', YK(2), { d018: d018(2), y: YK(3), wait: W }], ['hS3', YK(3), { d018: d018(3), y: YK(0), wait: W }], ['hS0', 216, { d018: d018(0) }]];
let hs = ''; chain.forEach(([n, , o], i) => { const nx = chain[(i + 1) % chain.length]; hs += handler(n, nx[0], nx[1], o); });
// ---------------------------------------------------------------- the data
const E = (p, q) => (p << 6) | (q << 2), O = (p, q) => (p << 4) | q;
let seed = 12345; const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) >> 16 & 3;
const NT = 16, tex = Array.from({ length: NT }, () => { const a = Array.from({ length: 32 }, () => [rnd(), rnd()]); a.push([1, 1], [2, 2]); return a; });     // 32 pairs, ceiling, floor
const colTex = x => (x * 5 + 3) % NT, colH = x => 8 + ((x * 13) % 25);
const idx = (x, j) => { const H = colH(x), top = 20 - (H >> 1); if (j < top) return 32; if (j >= top + H) return 33; return Math.floor(32 * (j - top) / H); };
const rowOff = r => 64 * Math.floor(r / 21) + 3 * (r % 21);
const TEXE = 0x8000, TEXO = 0x9000, XL1 = 0xa000, XL2 = 0xa100, XL3 = 0xa200, IDX = 0xb000, MZP = 0x3000, SPR = 0x6000, RETV = 0x2f00, DONE = 0x2f02, SAV = 0x2f03;
// ---------------------------------------------------------------- the kernel (assembled at its zero page address, two passes for the zero page forms of the self-modified stores)
const kern = (xto, xbo) => `
XTO = ${xto}
XBO = ${xbo}
* = $10
loop:
za:     ldy $ff00,x
ta:     lda $ff00,y
zb:     ldy $ff00,x
tb:     ora $ff00,y
        sta XTO
        sta XBO
zc:     ldy $ff00,x
tc:     lda $ff00,y
zd:     ldy $ff00,x
td:     ora $ff00,y
        tay
        and #$f0
xt:     ora ${hx(XL1)}
        sta ($60,x)
        lda ${hx(XL2)},y
xb:     ora ${hx(XL3)}
        sta ($b0,x)
        dex
        dex
        bpl loop
        jmp (${hx(RETV)})
kend:
`;
let kr = assemble(kern(0xff, 0xff).split('\n'), { origin: 0x10 });
kr = assemble(kern(kr.labels.get('xt') + 1, kr.labels.get('xb') + 1).split('\n'), { origin: 0x10 });
const KL = n => kr.labels.get(n), KEND = KL('kend');
if (KEND > 0x60) throw new Error('kernel too long ' + KEND.toString(16));
// ---------------------------------------------------------------- the passes
const passes = [];
for (let s = 0; s < 7; s++) for (let b = 0; b < 3; b++) passes.push({ s, b, cols: [0, 1, 2, 3].map(k => 12 * s + 4 * b + k) });
let main = '';
passes.forEach((p, n) => {
  const [c0, c1, c2, c3] = p.cols, B = IDX + n * 160;
  const ops = [['za', B], ['zb', B + 1], ['zc', B + 80], ['zd', B + 81], ['ta', TEXE + 64 * colTex(c2)], ['tb', TEXO + 64 * colTex(c3)], ['tc', TEXE + 64 * colTex(c0)], ['td', TEXO + 64 * colTex(c1)]];
  main += `        lda #${SPR >> 8 | 0}+${p.s}\n        sta $d509\n        lda #0\n        sta $d50a\n        lda #${(MZP >> 8) + p.b}\n        sta $d507\n        lda #0\n        sta $d508\n`;
  for (const [l, a] of ops) main += `        lda #${a & 255}\n        sta ${hx(KL(l) + 1)}\n        lda #${a >> 8}\n        sta ${hx(KL(l) + 2)}\n`;
  main += `        lda #<ret${n}\n        sta ${hx(RETV)}\n        lda #>ret${n}\n        sta ${hx(RETV + 1)}\n        ldx #78\n        jmp $0010\nret${n}:\n`;
});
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
        lda #${d018(0)}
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
lp:     tsx
        stx ${hx(SAV)}
        ldx #5
        txs
${main}        lda #1
        sta $d509
        lda #0
        sta $d50a
        sta $d507
        sta $d508
        ldx ${hx(SAV)}
        txs
        lda #1
        sta ${hx(DONE)}
${process.env.LOOP === '1' ? '        jmp lp' : ''}
done:   jmp done
${hs}`;
const r = assemble(L.split('\n'), { origin: 0x1c01 });
const LP = r.labels.get('lp');
if (r.hi >= MZP - 0x100) throw new Error('code reaches the data: ' + r.hi.toString(16));
// pointer tables of the display ($4000 block 1: tables k at $4000 + k * $400 + $3f8), sprite pages
for (let k = 0; k < 4; k++) for (let c = 0; c < 7; c++) r.mem[0x4000 + k * 0x400 + 0x3f8 + c] = ((SPR + c * 0x100 - 0x4000) >> 6) + k;
r.mem[0x7fff] = 0; r.mem[0x79ff] = 0;
// the kernel copies: code at $10, the pointer tables (lo, 1) at $60 (top rows) and $b0 (bottom rows) of each page
for (let b = 0; b < 3; b++) {
  const pg = MZP + 0x100 * b;
  for (let a = 0x10; a < KEND; a++) r.mem[pg + a] = kr.mem[a];
  for (let j = 0; j < 40; j++) { const rt = 2 + 2 * j; r.mem[pg + 0x60 + 2 * j] = rowOff(rt) + b; r.mem[pg + 0x61 + 2 * j] = 1; r.mem[pg + 0xb0 + 2 * j] = rowOff(rt + 1) + b; r.mem[pg + 0xb1 + 2 * j] = 1; }
}
// tables
for (let v = 0; v < 256; v++) { r.mem[XL1 + v] = v >> 4; r.mem[XL2 + v] = (v & 15) << 4; r.mem[XL3 + v] = v & 15; }
for (let t = 0; t < NT; t++) for (let i = 0; i < 34; i++) { r.mem[TEXE + 64 * t + i] = E(...tex[t][i]); r.mem[TEXO + 64 * t + i] = O(...tex[t][i]); }
passes.forEach((p, n) => {
  const [c0, c1, c2, c3] = p.cols;
  for (let j = 0; j < 40; j++) { const B = IDX + n * 160; r.mem[B + 2 * j] = idx(c2, j); r.mem[B + 2 * j + 1] = idx(c3, j); r.mem[B + 80 + 2 * j] = idx(c0, j); r.mem[B + 81 + 2 * j] = idx(c1, j); }
});
const end = IDX + 21 * 160;
const prg = Buffer.concat([Buffer.from([0x01, 0x1c]), Buffer.from(r.mem.subarray(0x1c01, end))]);
const d = D64.createEmpty('sprdraw', '1a'); d.writeFile('SPRDRAW', new Uint8Array(prg), D64.FILE_TYPE_PRG);
const d64 = resolve(outPrefix + '.d64'); writeFileSync(d64, Buffer.from(d.toBlob ? new Uint8Array(await d.toBlob().arrayBuffer()) : d.data));
console.log(`code ends $${r.hi.toString(16)}, kernel $10-$${(KEND - 1).toString(16)} (${KEND - 0x10} bytes)`);
// ---------------------------------------------------------------- the expected sprite pages: the plain packer
const want = new Uint8Array(7 * 256), drawn = new Uint8Array(7 * 256);
for (let x = 0; x < 84; x++) {
  const s = Math.floor(x / 12), xp = x - 12 * s, t = tex[colTex(x)];
  for (let j = 0; j < 40; j++) {
    const [pp, qq] = t[idx(x, j)];
    for (const [rr, v] of [[2 + 2 * j, pp], [3 + 2 * j, qq]]) { const o = s * 256 + rowOff(rr) + (xp >> 2); want[o] |= v << (6 - 2 * (xp & 3)); drawn[o] = 1; }
  }
}
let res;
for (let attempt = 0; attempt < 3 && !res; attempt++) {
  try {
    res = await session(d64, async mon => {
      if (process.env.LOOP === '1') {       // LOOP=1: the draw repeats; the stopwatch over 20 of them
        await mon.cmd(`break ${LP.toString(16)}`); await mon.cmd('x'); await mon.cmd('stopwatch reset');
        for (let i = 0; i < 20; i++) await mon.cmd('x');
        const sw = /Stopwatch:\s+(\d+)/.exec(await mon.cmd('stopwatch'));
        console.log(`a full draw (21 passes of 40 iterations), with the seam IRQs and the sprite DMA: ${Math.round(+sw[1] / 20)} cycles`);
        process.exit(0);
      }
      const done = (await mon.mem(DONE, 1))[0], got = await mon.mem(SPR, 7 * 256);
      return { done, got };
    }, { settleMs: 9000, label: 'sprdraw' });
  } catch (e) { console.log('retry:', e.message); }
}
if (!res) { console.log('NO RESULT'); process.exit(1); }
let bad = 0, other = 0; const first = [];
for (let i = 0; i < want.length; i++) {
  const row = Math.floor((i & 255) / 3);                    // not exact outside the 63 bytes of a sprite, only used to skip the stack bytes
  if (drawn[i]) { if (res.got[i] !== want[i]) { bad++; if (first.length < 8) first.push(`${hx(SPR + i)}: ${res.got[i].toString(16)} != ${want[i].toString(16)}`); } }
  else if ((i & 255) >= 6 && res.got[i] !== 0) { other++; if (first.length < 8) first.push(`stray ${hx(SPR + i)}: ${res.got[i].toString(16)}`); }
}
console.log(`done=${res.done}; bytes drawn ${drawn.reduce((a, b) => a + b, 0)}, wrong ${bad}; stray bytes outside rows 0-1 ${other}`);
if (first.length) console.log(first.join('\n'));
console.log(res.done === 1 && bad === 0 && other === 0 ? 'PASS' : 'FAIL');
