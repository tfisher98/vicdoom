// charhalf.mjs (generators) -- HALFRES=1: the CHARQUAD view as 40 bands of 4 raster lines (2 pixel rows each) instead of 24 rows of 8 lines. Every band is a 1K page of bank 1 of which the VIC
// reads 40 bytes: the first 40 (buffer 0) or the next 40 (buffer 1) -- see tools/vicspike4.mjs. The rest of the page is free: the textures, the stride tables and xlate live in it.
//
// Bank 1 (the VIC reads it with $d506 bit 6; its four 16K blocks, with the character sets at the offsets below). Pages in the order of their addresses:
//   block 1 $4000: band pages $4000-$4fff (4), charset $5000-$57ff, band pages $5800-$7fff (10)      block 2 $8000: the same at $8000/$9000/$9800
//   block 3 $c000: band pages $c000-$cfff (4), charset $d000-$d7ff, ($d800-$dfff is I/O for the CPU), band pages $e000-$ffff (8).  40 band pages.
// Data in the pages' free bytes (offset 80 up): the textures' columns in the first 26 of the 40 pages with room (24 from $4000, then $e000, $e400), the stride rows and xlate (page aligned,
// 256 bytes each at offsets 256, 512, 768) in the 8 pages $b000-$cfff, which the disk file PCQDATA fills in one load.

export const NB = 40, R = NB / 2, NTEX = 26, HMAX = 256;
const pages = [];
for (let p = 0; p < 16; p++) if (p < 4 || p > 5) pages.push(0x4000 + 0x400 * p);
for (let p = 0; p < 16; p++) if (p < 4 || p > 5) pages.push(0x8000 + 0x400 * p);
for (let p = 0; p < 4; p++) pages.push(0xc000 + 0x400 * p);
for (let p = 8; p < 16; p++) pages.push(0xc000 + 0x400 * p);
export const BAND_PAGE = pages;                                           // address of the page of band j for j = index of the page (the bands use them in this order)
export const CHARSETS = [0x5000, 0x9000, 0xd000];                         // blocks 1, 2, 3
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
  const o = hrObjTables(); img.set(o.mask, MASKT - 0xb000); img.set(o.xltop, XLTOP - 0xb000); img.set(o.xlbot, XLBOT - 0xb000);
  return img;
};
export const DATA_ADDR = 0xb000;

