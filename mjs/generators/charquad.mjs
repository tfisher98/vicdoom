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

// the pair-drawing loop of the design as asm lines: 12 unrolled char rows (k = 0 next to the horizon; the top char at screen row 11-k, the bottom one at 12+k), for the two columns
// of a pair: heights cqH1 / cqH2 (zero page), texture columns (cqTCA) / (cqTCB), the char column cqCOL. The stores target the screen buffer CQ_SCR0; the labels cqs<k>t / cqs<k>b on
// them let cqflip retarget the code to the other buffer. 59 cycles a row.
export const cqdrawpair = () => {
  const L = [];
  for (let k = 0; k < 12; k++) L.push(
    `\tldx cqH1`, `\tldy CQ_STRIDE+${128 * k},x`, `\tlda (cqTCA),y`, `\tldx #$aa`, `\tsax cqxb${k}+1`, `\tasl`, `\tsax cqxt${k}+1`,
    `\tldx cqH2`, `\tldy CQ_STRIDE+${128 * k},x`, `\tlax (cqTCB),y`, `\tldy cqCOL`, `\tand #$55`,
    `cqxt${k}:`, `\tora #0`, `cqs${k}t:`, `\tsta CQ_SCR0+${(11 - k) * 40},y`,
    `\tlda CQ_XLATE,x`, `cqxb${k}:`, `\tora #0`, `cqs${k}b:`, `\tsta CQ_SCR0+${(12 + k) * 40},y`);
  return L;
};
// the retargeting of the 24 stores: the two buffers are $2000 apart ($0400 / $2400), so bit 5 of the high byte of every operand flips
export const cqflip = () => {
  const L = [];
  for (let k = 0; k < 12; k++) for (const w of ['t', 'b']) L.push(`\tlda cqs${k}${w}+2`, `\teor #$20`, `\tsta cqs${k}${w}+2`);
  return L;
};

// ---- the transparent objects' overlay (asm/charquad.asm _cq_overlay): a pixel's 2 bits in a char code. Quadrant q = (screen column & 1) | (row & 1) << 1: UL = bits 7,5   UR = 6,4   LL = 3,1   LR = 2,0
const QPOS = [[7, 5], [6, 4], [3, 1], [2, 0]];
export const cqspread = () => QPOS.flatMap(([h, l]) => [0, 1, 2, 3].map(v => ((v >> 1) << h) | ((v & 1) << l)));      // [q*4 + v]: the value's bits in place
export const cqnotmask = () => QPOS.map(([h, l]) => 255 ^ ((1 << h) | (1 << l)));                                         // [q]: the char code's bits that stay
export const cqrow40lo = () => Array.from({ length: 24 }, (_, r) => (r * 40) & 255);
export const cqrow40hi = () => Array.from({ length: 24 }, (_, r) => (r * 40) >> 8);
