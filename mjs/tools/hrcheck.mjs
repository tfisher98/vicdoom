// hrcheck.mjs -- verifyHR(m0, m1, S, img): the HALFRES view in bank 1 against the model. m0 = bank 0's 64K (the common RAM holds what the game recorded: cqH, cqPLO, cqPHI, cqBack), m1 = the CPU's
// view with CR = $7e of $4000-$ffff (bank 1). The columns' heights and texture pointers give the char codes (tools/charquad.mjs's pair row with generators/charhalf.mjs's stride rows); they must
// equal the bytes of the band pages: band j's page, column i + the buffer's 0 or 40. The buffer is the one drawn last (cqBack has been toggled since).
import { BAND_PAGE, TEXPAGES, COLOFF, hrStrideRows, R, NB } from '../generators/charhalf.mjs';
let Q = null; const STR = hrStrideRows();
export const initModel = async img => { if (!Q) { process.argv = [process.argv[0], process.argv[1], `${img}/textures`]; process.env.CQ_LIB = '1'; Q = await import('./charquad.mjs'); } };
export const verifyHR = async (m0, m1, S, img, overlays = []) => {
  await initModel(img);
  const byAddr = new Map(); TEXPAGES.forEach((p, t) => COLOFF.forEach((o, c) => byAddr.set(p + o, Q.colData[t]?.[c])));
  const base = m0[S.cqBack] ^ 40;
  const codes = Array.from({ length: NB }, () => new Uint8Array(40));
  let bad = 0; const bands = new Set(), pairs = new Set(), unk = [], diffs = [];
  const H = c => m0[S.cqH + c], col = c => byAddr.get(m0[S.cqPLO + c] | m0[S.cqPHI + c] << 8);
  for (let i = 0; i < 40; i++) {
    const A = col(2 * i), B = col(2 * i + 1); if (!A || !B) { bad++; pairs.add(i); unk.push(i); continue; }
    for (let k = 0; k < R; k++) {
      let a = A[STR[k][H(2 * i)]]; const xb = a & 0xaa; a = (a << 1) & 0xff; const xt = a & 0xaa, b = B[STR[k][H(2 * i + 1)]];
      codes[R - 1 - k][i] = (b & 0x55) | xt; codes[R + k][i] = Q.XLATE[b] | xb;
    }
  }
  const codes0 = codes.map(r => Uint8Array.from(r));
  for (const o of overlays) overlayColumnHR(codes, o);
  for (let j = 0; j < NB; j++) for (let i = 0; i < 40; i++) if (m1[BAND_PAGE[j] - 0x4000 + base + i] !== codes[j][i]) { bad++; bands.add(j); pairs.add(i); if (diffs.length < 8) diffs.push(`band ${j} col ${i}: got ${m1[BAND_PAGE[j] - 0x4000 + base + i]} want ${codes[j][i]}`); }
  return { base, bad, diffs, codes0, bands: [...bands], pairs: [...pairs], unk, heights: Array.from({ length: 80 }, (_, c) => H(c)) };
};
// one column of a transparent object over the char codes (the model of asm/charhalf.asm _drawColumnTransparent): the object's column of the wall format (a set 26.. or a wall texture: 51 bytes), the wall's
// stride row of the height h for each char row k; ht 32: both pages of the row pair as a wall's, ht <= 16 stands on the floor: the lower page only, the piece upright from the bottom view. The
// code's pixels that are not 00 replace those of the char; the other column of the pair contributes nothing. a = { x: screen column 0..79, h, tex, ti: column 0..15, sy: the half (0 / 16), ht }; codes[band][char column]
import { cqColumn } from '../generators/charquad.mjs';
import { piecePixels, setPixels, maskOf, NSET } from '../generators/charhalf.mjs';
const objCache = new Map();
// a set's piece is the REFERENCE: upright with its bottom at the texture's row 31 and drawn from the bottom view, whichever half it is stored in (the half is the routine's business; a piece drawn from
// the top-stored half must look exactly as from the bottom-stored one). piece = 2 set + (sy >= 16)
export const objColumn = (tex, c, sy = 0) => {
  const key = (tex * 16 + c) * 2 + (sy >= 16 ? 1 : 0); if (objCache.has(key)) return objCache.get(key);
  const col = tex >= 26 ? cqColumn(piecePixels(Q.tex, 2 * (tex - 26) + (sy >= 16 ? 1 : 0), c)) : Q.colData[tex][c]; objCache.set(key, col); return col;
};
// a set column as it is STORED (the wall format: the bottom-stored piece in the bottom half, the top-stored one in the top half)
export const setColumn = (s, c) => cqColumn(setPixels(Q.tex, s, c));
export const overlayColumnHR = (codes, a) => {
  const { x, h, tex, ti, sy, ht } = a; if (!h) return;
  const col = objColumn(tex, ti & 15, sy), i = x >> 1, side = x & 1, put = (band, code) => { const m = maskOf(code), cell = codes[band][i]; codes[band][i] = (cell & ~m) | (code & m); };
  for (let k = 0; k < R; k++) {
    const v = col[STR[k][h]], aa = side ? 0 : v, bb = side ? v : 0;
    if (ht >= 32) { put(R - 1 - k, (bb & 0x55) | ((aa << 1) & 0xaa)); put(R + k, ((bb >> 1) & 0x55) | (aa & 0xaa)); }
    else put(R + k, ((bb >> 1) & 0x55) | (aa & 0xaa));
  }
};