// the pair loop: R unrolled rows (k = 0 next to the horizon: the top band at R-1-k, the bottom one at R+k), the stores indexed by cqCOL (the column + 0 or 40, the buffer). The code runs from the outermost row (the floor and the
// ceiling, k = R-1) in to the horizon (k = 0), so drawing the rows 0 .. m-1 is a late entry (cqdp<m> is the start of the row m-1; cqdp0 is the rts after the row 0), with nothing to patch: only a range that does not end at the horizon
// needs an early exit (an rts over the first byte of the row after the last one to run, cqdp<a> for the rows a .. )
export const hrdrawpair = () => {
  const L = [];
  for (let k = R - 1; k >= 0; k--) L.push(
    `cqdp${k + 1}:`, `\tldx cqH1`, `\tldy ${STRIDE[k]},x`, `\tlda (cqTCA),y`, `\tldx #$aa`, `\tsax cqxb${k}+1`, `\tasl`, `\tsax cqxt${k}+1`,
    `\tldx cqH2`, `\tldy ${STRIDE[k]},x`, `\tlax (cqTCB),y`, `\tldy cqCOL`, `\tand #$55`,
    `cqxt${k}:`, `\tora #0`, `\tsta ${pages[R - 1 - k]},y`,
    `\tlda ${XLATE},x`, `cqxb${k}:`, `\tora #0`, `\tsta ${pages[R + k]},y`);
  L.push('cqdp0:');      // after the row 0: the routine's rts
  return L;
};
export const hrtexpage = () => OBJPAGES.map(a => a >> 8);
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
// by the line the IRQ was set for, S (it reads $d012 = S: the handler is entered at most 7 + 7 cycles into the line, and the lines of the chain are no badlines); the next IRQ is 4 lines on (sbx), so the
// chain is uniform: IRQs at 47 (frame start: DEN on, the hidden 8-line row at 48 in the illegal mode), 51 (the badline of line 52: buffer 0 only: it keeps VCBASE at 0; buffer 1 lets the row run its 8 lines,
// VCBASE = 40), 55 + 4j, the line before the badline of band j at 56 + 4j (YSCROLL = that line & 7, the band's page and VIC block), 215 (the HUD rows: not drawn yet, the illegal mode = black; the frame's last: next is 47).
// The entry of IRQ S is at S - T0 (the handler indexes by S + 4; the stores land at the start of the next line).
export const T0 = 47, TN = 215 - 47 + 1;
const IRQS = [47, 51, ...Array.from({ length: NB }, (_, j) => 55 + 4 * j), 215];
export const hrIrqTables = () => {
  const t18 = new Array(TN).fill(d018Of(pages[0])), tdd = new Array(TN).fill(ddOf(pages[0])), t11 = new Array(TN).fill(0x78);
  IRQS.forEach((S, n) => {
    const j = n - 2, band = j >= 0 && j < NB, pg = band ? pages[j] : pages[0];
    t18[S - T0] = d018Of(pg); tdd[S - T0] = ddOf(pg);
    t11[S - T0] = band ? 0x18 | ((56 + 4 * j) & 7) : n === 1 || n === IRQS.length - 1 ? 0x7c : 0x78;
  });
  return { t18, tdd, t11 };
};
// the three tables interleaved in one page (the handler's X = S + 4, S = 47, 51, ...: stride 4): the entry of IRQ S at S + 4 is , +1 , +2 ; the array starts at a page, so
// 'lda tab,x' / 'lda tab+1,x' / 'lda tab+2,x' never cross a page. The last IRQ (215) is read with X = S: tab+4, tab+5, tab+6
// The raster IRQs 47 and 215 read their entry at S + 4 (d018, dd00, d011). The NMIs (a CIA 2 timer of 8 lines, asm/charhalf.asm cqNmi) are one for two bands, 2k and 2k + 1, in the line before the badline
// of band 2k (X = $d012 = 55 + 8k): the entry at X has d018 (page of band 2k), dd00 (the block of both pages: a pair does not cross a block), d011 (YSCROLL 0, the badline of 56 + 8k), d011 (YSCROLL 4, the
// badline 4 lines on), d018 (the page of band 2k + 1); the handler waits through the badline of band 2k between the third store and the fourth.
export const hrtab = () => {
  const t = hrIrqTables(), a = new Array(256).fill(0);
  for (const S of [47, 215]) { const p = S + 4; a[p] = t.t18[S - T0]; a[p + 1] = t.tdd[S - T0]; a[p + 2] = t.t11[S - T0]; }
  for (let k = 0; k < NB / 2; k++) {
    const X = 55 + 8 * k, p0 = pages[2 * k], p1 = pages[2 * k + 1];
    if (ddOf(p0) !== ddOf(p1)) throw new Error(`bands ${2 * k} and ${2 * k + 1} are in different VIC blocks`);
    a[X] = d018Of(p0); a[X + 1] = ddOf(p0); a[X + 2] = 0x18 | ((56 + 8 * k) & 7); a[X + 3] = 0x18 | ((60 + 8 * k) & 7); a[X + 4] = d018Of(p1);
  }
  return a.slice(0, 224);
};

// the character set of a band made at boot (asm/charhalf.asm cqInitCS): glyph c = [U U L L U U L L], U = hrnib[c >> 4], L = hrnib[c & 15]; hrnib[n]: the byte of the pixel pair (bits 3,1 | 2,0 of n)
// then the automap's (offset 16): the 8 bits of a char code are a 4x2 array of single-colour pixels (bits 7-4 the upper row left to right, 3-0 the lower), each pixel 2 dots wide: hrnib[16 + n] = the glyph line of four pixels
export const hrnib = () => [...Array.from({ length: 16 }, (_, n) => { const L = (((n >> 3) & 1) << 1) | ((n >> 1) & 1), Rr = (((n >> 2) & 1) << 1) | (n & 1); return (L << 6) | (L << 4) | (Rr << 2) | Rr; }),
  ...Array.from({ length: 16 }, (_, n) => [0, 1, 2, 3].reduce((b, p) => b | (((n >> (3 - p)) & 1) ? 3 << (6 - 2 * p) : 0), 0))];
// the automap's pixel (x, y), x 0..159, y 0..79: bit cqAmBit[(y & 1) * 4 + (x & 3)] of the code in column x >> 2, band y >> 1
export const CQ_ROWS = 0x0d00;      // per height (256): 4 * the rows of a pair that hold anything (the outermost nonblank row + 1), from the stride rows: bank 1's own RAM, made at boot (asm/cqexpand.asm cqx_rows)
const hrRowCount = () => { const rows = hrStrideRows(); return Array.from({ length: HMAX }, (_, h) => { let n = 0; for (let k = 0; k < R; k++) if (rows[k][h]) n = k + 1; return n; }); };
export const hrrows = () => hrRowCount().map(n => 4 * n);      // the entry's offset in cqDrawPairW's jump table (4 bytes an entry): 4 * the rows
export const TALL = hrRowCount().findIndex(n => n === R);        // the first height that fills all the rows (every taller one does too)
if (!hrRowCount().slice(TALL).every(n => n === R)) throw new Error('the rows of the stride tables are not monotone in the height');
export const CQ_FNB = 0x0c00;      // per cell (the pair's column + 0 or 40, the buffer): the rows of the pair (from the horizon) that hold something, in bank 1's own RAM (asm/charhalf.asm cqFnb)
export const hramclear = () => [`	sta ${CQ_FNB},x`, ...pages.map(a => `	sta ${a},x`)];                      // the automap's clear: one store to each page, X = the column
export const hrambit = () => [0x80, 0x40, 0x20, 0x10, 0x08, 0x04, 0x02, 0x01];

