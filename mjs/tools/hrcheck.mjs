// hrcheck.mjs -- verifyHR(m0, m1, S, img): the HALFRES view in bank 1 against the model. m0 = bank 0's 64K (the common RAM holds what the game recorded: cqH, cqPLO, cqPHI, cqBack), m1 = the CPU's
// view with CR = $7e of $4000-$ffff (bank 1). The columns' heights and texture pointers give the char codes (tools/charquad.mjs's pair row with generators/charhalf.mjs's stride rows); they must
// equal the bytes of the band pages: band j's page, column i + the buffer's 0 or 40. The buffer is the one drawn last (cqBack has been toggled since).
import { BAND_PAGE, TEXPAGES, COLOFF, hrStrideRows, R, NB } from '../generators/charhalf.mjs';
let Q = null; const STR = hrStrideRows();
export const verifyHR = async (m0, m1, S, img, overlays = []) => {
  if (!Q) { process.argv = [process.argv[0], process.argv[1], `${img}/textures`]; process.env.CQ_LIB = '1'; Q = await import('./charquad.mjs'); }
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
// one column of a transparent object over the char codes (the model of asm/charhalf.asm _drawColumnTransparent): pixel by pixel from the original textures (bottom row first), colour 0 transparent.
// a = { x: screen column 0..79, h, tex, ti: texture column 0..15, sy: first texture row, ht: rows of the piece, curY }; codes[band][char column]
const QPOS = [[7, 5], [6, 4], [3, 1], [2, 0]], HH = 40;
export const overlayColumnHR = (codes, a) => {
  const { x, h, tex, ti, sy, ht } = a, step = a.curY >> 4;
  if (!h) return;
  const hh = Math.min(h, HH); let ty = (step >> 1) + (h > HH ? (h - HH) * step : 0);
  for (let i = 0, y = HH + hh - 1; i < 2 * hh; i++, y--) {
    if (ty > 65535) break;
    const t = sy + (ty >> 8); if (t >= sy + ht) break;
    const v = Q.tex[tex]?.[ti & 15]?.[31 - t];
    if (v) { const q = (x & 1) | ((y & 1) << 1), [H, L] = QPOS[q], cell = codes[y >> 1][x >> 1]; codes[y >> 1][x >> 1] = (cell & ~((1 << H) | (1 << L))) | ((v >> 1) << H) | ((v & 1) << L); }
    ty += step;
  }
};
