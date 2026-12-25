// charquad.mjs <textures> <walls.json> <outDir> -- model of the CHARQUAD display (80x48 quadrant pixels as 40x24 multicolour chars; a char code is 4 quadrants x 2 bits).
//   * textures -> column-stride form: per texture column 3 copies (pair spacing p = 0,1,2) x (row 0 + 16 rows) = 51 bytes
//   * stride tables: for each half-height h (0..127) and char row k (0..11 from the horizon out) the offset in the column to read
//   * the pair-drawing loop of the design, bit for bit (lax / sax / asl / and / ora / xlate), producing the screen codes
//   * the charset: char code -> 8 glyph bytes
//   * a reference renderer (floats, per pixel) from the walls the game really drew (tools/wallcap.mjs, with the texture index), and the char renderer; PNGs and error statistics
// Byte layout (from the design's loop): the TOP char takes the even bits (6,4,2,0), the BOTTOM char the odd bits (7,5,3,1); each pixel is two bits, high bit first:
//   top upper = bits 6,4   top lower = bits 2,0   bottom upper = bits 7,5   bottom lower = bits 3,1
// Char code: column a's bits sit in the odd positions, column b's in the even: UL = bits 7,5   UR = bits 6,4   LL = bits 3,1   LR = bits 2,0.
import { readFileSync, writeFileSync, mkdirSync } from 'fs';
import { deflateSync } from 'zlib';
const [texFile, wallFile, outDir] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const CEIL = +(process.env.CEIL ?? 0), FLOOR = +(process.env.FLOOR ?? 0);
const COLS = 80, ROWS = 48, HALF = 24, HMAX = 127, K = 40960, COLBYTES = 51;
// ---- textures: 26 x (4 groups of 32 rows; a byte is 4 columns, leftmost in the high bits) ----
const raw = readFileSync(texFile), NTEX = raw.length / 128;
const tex = Array.from({ length: NTEX }, (_, t) => Array.from({ length: 16 }, (_, c) => Array.from({ length: 32 }, (_, r) => (raw[t * 128 + (c >> 2) * 32 + r] >> (6 - 2 * (c & 3))) & 3)));
// ---- one texture column in column-stride form ----
const pack = (tu, tl, bu, bl) => ((tu >> 1) << 6) | ((tu & 1) << 4) | ((tl >> 1) << 2) | (tl & 1) | ((bu >> 1) << 7) | ((bu & 1) << 5) | ((bl >> 1) << 3) | ((bl & 1) << 1);
const buildColumn = (t, c) => {
  const col = tex[t][c], row = r => col[Math.max(0, Math.min(31, r))], out = [];
  for (let p = 0; p < 3; p++) {
    // row 0 = the virtual row y = -1: (ceiling, then wall row p-1) above; (the mirror of it, then floor) below
    out.push(pack(CEIL, p === 0 ? CEIL : row(p - 1), p === 0 ? FLOOR : row(31 - (p - 1)), FLOOR));
    for (let y = 0; y < 16; y++) out.push(pack(row(y), row(y + p), row(31 - (y + p)), row(31 - y)));
  }
  return out;
};
const colData = tex.map((_, t) => Array.from({ length: 16 }, (_, c) => buildColumn(t, c)));
// ---- stride tables: STRIDE[k][h] ----
const tr = (d, h) => Math.max(0, Math.min(15, Math.floor(16 - (d + 0.5) * 16 / h)));
const EDGEMODE = process.env.EDGE ?? 'rl';
const STRIDE = Array.from({ length: 12 }, (_, k) => Array.from({ length: 128 }, (_, h) => {
  const dLo = 2 * k, dUp = 2 * k + 1;
  if (h === 0 || dLo >= h) return 0;                                                   // ceiling / floor
  if (dUp >= h) { const rl = tr(dLo, h); return 17 * (rl === 0 ? 1 : 2); }              // the edge: ceiling above, the wall's first row in the lower pixel
  const rl = tr(dLo, h), ru = tr(dUp, h), diff = rl - ru, p = Math.min(2, diff);
  const y = diff > 2 ? Math.round((ru + rl - 2) / 2) : ru;
  return 17 * p + 1 + y;
}));
// ---- the design's loop, one char row of a pair: returns [topCode, bottomCode] ----
const XLATE = Array.from({ length: 256 }, (_, v) => (v >> 1) & 0x55);
const pairRow = (k, h1, h2, A, B) => {
  let a = A[STRIDE[k][h1]], xbOp, xtOp;
  xbOp = a & 0xaa; a = (a << 1) & 0xff; xtOp = a & 0xaa;                         // ldx #$aa / sax xb+1 / asl / sax xt+1
  const b = B[STRIDE[k][h2]];                                                      // lax (tex_col_b),y
  const top = (b & 0x55) | xtOp, bot = XLATE[b] | xbOp;                           // and #BTOP / ora #ATOP ;  lda xlate,x / ora #ABOT
  return [top, bot];
};
// ---- the charset: 256 chars x 8 bytes (multicolour: 4 pixels of 2 bits per row, a quadrant is 2 pixels x 4 rows) ----
const charset = Buffer.alloc(2048);
for (let c = 0; c < 256; c++) {
  const q = (h, l) => (((c >> h) & 1) << 1) | ((c >> l) & 1), UL = q(7, 5), UR = q(6, 4), LL = q(3, 1), LR = q(2, 0);
  for (let r = 0; r < 8; r++) { const L = r < 4 ? UL : LL, R = r < 4 ? UR : LR; charset[c * 8 + r] = (L << 6) | (L << 4) | (R << 2) | R; }
}
writeFileSync(`${outDir}/charset.bin`, charset);
writeFileSync(`${outDir}/stride.bin`, Buffer.from(STRIDE.flat()));
const texOut = Buffer.alloc(NTEX * 16 * 51); colData.forEach((t, i) => t.forEach((c, j) => Buffer.from(c).copy(texOut, (i * 16 + j) * 51)));
writeFileSync(`${outDir}/columns.bin`, texOut);
// ---- a rendered screen: codes[24][40] -> pixels[48][80] through the charset ----
const decode = codes => {
  const px = Array.from({ length: ROWS }, () => new Uint8Array(COLS));
  for (let cy = 0; cy < 24; cy++) for (let cx = 0; cx < 40; cx++) {
    const c = codes[cy][cx];
    for (let r = 0; r < 8; r++) { const b = charset[c * 8 + r]; px[cy * 2 + (r >> 2)][cx * 2] = (b >> 6) & 3; px[cy * 2 + (r >> 2)][cx * 2 + 1] = (b >> 2) & 3; }
  }
  return px;
};
// ---- the wall geometry the game drew ----
const D = JSON.parse(readFileSync(wallFile, 'utf8'));
const texOf = (w, t) => { const ti = Math.min(255, Math.floor(t * 256)); return w.fit === 1 ? ti >> 4 : w.fit === 2 ? (w.cols[0]?.texI ?? 0) : ((((ti >> 1) * w.len) >> 5) & 15); };
const hit = (w, c) => {
  const s = (c + 0.5 - COLS / 2) / (COLS / 2), den = w.dx - s * w.dy; if (den <= 0) return null;
  const t = (s * w.y1 - w.x1) / den; if (t < 0 || t >= 1) return null;
  const y = w.y1 + w.dy * t; if (y <= 0) return null;
  return { t, h: K / y };
};
// per column: the first wall (in the game's draw order) the ray meets
const columnsOf = walls => {
  const cols = Array.from({ length: COLS }, () => null);
  for (const w of walls) { if (!w.cols.length) continue; const tx = w.cols[0].tex;
    for (let c = 0; c < COLS; c++) { if (cols[c]) continue; const r = hit(w, c); if (r) cols[c] = { h: r.h, tex: tx, texI: texOf(w, r.t) }; } }
  return cols;
};
// reference: every pixel from the exact h of its column, the texture row at the pixel's centre
const refRender = cols => {
  const px = Array.from({ length: ROWS }, () => new Uint8Array(COLS));
  for (let c = 0; c < COLS; c++) for (let d = 0; d < HALF; d++) {
    let top = CEIL, bot = FLOOR; const w = cols[c];
    if (w && d + 0.5 < w.h) { const r = Math.max(0, Math.min(15, Math.floor(16 - (d + 0.5) * 16 / w.h))); top = tex[w.tex][w.texI][r]; bot = tex[w.tex][w.texI][31 - r]; }
    px[HALF - 1 - d][c] = top; px[HALF + d][c] = bot;
  }
  return px;
};
// the char renderer: integer heights (rounded), 20 pairs of 2 columns
const ROUND = process.env.ROUND ?? 'round';
const hInt = h => Math.max(0, Math.min(HMAX, ROUND === 'floor' ? Math.floor(h) : Math.round(h)));
const codesOf = cols => {
  const codes = Array.from({ length: 24 }, () => new Uint8Array(40));
  const blank = colData[0][0];
  for (let i = 0; i < 40; i++) {
    const a = cols[2 * i], b = cols[2 * i + 1], h1 = a ? hInt(a.h) : 0, h2 = b ? hInt(b.h) : 0;
    const A = a ? colData[a.tex][a.texI] : blank, B = b ? colData[b.tex][b.texI] : blank;
    for (let k = 0; k < 12; k++) { const [t, bo] = pairRow(k, h1, h2, A, B); codes[11 - k][i] = t; codes[12 + k][i] = bo; }
  }
  return codes;
};
const charRender = cols => decode(codesOf(cols));
// ---- PNG ----
const crcT = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = b => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type, data) => { const l = Buffer.alloc(4); l.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
const PAL = [[0, 0, 0], [92, 84, 130], [158, 148, 176], [240, 236, 224]];
const png = (panels, file, SX = 5, SY = 5) => {          // panels: array of pixel grids stacked vertically with a gap
  const W = COLS * SX, H = panels.length * (ROWS * SY + 4), rowsB = [];
  for (let y = 0; y < H; y++) {
    const pi = Math.floor(y / (ROWS * SY + 4)), yy = y - pi * (ROWS * SY + 4), line = Buffer.alloc(1 + W * 3); line[0] = 0;
    if (yy < ROWS * SY) { const g = panels[pi][Math.floor(yy / SY)]; for (let x = 0; x < W; x++) { const v = typeof g[Math.floor(x / SX)] === 'number' && g[Math.floor(x / SX)] < 4 ? PAL[g[Math.floor(x / SX)]] : [255, 0, 0]; line.set(v, 1 + x * 3); } }
    else line.fill(60, 1);
    rowsB.push(line);
  }
  const ih = Buffer.alloc(13); ih.writeUInt32BE(W, 0); ih.writeUInt32BE(H, 4); ih[8] = 8; ih[9] = 2;
  writeFileSync(file, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', deflateSync(Buffer.concat(rowsB))), chunk('IEND', Buffer.alloc(0))]));
};
export { tex, colData, STRIDE, XLATE, charset, columnsOf, codesOf, hInt, decode, pairRow, COLS, D };
// ---- run over the captured frames ----
if (!process.env.CQ_LIB) {
const cls = h => h < 6 ? 'h<6' : h < 24 ? '6..23' : 'h>=24';
const stat = {}; let tot = 0, bad = 0;
const diffGrid = (a, b) => a.map((r, y) => r.map((v, x) => v === b[y][x] ? v : 9));
D.frames.forEach((f, fi) => {
  const cols = columnsOf(f.walls), ref = refRender(cols), cq = charRender(cols);
  // per column class mismatch
  for (let c = 0; c < COLS; c++) { const k = cols[c] ? cls(cols[c].h) : 'none'; const s = stat[k] ??= { n: 0, bad: 0 }; for (let y = 0; y < ROWS; y++) { s.n++; tot++; if (ref[y][c] !== cq[y][c]) { s.bad++; bad++; } } }
  if (fi % 6 === 0) png([ref, cq, diffGrid(ref, cq)], `${outDir}/frame-${String(f.hit).padStart(4, '0')}.png`);
});
console.log(`${NTEX} textures, ${D.frames.length} frames, ${COLS}x${ROWS}; texture columns ${NTEX * 16} x ${COLBYTES} B = ${NTEX * 16 * COLBYTES} B; stride tables 12 x 128 B; charset 2048 B; rounding ${ROUND}`);
console.log('pixels that differ from the exact picture (reference: float h, texture row at the pixel centre), by the wall height class of the column:');
for (const [k, s] of Object.entries(stat)) console.log(`  ${k.padEnd(6)} ${String(s.n).padStart(8)} px  ${(100 * s.bad / s.n).toFixed(2)}% differ`);
console.log(`  all    ${String(tot).padStart(8)} px  ${(100 * bad / tot).toFixed(2)}% differ`);
}