// ---- the colour of a column pair --------------------------------------------------------------------------------------------------------------------------------------------------------------------
// The patterns of a pixel: 00 = $d021 (black), 01 = $d022 (yellow), 10 = $d023 (blue), 11 = the colour RAM cell of the char column (a pair of view columns): its colour is chosen per texture (the cell is 8 + the colour).
// The game's textures (the file `textures`, asm/textures.asm) have 10 = orange and 11 = blue: here the orange is pattern 11 (the colour of the column) and the blue pattern 10 (the same for all), so a texture is recoded:
const RED = 2, WHITE = 1, CYAN = 3, PURPLE = 4, GREEN = 5;
const SAME = [0, 1, 3, 2];                                                                                              // old pattern -> new: orange <-> blue
// regions of the sheets with their own recode (rows counted from the top of the sheet, columns from the left): the health kit (sheet 23, rows 0-7, columns 0-7: yellow -> white (the column's colour), orange (its cross) -> yellow,
// blue stays blue), the basic armor (sheet 22, rows 16-23: yellow -> green (the column's colour)) and the combat armor (rows 24-31: its blue -> cyan (the column's colour), its orange -> blue)
const RECODE = [{ t: 23, r0: 0, r1: 7, c0: 0, c1: 7, map: [0, 3, 1, 2] }, { t: 22, r0: 16, r1: 23, c0: 0, c1: 15, map: [0, 3, 1, 2] }, { t: 22, r0: 24, r1: 31, c0: 0, c1: 15, map: [0, 1, 2, 3] }];
export const hrRecode = raw => {
  const out = Uint8Array.from(raw);
  for (let t = 0; t < raw.length / 128; t++) for (let r = 0; r < 32; r++) for (let c = 0; c < 16; c++) {
    const reg = RECODE.find(g => g.t === t && r >= g.r0 && r <= g.r1 && c >= g.c0 && c <= g.c1), map = reg ? reg.map : SAME;
    const i = t * 128 + (c >> 2) * 32 + (31 - r), sh = 6 - 2 * (c & 3);
    out[i] = (out[i] & ~(3 << sh)) | (map[(raw[i] >> sh) & 3] << sh);
  }
  return out;
};
// the original's texture bytes: the !byte lines of asm/textures.asm
export const hrtextures = () => {
  const src = readFileSync(new URL('../asm/textures.asm', import.meta.url), 'utf8'), v = [];
  for (const l of src.split('\n')) { const m = /^\s*!byte\s+(.*)$/.exec(l); if (m) v.push(...m[1].split(',').map(s => +s.trim())); }
  if (v.length !== NTEX * 128) throw new Error(`textures.asm: ${v.length} bytes, ${NTEX * 128} expected`);
  return [...hrRecode(Uint8Array.from(v))];
};
// the colour RAM cell of the pair per wall-format texture (the set textures 26..33 never come through drawColumn, padded) and per object type: the demons' textures purple, the others red; the armors and the health kit have their own
export const TEX_COL = Object.fromEntries([14, 15, 16].map(t => [t, PURPLE]));
export const TYPE_COL = { 5: GREEN, 6: CYAN, 8: WHITE, 10: WHITE, 11: CYAN, 22: PURPLE };	// the armors, the health kit, the key cards of the yellow-bodied (10) and blue-bodied (11) sprites, and the demon corpse (purple like the living demon)
// per page / 1K ($00-$3f; the window texture's page $0800 has the colour of the texture 1's): the cell of the texture whose page it is (walls and enemies, the textures 0-25; red where there is none; $08, colour 0, for a texture without a pixel of the pattern 11: the cell has no colour yet)
export const hrpgcol = () => { const raw = recoded(), v = new Array(0x40).fill(8 + RED); TEXPAGES.forEach((a, t) => { v[a >> 10] = hasCol(raw, t, 0, 31, 0, 15) ? 8 + (TEX_COL[t] ?? RED) : 0x08; }); v[WINPAGE >> 10] = v[TEXPAGES[1] >> 10]; return v; };
// A texture (or object piece) with no pixel of the pattern 11 has no colour of its own: its cell is $ff (negative), and the pass and the object draw leave the cell as it is
const NOCOL = 0xff;
export const T_SX = [0, 0, 0, 0, 0, 0, 0, 0, 0, 8, 0, 8, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];      // enemy.asm texFrameStartX: the half width types draw the left or the right 8 columns
const recoded = () => Uint8Array.from(hrtextures());
const pix = (raw, t, r, c) => (raw[t * 128 + (c >> 2) * 32 + (31 - r)] >> (6 - 2 * (c & 3))) & 3;
const hasCol = (raw, t, r0, r1, c0, c1) => { for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) if (pix(raw, t, r, c) === 3) return true; return false; };
// the first lit row (pattern other than 00) of each column of each piece of the object sets, from the top of the piece's rows (0 .. ht - 1), $ff if the column is blank: [set * 32 + half * 16 + column]. The pieces are in PIECES (piece 2 s + half)
export const hrfirstlit = () => { const raw = recoded(), v = new Array(256).fill(0xff);
  for (let p = 0; p < 2 * NSET; p++) { const pc = PIECES[p]; if (!pc) continue;
    for (let c = 0; c < 16; c++) { if (c >= pc.w) continue; let top = -1; for (let r = 0; r < pc.ht; r++) if (pix(raw, pc.t, 31 - (pc.sy + r), c) !== 0) top = r; if (top >= 0) v[(p >> 1) * 32 + (p & 1) * 16 + c] = pc.ht - 1 - top; } }
  return v; };
