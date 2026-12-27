// pngzoom.mjs <in.png> <out.png> <x> <y> <w> <h> <scale> [in2.png] -- crop a region of a screenshot and enlarge it (nearest); with in2 the two crops are stacked side by side
import { readFileSync, writeFileSync } from 'fs';
import { inflateSync, deflateSync } from 'zlib';
const crc = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return b => { let c = 0xffffffff; for (const x of b) c = t[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }; })();
const dec = f => {
  const b = readFileSync(f); let p = 8, W = 0, H = 0, ct = 0, bd = 8, pal = null; const idat = [];
  while (p < b.length) { const n = b.readUInt32BE(p), t = b.toString('latin1', p + 4, p + 8), d = b.subarray(p + 8, p + 8 + n); p += 12 + n;
    if (t === 'IHDR') { W = d.readUInt32BE(0); H = d.readUInt32BE(4); bd = d[8]; ct = d[9]; } else if (t === 'PLTE') pal = d; else if (t === 'IDAT') idat.push(d); }
  const raw = inflateSync(Buffer.concat(idat)), bpp = ct === 3 ? 1 : ct === 2 ? 3 : 4, stride = ct === 3 ? Math.ceil(W * bd / 8) : W * bpp, px = new Uint8Array(W * H * 3);
  const prev = new Uint8Array(stride); let cur = new Uint8Array(stride);
  const step = ct === 3 ? 1 : bpp;
  for (let y = 0, q = 0; y < H; y++) {
    const ft = raw[q++]; for (let i = 0; i < stride; i++) { const x = raw[q++], a = i >= step ? cur[i - step] : 0, up = prev[i], c = i >= step ? prev[i - step] : 0;
      cur[i] = ft === 0 ? x : ft === 1 ? x + a : ft === 2 ? x + up : ft === 3 ? x + ((a + up) >> 1) : x + (() => { const pp = a + up - c, pa = Math.abs(pp - a), pb = Math.abs(pp - up), pc = Math.abs(pp - c); return pa <= pb && pa <= pc ? a : pb <= pc ? up : c; })(); cur[i] &= 255; }
    for (let x = 0; x < W; x++) { let r, g, bl; if (ct === 3) { const v = bd === 8 ? cur[x] : (cur[x * bd >> 3] >> (8 - bd - (x * bd & 7))) & ((1 << bd) - 1); [r, g, bl] = [pal[v * 3], pal[v * 3 + 1], pal[v * 3 + 2]]; } else [r, g, bl] = [cur[x * bpp], cur[x * bpp + 1], cur[x * bpp + 2]]; px.set([r, g, bl], (y * W + x) * 3); }
    prev.set(cur);
  }
  return { W, H, px };
};
const enc = (W, H, px) => { const rows = Buffer.alloc((W * 3 + 1) * H); for (let y = 0; y < H; y++) { rows[y * (W * 3 + 1)] = 0; Buffer.from(px.buffer, y * W * 3, W * 3).copy(rows, y * (W * 3 + 1) + 1); }
  const ch = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const ih = Buffer.alloc(13); ih.writeUInt32BE(W, 0); ih.writeUInt32BE(H, 4); ih[8] = 8; ih[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), ch('IHDR', ih), ch('IDAT', deflateSync(rows)), ch('IEND', Buffer.alloc(0))]); };
const [inp, out, x, y, w, h, s, in2] = process.argv.slice(2), X = +x, Y = +y, Wc = +w, Hc = +h, S = +s;
const imgs = [dec(inp), ...(in2 ? [dec(in2)] : [])], gap = 8, OW = imgs.length * Wc * S + (imgs.length - 1) * gap, OH = Hc * S, o = new Uint8Array(OW * OH * 3).fill(128);
imgs.forEach((im, k) => { for (let j = 0; j < OH; j++) for (let i = 0; i < Wc * S; i++) { const sx = X + (i / S | 0), sy = Y + (j / S | 0); if (sx < im.W && sy < im.H) o.set(im.px.subarray((sy * im.W + sx) * 3, (sy * im.W + sx) * 3 + 3), (j * OW + k * (Wc * S + gap) + i) * 3); } });
writeFileSync(out, enc(OW, OH, o)); console.log('wrote', out, OW, OH);
