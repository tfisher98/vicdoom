// charquad.mjs (generators) -- the tables of the CHARQUAD display (80x48 quadrant pixels as 40x24 multicolour chars), the single source: tools/charquad.mjs (the model),
// tools/cqspike.mjs and the asm (`!gen cqstride`, `!gen cqxlate`, `!gen cqcharset`) all read them from here.
//
// A texture column is stored in column-stride form: 3 copies (pair spacing p = 0, 1, 2) x (row 0 + 16 rows) = 51 bytes. One byte holds the 4 pixels one char row of the wall needs
// from this column, 2 bits each, high bit first:  top char: upper = bits 6,4  lower = bits 2,0;  bottom char (the mirror): upper = bits 7,5  lower = bits 3,1.
// Row y of copy p is (top upper = texture row y, top lower = y + p, bottom upper = 31 - (y + p), bottom lower = 31 - y); row 0 is the virtual row y = -1: ceiling above the wall's
// first row (copy 1: ceiling / floor only). A char code interleaves two columns' bits: column a in the odd positions, b in the even:
//   UL = bits 7,5   UR = bits 6,4   LL = bits 3,1   LR = bits 2,0.
export const CEIL = +(process.env.CQ_CEIL ?? 0), FLOOR = +(process.env.CQ_FLOOR ?? 0);
export const COLBYTES = 51, HMAXQ = 127;

export const cqPack = (tu, tl, bu, bl) => ((tu >> 1) << 6) | ((tu & 1) << 4) | ((tl >> 1) << 2) | (tl & 1) | ((bu >> 1) << 7) | ((bu & 1) << 5) | ((bl >> 1) << 3) | ((bl & 1) << 1);
// col: the 32 pixel values (0..3) of one texture column, top to bottom -> its 51 bytes
export const cqColumn = col => {
  const out = [];
  for (let p = 0; p < 3; p++) {
    out.push(cqPack(CEIL, p === 0 ? CEIL : col[p - 1], p === 0 ? FLOOR : col[31 - (p - 1)], FLOOR));
    for (let y = 0; y < 16; y++) out.push(cqPack(col[y], col[y + p], col[31 - (y + p)], col[31 - y]));
  }
  return out;
};
// stride table: STRIDE[k][h], char row k (0 = next to the horizon) of a wall of half-height h (display rows): the byte offset into the column
const tr = (d, h) => Math.max(0, Math.min(15, Math.floor(16 - (d + 0.5) * 16 / h)));     // texture row (0..15, 15 at the horizon) of the pixel d rows from the horizon
export const cqStrideRows = () => Array.from({ length: 12 }, (_, k) => Array.from({ length: 128 }, (_, h) => {
  const dLo = 2 * k, dUp = 2 * k + 1;
  if (h === 0 || dLo >= h) return 0;                                                     // ceiling / floor
  if (dUp >= h) { const rl = tr(dLo, h); return 17 * (rl === 0 ? 1 : 2); }                // the edge: ceiling above, the wall's first row in the lower pixel
  const rl = tr(dLo, h), ru = tr(dUp, h), diff = rl - ru, p = Math.min(2, diff);
  const y = diff > 2 ? Math.round((ru + rl - 2) / 2) : ru;
  return 17 * p + 1 + y;
}));
export const cqstride = () => cqStrideRows().flat();                                      // 12 x 128: row k at +128 k, height h at +h
export const cqxlate = () => Array.from({ length: 256 }, (_, v) => (v >> 1) & 0x55);      // column b's bottom bits to the even positions
export const cqcharset = () => {
  const out = [];
  for (let c = 0; c < 256; c++) {
    const q = (h, l) => (((c >> h) & 1) << 1) | ((c >> l) & 1), UL = q(7, 5), UR = q(6, 4), LL = q(3, 1), LR = q(2, 0);
    for (let r = 0; r < 8; r++) { const L = r < 4 ? UL : LL, R = r < 4 ? UR : LR; out.push((L << 6) | (L << 4) | (R << 2) | R); }
  }
  return out;
};
// the 4 pack tables the boot expander uses: contribution of a pixel value v to a byte as top upper / top lower / bottom upper / bottom lower
export const cqpktu = () => [0, 1, 2, 3].map(v => cqPack(v, 0, 0, 0));
export const cqpktl = () => [0, 1, 2, 3].map(v => cqPack(0, v, 0, 0));
export const cqpkbu = () => [0, 1, 2, 3].map(v => cqPack(0, 0, v, 0));
export const cqpkbl = () => [0, 1, 2, 3].map(v => cqPack(0, 0, 0, v));

// the boot expander's three copy loops (one per pair spacing p), as asm lines: for y = 0..15 the byte  TUA[y] | TLA[y+p] | BUA[31-y-p] | BLA[31-y]  into OUT[17p+1+y]
// (TUA.. are the column's 32 pixels already put through the pack tables; the bottom ones are read from the other end with Y = 31 - y), and row 0 of the copy.
export const cqexpandloops = () => {
  const L = [];
  const tuc = cqPack(CEIL, 0, 0, 0), blf = cqPack(0, 0, 0, FLOOR);
  for (let p = 0; p < 3; p++) {
    if (p === 0) L.push(`\tlda #${cqPack(CEIL, CEIL, FLOOR, FLOOR)}`);
    else L.push(`\tlda #${tuc}`, `\tora cqTLA+${p - 1}`, `\tora cqBUA+${31 - (p - 1)}`, `\tora #${blf}`);
    L.push(`\tsta cqOUT+${17 * p}`, `\tldx #0`, `\tldy #31`, `cqx_p${p}:`, `\tlda cqTUA,x`, `\tora cqTLA+${p},x`, `\tora cqBLA,y`, `\tora cqBUA-${p},y`, `\tsta cqOUT+${17 * p + 1},x`, `\tinx`, `\tdey`, `\tcpx #16`, `\tbne cqx_p${p}`);
  }
  return L;
};