export const hrtypecol = () => { const raw = recoded(); return Array.from({ length: 27 }, (_, ty) => { if (!T_HT[ty]) return 8 + RED; const r1 = 31 - T_SY[ty], w = T_W[ty] || 16; return hasCol(raw, T_TEX[ty], r1 - T_HT[ty] + 1, r1, T_SX[ty], Math.min(15, T_SX[ty] + w - 1)) ? 8 + (TYPE_COL[ty] ?? RED) : NOCOL; }); };


// ---- the transparent objects (items, barrels, corpses, lamps) -- the wall storage format, with partial-height textures --------------------------------------------------------------------------------
// Every object stands on the floor: its piece of a sprite sheet (sheet t, rows sy .. sy + ht - 1 counted from the bottom of the sheet, width w columns) is drawn from the floor line up at the wall's scale
// (32 texture rows = 2 h pixel rows), so a piece of at most 16 rows is entirely below the horizon: it only touches the lower page of each row pair. Such pieces are stored RE-ANCHORED, 16 rows at most,
// in one half of a texture of the wall format (the same 3 x 17 byte columns, the same stride tables):
//   half 0 (bottom-stored): the piece upright, its bottom row at the texture's row 31 (bottom view: the odd bits of the column bytes, the lower page of a wall's row pair);
//   half 1 (top-stored):    the piece upside down, its bottom row at the texture's row 0 (top view: the even bits; the lower page shows it upright).
// A texture holds one piece in each half, so the 16 unique pieces of the 22 transparent object types are 8 textures (the object sets, texture numbers 26..33); type 26 (a full-height sheet) is the wall texture 25.
// The object sets are made at boot from the sheets (asm/cqexpand.asm). The pages of the sheets 19 20 22 23 24, which are not walls (walls use 0..7, enemies 8..18, type 13 the sheet 21), and 3 of the pages
// that held the raw copies, are the sets' pages.
export const NSET = 8;
export const T_TEX = [8, 11, 14, 17, 11, 22, 22, 23, 23, 23, 23, 23, 24, 21, 24, 22, 20, 23, 22, 20, 20, 20, 20, 19, 20, 19, 25];    // enemy.asm texFrameTexture, the original
export const T_SY = [0, 0, 0, 0, 0, 8, 0, 8, 24, 24, 16, 16, 16, 0, 0, 16, 24, 0, 24, 0, 0, 8, 16, 0, 24, 16, 0];                       // texFrameStartY (from the bottom of the sheet)
export const T_HT = [0, 0, 0, 0, 0, 8, 8, 8, 8, 8, 8, 8, 16, 0, 16, 4, 8, 8, 8, 8, 8, 8, 8, 16, 8, 16, 32];                              // texFrameHeight
export const T_W = [0, 0, 0, 0, 0, 16, 16, 16, 16, 16, 16, 16, 16, 0, 16, 16, 16, 16, 16, 16, 16, 16, 16, 16, 16, 16, 16];                   // the columns of the sheet stored: all 16 (the half width types 8..11 draw the left or the right 8 of them, texFrameStartX is added to the column by drawObject)
export const OBJ_TYPES = Array.from({ length: 27 }, (_, i) => i).filter(i => T_HT[i] > 0 && i !== 13);                              // the transparent ones
export const OBJ_FULL = 26;
// the unique pieces, in the order of their first type; piece p is in set p >> 1, half p & 1
export const PIECES = [], PIECE_OF = {};
for (const ty of OBJ_TYPES) {
  if (T_HT[ty] > 16) continue;
  const key = [T_TEX[ty], T_SY[ty], T_HT[ty], T_W[ty]].join(','); let p = PIECES.findIndex(q => q.key === key);
  if (p < 0) { p = PIECES.length; PIECES.push({ key, t: T_TEX[ty], sy: T_SY[ty], ht: T_HT[ty], w: T_W[ty] }); }
  PIECE_OF[ty] = p;
}
if (PIECES.length > 2 * NSET) throw new Error(`${PIECES.length} pieces, ${2 * NSET} halves`);
export const SETPAGES = [pages[19], pages[20], pages[22], pages[23], pages[32], pages[34], pages[35], pages[36]];
export const NOWALL = [19, 20, 22, 23, 24];                                                                                       // the sheets whose pages are the first sets': not expanded as walls
export const WINPAGE = 0x0800;                                                                                                        // the window face texture (number 34): bank 1's own RAM below $4000 (the common RAM is 1K: $0400-$23ff and $3000-$3fff are empty)
export const OBJPAGES = [...TEXPAGES, ...SETPAGES, WINPAGE];                                                                                // page of texture t, t = 26 + set for the sets
export const BLANK = pages[37] + 80;                                                                                                // 51 zero bytes: the missing partner of a lone column
// per type: the texture (the set texture 26 + s, or 25), the half code (0 bottom-stored, 16 top-stored, as the sy of a sheet piece) and the height; the original values for the other types
export const objTex = ty => OBJ_FULL === ty ? 25 : PIECE_OF[ty] !== undefined ? 26 + (PIECE_OF[ty] >> 1) : T_TEX[ty];
export const objHalf = ty => PIECE_OF[ty] !== undefined ? (PIECE_OF[ty] & 1) * 16 : T_SY[ty];
export const hrtftex = () => Array.from({ length: 27 }, (_, ty) => objTex(ty));
export const hrtfsy = () => Array.from({ length: 27 }, (_, ty) => objHalf(ty));
// the pixel column (32 values, top row first) of set s, column c, from the sheets' pixels tex[t][col][row top first]
export const setPixels = (tex, s, c) => {
  const px = new Array(32).fill(0);
  for (let half = 0; half < 2; half++) {
    const pc = PIECES[2 * s + half]; if (!pc || c >= pc.w) continue;
    for (let r = 0; r < pc.ht; r++) { const v = tex[pc.t][c][31 - (pc.sy + r)]; px[half === 0 ? 31 - r : r] = v; }
  }
  return px;
};

