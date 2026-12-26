// charhalf.mjs (generators) -- HALFRES=1: the CHARQUAD view as 40 bands of 4 raster lines (2 pixel rows each) instead of 24 rows of 8 lines. Every band is a 1K page of bank 1 of which the VIC
// reads 40 bytes: the first 40 (buffer 0) or the next 40 (buffer 1) -- see tools/vicspike4.mjs. The rest of the page is free: the textures, the stride tables and xlate live in it.
//
// Bank 1 (the VIC reads it with $d506 bit 6; its four 16K blocks, with the character sets at the offsets below). Pages in the order of their addresses:
//   block 1 $4000: charset $4000-$47ff, band pages $4800-$7fff (14)      block 2 $8000: charset $8000-$87ff, band pages $8800-$bfff (14)
//   block 3 $c000: band pages $c000-$cfff (4), charset $d000-$d7ff, ($d800-$dfff is I/O for the CPU), band pages $e000-$ffff (8).  40 band pages.
// Data in the pages' free bytes (offset 80 up): the textures' columns in the first 26 of the 40 pages with room (24 from $4800, then $e000, $e400), the stride rows and xlate (page aligned,
// 256 bytes each at offsets 256, 512, 768) in the 8 pages $b000-$cfff, which the disk file PCQDATA fills in one load.

export const NB = 40, R = NB / 2, NTEX = 26, HMAX = 256;
const pages = [];
for (let p = 2; p < 16; p++) pages.push(0x4000 + 0x400 * p);
for (let p = 2; p < 16; p++) pages.push(0x8000 + 0x400 * p);
for (let p = 0; p < 4; p++) pages.push(0xc000 + 0x400 * p);
for (let p = 8; p < 16; p++) pages.push(0xc000 + 0x400 * p);
export const BAND_PAGE = pages;                                           // address of the page of band j for j = index of the page (the bands use them in this order)
export const CHARSETS = [0x4000, 0x8000, 0xd000];                         // blocks 1, 2, 3
export const csOf = a => CHARSETS[((a >> 14) & 3) - 1];
export const d018Of = a => (((a >> 10) & 15) << 4) | ((((csOf(a) & 0x3fff) >> 11) & 7) << 1);
export const ddOf = a => 3 - ((a >> 14) & 3);                              // $dd00 bits 0-1 (inverted)
export const TEXPAGES = [...pages.slice(0, 24), pages[32], pages[33]];    // page of texture t
export const TABPAGES = pages.slice(24, 32);                              // $b000-$cfff
// the 16 columns of a texture inside its page: 51 bytes each, none crossing a 256-byte boundary (the (zp),y reads would cost a cycle): 3 in the first 256 bytes after the 80 of the screen, then 5 a 256
export const COLOFF = Array.from({ length: 16 }, (_, c) => c < 3 ? 80 + 51 * c : 256 * (1 + Math.floor((c - 3) / 5)) + 51 * ((c - 3) % 5));
// the stride rows k = 0..R-1 and xlate: slot s in table page s/3 at offset 256 (1 + s % 3)
const slotAddr = s => TABPAGES[Math.floor(s / 3)] + 256 * (1 + (s % 3));
export const STRIDE = Array.from({ length: R }, (_, k) => slotAddr(k));
export const XLATE = slotAddr(R);

// stride tables, 256 heights: the formulas of charquad.mjs for R rows
const tr = (d, h) => Math.max(0, Math.min(15, Math.floor(16 - (d + 0.5) * 16 / h)));
export const hrStrideRows = () => Array.from({ length: R }, (_, k) => Array.from({ length: HMAX }, (_, h) => {
  const dLo = 2 * k, dUp = 2 * k + 1;
  if (h === 0 || dLo >= h) return 0;
  if (dUp >= h) { const rl = tr(dLo, h); return 17 * (rl === 0 ? 1 : 2); }
  const rl = tr(dLo, h), ru = tr(dUp, h), diff = rl - ru, p = Math.min(2, diff);
  const y = diff > 2 ? Math.round((ru + rl - 2) / 2) : ru;
  return 17 * p + 1 + y;
}));
// the disk file PCQDATA: the 8 pages $b000-$cfff (the 80 bytes of each page's screen are zeros)
export const hrDataImage = (xlate) => {
  const img = new Uint8Array(0x2000), rows = hrStrideRows();
  rows.forEach((r, k) => img.set(r, slotAddr(k) - 0xb000));
  img.set(xlate, XLATE - 0xb000);
  return img;
};
export const DATA_ADDR = 0xb000;

