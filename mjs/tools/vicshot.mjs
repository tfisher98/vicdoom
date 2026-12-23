// vicshot.mjs <64k.bin> <out.png> -- render the C=128's VIC-II screen from a 64K dump: text mode with a custom charset (what vicdoom uses), multicolor chars,
// screen / charset / colours read from the dump's VIC registers ($d018, $dd00), colour RAM $d800 (the dump must have been taken with I/O visible).
import { readFileSync, writeFileSync } from 'fs';
import { execFileSync } from 'child_process';
const [bin, out, scale = '3'] = process.argv.slice(2);
const m = readFileSync(bin);
const PAL = [[0, 0, 0], [255, 255, 255], [136, 57, 50], [103, 182, 189], [139, 63, 150], [85, 160, 73], [64, 49, 141], [191, 206, 114], [139, 84, 41], [87, 66, 0], [184, 105, 98], [80, 80, 80], [120, 120, 120], [148, 224, 137], [120, 105, 196], [159, 159, 159]];
const bank = (~m[0xdd00] & 3) * 0x4000, d018 = m[0xd018], screen = bank + ((d018 >> 4) & 15) * 0x400, chars = bank + ((d018 >> 1) & 7) * 0x800;
const bg = [m[0xd021] & 15, m[0xd022] & 15, m[0xd023] & 15], mc = !!(m[0xd016] & 0x10), border = m[0xd020] & 15;
console.log(`VIC bank $${bank.toString(16)}, screen $${screen.toString(16)}, charset $${chars.toString(16)}, multicolor ${mc}, border ${border}, bg ${bg}`);
const W = 320, H = 200, px = Buffer.alloc(W * H * 3);
const put = (x, y, c) => { const o = (y * W + x) * 3; px[o] = PAL[c][0]; px[o + 1] = PAL[c][1]; px[o + 2] = PAL[c][2]; };
for (let cy = 0; cy < 25; cy++) for (let cx = 0; cx < 40; cx++) {
  const ch = m[screen + cy * 40 + cx], col = m[0xd800 + cy * 40 + cx] & 15;
  for (let r = 0; r < 8; r++) {
    const b = m[chars + ch * 8 + r];
    if (mc && col >= 8) for (let p = 0; p < 4; p++) { const v = (b >> (6 - 2 * p)) & 3; const c = v === 0 ? bg[0] : v === 1 ? bg[1] : v === 2 ? bg[2] : col & 7; put(cx * 8 + p * 2, cy * 8 + r, c); put(cx * 8 + p * 2 + 1, cy * 8 + r, c); }
    else for (let p = 0; p < 8; p++) put(cx * 8 + p, cy * 8 + r, (b >> (7 - p)) & 1 ? col & 7 | (mc ? 0 : col & 8) : bg[0]);
  }
}
const ppm = Buffer.concat([Buffer.from(`P6\n${W} ${H}\n255\n`), px]);
writeFileSync(out + '.ppm', ppm);
execFileSync('magick', [out + '.ppm', '-scale', `${+scale * 100}%`, out]);
console.log('wrote', out);