// the tables of the object drawing, in the table pages with the stride rows and xlate (slots R + 1..R + 3, page aligned): MASKT[code] = 11 for every pixel pair of the code that is not 00 (the pixels that are
// drawn), XLTOP[v] = (v << 1) & $aa (a column's top bits to the left pixels' positions), XLBOT[v] = v & $aa (its bottom bits: already there)
export const MASKT = slotAddr(R + 1), XLTOP = slotAddr(R + 2), XLBOT = slotAddr(R + 3);
// the pixel column (32 values) of piece p upright with its bottom at row 31, whichever half it is stored in: the reference a top-stored piece must be drawn as (tools/hrcheck.mjs)
export const piecePixels = (tex, p, c) => {
  const px = new Array(32).fill(0), pc = PIECES[p]; if (!pc || c >= pc.w) return px;
  for (let r = 0; r < pc.ht; r++) px[31 - r] = tex[pc.t][c][31 - (pc.sy + r)];
  return px;
};
export const maskOf = c => { let m = 0; for (const [h, l] of [[7, 5], [6, 4], [3, 1], [2, 0]]) if (((c >> h) | (c >> l)) & 1) m |= (1 << h) | (1 << l); return m; };
export const hrObjTables = () => ({ mask: Array.from({ length: 256 }, (_, c) => maskOf(c)), xltop: Array.from({ length: 256 }, (_, v) => (v << 1) & 0xaa), xlbot: Array.from({ length: 256 }, (_, v) => v & 0xaa) });