// the pair loop: R unrolled rows (k = 0 next to the horizon: the top band at R-1-k, the bottom one at R+k), the stores indexed by cqCOL (the column + 0 or 40, the buffer)
export const hrdrawpair = () => {
  const L = [];
  for (let k = 0; k < R; k++) L.push(
    `\tldx cqH1`, `\tldy ${STRIDE[k]},x`, `\tlda (cqTCA),y`, `\tldx #$aa`, `\tsax cqxb${k}+1`, `\tasl`, `\tsax cqxt${k}+1`,
    `\tldx cqH2`, `\tldy ${STRIDE[k]},x`, `\tlax (cqTCB),y`, `\tldy cqCOL`, `\tand #$55`,
    `cqxt${k}:`, `\tora #0`, `\tsta ${pages[R - 1 - k]},y`,
    `\tlda ${XLATE},x`, `cqxb${k}:`, `\tora #0`, `\tsta ${pages[R + k]},y`);
  return L;
};
export const hrtexpage = () => TEXPAGES.map(a => a >> 8);
export const hrcollo = () => COLOFF.map(o => o & 255);
export const hrcolhi = () => COLOFF.map(o => o >> 8);
export const hrpagehi = () => pages.map(a => a >> 8);
// the character set of a band: a glyph's lines 0-1 are the upper pixel row (UL, UR), 2-3 the lower (LL, LR); 4-7 the same again (the normal 8-line rows)
export const hrcharset = () => {
  const out = [];
  for (let c = 0; c < 256; c++) {
    const q = (h, l) => (((c >> h) & 1) << 1) | ((c >> l) & 1), UL = q(7, 5), UR = q(6, 4), LL = q(3, 1), LR = q(2, 0);
    for (let r = 0; r < 8; r++) { const L = (r & 2) ? LL : UL, Rr = (r & 2) ? LR : UR; out.push((L << 6) | (L << 4) | (Rr << 2) | Rr); }
  }
  return out;
};

// ---- the raster interrupt chain (asm/charhalf.asm cqIrq): one IRQ before every badline we want. The handler reads $d012 (x) and loads $d018 / $dd00 / $d011 / the next compare line from tables indexed
// by x - 40; each IRQ's entry is repeated for the 4 lines x can have (the IRQ at S runs in line S+1, give or take the DMA of a badline). IRQs: line 40 (frame start: DEN on, the hidden
// 8-line row at 48 in the illegal mode), 49 (the badline of line 52: buffer 0 only: it keeps VCBASE at 0; buffer 1 lets the row run its 8 lines, VCBASE = 40), 53 + 4j before the badline of band j
// at 56 + 4j (YSCROLL = that line & 7, the band's page and VIC block), 213 (the HUD rows: not drawn yet, the illegal mode = black).
export const T0 = 40, TN = 217 - 40;
const IRQS = [40, 49, ...Array.from({ length: NB }, (_, j) => 53 + 4 * j), 213];
export const hrIrqTables = () => {
  const t18 = new Array(TN).fill(d018Of(pages[0])), tdd = new Array(TN).fill(ddOf(pages[0])), t11 = new Array(TN).fill(0x78), tnx = new Array(TN).fill(40);
  IRQS.forEach((S, n) => {
    const j = n - 2, band = j >= 0 && j < NB, pg = band ? pages[j] : pages[0], nx = IRQS[(n + 1) % IRQS.length];
    const v11 = band ? 0x18 | ((56 + 4 * j) & 7) : n === 1 ? 0x7c : 0x78;
    for (let x = S; x < S + 4; x++) { t18[x - T0] = d018Of(pg); tdd[x - T0] = ddOf(pg); t11[x - T0] = v11; tnx[x - T0] = nx; }
  });
  return { t18, tdd, t11, tnx };
};
export const hrtab18 = () => hrIrqTables().t18;
export const hrtabdd = () => hrIrqTables().tdd;
export const hrtab11 = () => hrIrqTables().t11;
export const hrtabnx = () => hrIrqTables().tnx;

// the character set of a band made at boot (asm/charhalf.asm cqInitCS): glyph c = [U U L L U U L L], U = hrnib[c >> 4], L = hrnib[c & 15]; hrnib[n]: the byte of the pixel pair (bits 3,1 | 2,0 of n)
export const hrnib = () => Array.from({ length: 16 }, (_, n) => { const L = (((n >> 3) & 1) << 1) | ((n >> 1) & 1), Rr = (((n >> 2) & 1) << 1) | (n & 1); return (L << 6) | (L << 4) | (Rr << 2) | Rr; });

// the raw textures (128 bytes each, for the transparent objects' overlay) in the 7 aligned 128-byte slots of the 4 pages $e800-$f7ff (offsets 128..1023)
export const RAW = Array.from({ length: NTEX }, (_, t) => pages[34 + Math.floor(t / 7)] + 128 * (1 + (t % 7)));
export const hrrawlo = () => RAW.map(a => a & 255);
export const hrrawhi = () => RAW.map(a => a >> 8);