// the unrolled pair rows, R of them, label cqo<v><k> at the start of row k and cqo<v><R> at the end. The pair of columns (cqTCA), (cqTCB) with the height cqH1, the char column cqCOL; the cell: eor / and mask / eor
// merges the pixels of the code that are not 00 over the old ones. v = b: lower page from the bottom view (47 cycles), t: lower page from the top view (45), f: both pages (84)
const rowPage = k => pages[R + k], rowTop = k => pages[R - 1 - k];
const mergeAt = (pg, mask = MASKT) => [`\teor ${pg},y`, `\tand ${mask},x`, `\teor ${pg},y`, `\tsta ${pg},y`];
// The top view routine: the wall format's pair of pixels in a char is (far, near) in the top char (upper, lower) but (near, far) in the bottom char, and the lower page shows a top-stored piece with the
// near pixel in the upper half: the code's two nibbles are exchanged (SWAP, in the shared RAM) and the mask is MASKS[code] = the mask of the exchanged code
export const SWAP = 0x2e00, MASKS = 0x2f00;
export const hrswap = () => Array.from({ length: 256 }, (_, c) => ((c & 15) << 4) | (c >> 4));
export const hrmasks = () => Array.from({ length: 256 }, (_, c) => maskOf(((c & 15) << 4) | (c >> 4)));
export const hrobjbot = () => {
  const L = [];
  for (let k = 0; k < R; k++) L.push(`cqob${k}:`, `\tldx cqH1`, `\tldy ${STRIDE[k]},x`, `\tlax (cqTCA),y`, `\tlda (cqTCB),y`, `\tlsr`, `\tand #$55`, `\tora ${XLBOT},x`, `\ttax`, `\tldy cqCOL`, ...mergeAt(rowPage(k)));
  L.push(`cqob${R}:`, `\trts`);
  return L;
};
export const hrobjtop = () => {
  const L = [];
  for (let k = 0; k < R; k++) L.push(`cqot${k}:`, `\tldx cqH1`, `\tldy ${STRIDE[k]},x`, `\tlax (cqTCA),y`, `\tlda (cqTCB),y`, `\tand #$55`, `\tora ${XLTOP},x`, `\ttax`, `\tlda ${SWAP},x`, `\tldy cqCOL`, ...mergeAt(rowPage(k), MASKS));
  L.push(`cqot${R}:`, `\trts`);
  return L;
};
export const hrobjfull = () => {
  const L = [];
  for (let k = 0; k < R; k++) L.push(`cqof${k}:`, `\tldx cqH1`, `\tldy ${STRIDE[k]},x`, `\tlda (cqTCA),y`, `\tldx #$aa`, `\tsax cqfb${k}+1`, `\tasl`, `\tsax cqft${k}+1`, `\tlda (cqTCB),y`, `\tsta cqfx${k}+1`,
    `\tand #$55`, `cqft${k}:`, `\tora #0`, `\ttax`, `\tldy cqCOL`, ...mergeAt(rowTop(k)), `cqfx${k}:`, `\tlda ${XLATE}`, `cqfb${k}:`, `\tora #0`, `\ttax`, ...mergeAt(rowPage(k)));
  L.push(`cqof${R}:`, `\trts`);
  return L;
};
// The routines are assembled here (tools/asm.mjs) into the 3 free pages of bank 1 ( .. : the first 80 bytes of a page are the band's screen, the vectors are at $fffa): the disk file PCQOBJ, loaded into
// bank 1 at boot, holds them. Page $f400: the blank column (51 zero bytes) and the bottom view routine; page $f800: the top view routine and the first 6 rows of the full one, which goes on in page $fc00 (a jmp) up to row 16, and from $ff05 (rows 17-19) (the MMU registers are at $ff00-$ff04: a jmp over them).
// The draw runs with CR = $7e, and the code is only ever executed from there.
import { assemble } from '../tools/asm.mjs';
import { readFileSync } from 'fs';
export const OBJ_ADDR = 0xf450;
let objImg = null;
export const hrObjImage = () => {
  if (objImg) return objImg;
  const hdr = ['cqH1 = $f9', 'cqCOL = $fb', 'cqTCA = $fc', 'cqTCB = $fe'];
  const sizeOf = lines => assemble([...hdr, '* = $2000', ...lines]).hi - 0x2000;
  const bot = hrobjbot(), top = hrobjtop(), full = hrobjfull();
  const rows = Array.from({ length: R }, (_, k) => full.slice(full.indexOf(`cqof${k}:`), k + 1 < R ? full.indexOf(`cqof${k + 1}:`) : full.length - 2)), tail = full.slice(-2);      // tail: cqof<R>: rts
  const rowLen = sizeOf(rows[1]);
  // the three spans (the first 80 bytes of a page are the band's screen; the file must not reach $ff00-$ff04: the MMU's registers, in every bank): the blank column and the bottom view routine in the
  // first, the top view routine in the second, then the rows of the full routine wherever they fit, a span ending in a jmp to the next row
  const spans = [{ at: OBJ_ADDR + 51, end: pages[37] + 0x400, lines: [] }, { at: pages[38] + 80, end: pages[38] + 0x400, lines: [] }, { at: pages[39] + 80, end: 0xff00, lines: [] }];
  spans[0].lines.push(...bot); spans[0].at += sizeOf(bot); spans[1].lines.push(...top); spans[1].at += sizeOf(top);
  let sp = 0;
  rows.forEach((r, k) => {
    const sz = sizeOf(r) + (k === R - 1 ? 1 : 0);
    while (spans[sp].at + sz + (k === R - 1 ? 0 : 3) > spans[sp].end) { if (sp === 2) throw new Error('the object routines do not fit'); spans[sp].lines.push(`\tjmp cqof${k}`); spans[sp].at += 3; sp++; }
    spans[sp].lines.push(...r); spans[sp].at += sz;
    if (k === R - 1) spans[sp].lines.push(...tail);
  });
  const lines = [...hdr, '* = ' + OBJ_ADDR, '\t!fill 51, 0', ...spans[0].lines, '* = ' + (pages[38] + 80), ...spans[1].lines, '* = ' + (pages[39] + 80), ...spans[2].lines];
  const r = assemble(lines);
  const img = new Uint8Array(r.hi - OBJ_ADDR); for (let i = 0; i < img.length; i++) img[i] = r.mem[OBJ_ADDR + i];
  objImg = { img, labels: r.labels, rowLen, free: spans.map(x => x.end - x.at) }; return objImg;
};
if (BLANK !== OBJ_ADDR) throw new Error('the blank column is at ' + BLANK.toString(16));
const entryTab = (v, hi) => { const { labels } = hrObjImage(); return Array.from({ length: R + 1 }, (_, k) => { const n = labels.get('cqo' + v + k); const a = typeof n === 'object' ? n.v : n; return hi ? a >> 8 : a & 255; }); };
export const hrobjebl = () => entryTab('b', 0), hrobjebh = () => entryTab('b', 1), hrobjetl = () => entryTab('t', 0), hrobjeth = () => entryTab('t', 1), hrobjefl = () => entryTab('f', 0), hrobjefh = () => entryTab('f', 1);

// the boot expander's tables (asm/cqexpand.asm): the sheets that are not walls, and per piece (index p = 2 set + half): the sheet's address in bank 0 (CQ_TEXSRC + 128 t), the first row, the rows, the columns
const SRC0 = 0xa000;
export const hrskip = () => Array.from({ length: NTEX }, (_, t) => NOWALL.includes(t) ? 1 : 0);
export const hrpsl = () => Array.from({ length: 2 * NSET }, (_, p) => PIECES[p] ? (SRC0 + 128 * PIECES[p].t) & 255 : 0);
export const hrpsh = () => Array.from({ length: 2 * NSET }, (_, p) => PIECES[p] ? (SRC0 + 128 * PIECES[p].t) >> 8 : 0);
export const hrpsy = () => Array.from({ length: 2 * NSET }, (_, p) => PIECES[p]?.sy ?? 0);
export const hrpht = () => Array.from({ length: 2 * NSET }, (_, p) => PIECES[p]?.ht ?? 0);
export const hrpw = () => Array.from({ length: 2 * NSET }, (_, p) => PIECES[p]?.w ?? 0);
export const hrblank = () => [BLANK & 255, BLANK >> 8];
// the entry tables for the dispatcher: [v * (R + 1) + k], v = 0 bottom view, 1 top view, 2 full
export const hrobjel = () => [...hrobjebl(), ...hrobjetl(), ...hrobjefl()];
export const hrobjeh = () => [...hrobjebh(), ...hrobjeth(), ...hrobjefh()];
export const objHt = ty => T_HT[ty], objW = ty => T_W[ty];


// ---- the pairs with a range of rows (windows) ------------------------------------------------------------------------------------------------------------------------------------------------------------
// The pair loop (cqDrawPair) runs from the outermost row (the floor and the ceiling) in to the horizon, and its rows do not depend on one another, so the rows 0 .. m-1 are a late entry (cqdp<m>) and the rows a .. b-1 go in at cqdp<b> and
// out at an rts over the first byte of cqdp<a> (cqoGo does that, with the window's pass). The first sweep calls cqDrawPairW, which in a frame with no window (cqWin 0) goes on to cqDrawPairF (a column of the pair that fills all the rows: straight into the pair loop; else the rows of the walls and of the buffer), and else tests for a window's pair first: in bank 1's own RAM (the mirrored block that holds the pair loop is full), the free bytes of the first table
// page, $b050-$b0ff, loaded with PCQDATA. It picks the rows of the pair: a pair of a window (cqREa < 21) draws the rows 0 .. cqREa - 1 (the face pass writes the others), any other pair the rows its walls fill (cqRows[h] of the taller
// column: the stride rows' own last nonblank row), and the ones the buffer held from its last frame (cqFnb: what the pair loop wrote there last time, and what the objects and the face pass wrote over it): the rows beyond both are empty already. cqFnb[cell] is then what this frame
// leaves in the pair (a window's pair and every pair an object draws in: all rows). The cells are empty (0) after a clear (cqClearPages, with the same loop).
// the addresses of the rows of the pair loop, a table of bank 0 (the window pass calls a range of rows through cqoGo)
export const hrrowtab = () => ['cqRowAL:', ` !byte ${Array.from({ length: R + 1 }, (_, k) => `<cqdp${k}`).join(', ')}`, 'cqRowAH:', ` !byte ${Array.from({ length: R + 1 }, (_, k) => `>cqdp${k}`).join(', ')}`];
export const PAIRX_ADDR = 0xb050, PAIRX_MAX = 0xb100 - 0xb050;
const COMMON = { cqREa: 0x0336, cqRn: 0x0310, cqWin: 0x030e, cqCOL: 0xfb, cqH1: 0xf9, cqH2: 0xfa, cqBack: 0x03b3 + 51, cqFnb: CQ_FNB, cqRows: CQ_ROWS };      // (asm/charhalf.asm: the equates; build.mjs checks them against the link)
export const hrPairxImage = rows => {
  const L = [...Object.entries(COMMON).map(([k, v]) => `${k} = $${v.toString(16)}`), '* = $' + PAIRX_ADDR.toString(16),
    // A pair whose taller column fills every row (h >= TALL) goes straight into the pair loop. Else A = the larger of the columns' rows (cqRows: 4 * the rows: an offset into the jump table), a window's pair taking cqREa instead, and
    // the buffer's old rows (cqFnb: the same units) if more: the offset goes into the relative branch (always taken: the offsets are < 128), which lands on the entry's jmp. Every path leaves cqFnb as it should be.
    'cqDrawPairW:', ' ldx cqH1', ' cpx #' + TALL, ' bcs cqdw_a', ' lda cqRows,x', ' ldx cqH2', ' cpx #' + TALL, ' bcc cqdw_b',
    'cqdw_a:', ' lda #' + 4 * R, ' sta cqFnb,y', ' jmp $' + (rows[R] ?? 0x2800).toString(16),
    'cqdw_b:', ' cmp cqRows,x', ' bcs cqdw_k', ' lda cqRows,x',
    'cqdw_k:', ' ldx cqWin', ' beq cqdw_m', ' sta cqRn', ' tya', ' sec', ' sbc cqBack', ' tax', ' lda cqREa,x', ' cmp #' + (R + 1), ' bcs cqdw_n', ' asl', ' asl', ' tax', ' lda #' + 4 * R, ' sta cqFnb,y', ' txa', ' bpl cqdw_d',
    'cqdw_n:', ' lda cqRn',
    'cqdw_m:', ' cmp cqFnb,y', ' bcc cqdw_s', ' sta cqFnb,y',
    'cqdw_d:', ' sta cqdw_br+1',
    'cqdw_br:', ' bpl cqdw_t',
    'cqdw_t:', ' rts', ' nop', ' nop', ' nop', ...Array.from({ length: R }, (_, k) => [` jmp $${rows[k + 1].toString(16)}`, ' nop']).flat(),
    'cqdw_s:', ' ldx cqFnb,y', ' sta cqFnb,y', ' txa', ' bpl cqdw_d',
  ];
  const r = assemble(L);
  { const v = n => { const x = r.labels.get(n); return typeof x === 'object' ? x.v : x; }; if ((v('cqdw_br') + 2) >> 8 !== (v('cqdw_t') + 4 * R + 3) >> 8) throw new Error('the jump table of cqDrawPairW crosses a page (the branch would take a cycle more)'); }
  const size = r.hi - PAIRX_ADDR; if (size > PAIRX_MAX) throw new Error(`the pair routines are ${size} bytes: ${PAIRX_MAX} fit`);
  const bytes = new Uint8Array(size); for (let i = 0; i < size; i++) bytes[i] = r.mem[PAIRX_ADDR + i];
  return { bytes, labels: r.labels, size };
};
// the equates the main program needs (the routines' sizes do not depend on the row addresses: a placeholder gives the labels)
export const hrpairxeq = () => { const { labels } = hrPairxImage(Array(R + 1).fill(0x2800)); const a = n => { const v = labels.get(n); return typeof v === 'object' ? v.v : v; };
  return ['cqDrawPairW = $' + a('cqDrawPairW').toString(16)]; };
