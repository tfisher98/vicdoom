// cqcheck.mjs -- verifyDump(mem64k, syms, imgDir): the CHARQUAD screen of a memory dump against the model (tools/charquad.mjs). From the columns the game recorded (cqH, cqPLO, cqPHI) the model
// works out the 40x24 char codes; they must equal the screen RAM the dump's VIC shows. That tests the draw pass, the stride tables, the textures expanded into bank 1 and the screen flip.
// -> { screen, bad, rows, pairs, heights }
let Q = null;
export const verifyDump = async (m, S, img, overlays = []) => {
  if (!Q) { process.argv = [process.argv[0], process.argv[1], `${img}/textures`]; process.env.CQ_LIB = '1'; Q = await import('./charquad.mjs'); }
  const screen = ((m[0xd018] >> 4) & 15) * 0x400;
  let bad = 0; const rows = new Set(), pairs = new Set();
  const codes = Array.from({ length: 24 }, () => new Uint8Array(40));
  const H = c => m[S.cqH + c], addr = c => m[S.cqPLO + c] | m[S.cqPHI + c] << 8;
  const colOf = c => { const a = addr(c), hi = a >> 8, tex = (hi - 0x40) >> 2, texI = (((hi - 0x40) & 3) << 2) | ((a & 255) >> 6); return Q.colData[tex]?.[texI]; };
  for (let i = 0; i < 40; i++) {
    const A = colOf(2 * i), B = colOf(2 * i + 1); if (!A || !B) { bad++; pairs.add(i); continue; }
    for (let k = 0; k < 12; k++) {
      const [t, b] = Q.pairRow(k, H(2 * i), H(2 * i + 1), A, B);
      codes[11 - k][i] = t; codes[12 + k][i] = b;
    }
  }
  for (const o of overlays) await overlayColumn(codes, o, img);      // the transparent objects' columns, in the order drawn
  for (let r = 0; r < 24; r++) for (let i = 0; i < 40; i++) if (m[screen + r * 40 + i] !== codes[r][i]) { bad++; rows.add(r); pairs.add(i); }
  return { screen, bad, rows: [...rows], pairs: [...pairs], heights: Array.from({ length: 80 }, (_, c) => H(c)) };
};

// one column of a transparent object over the char codes (the model of asm/charquad.asm _drawColumnTransparent): pixel by pixel from the original textures (bottom row first), colour 0
// transparent. a = { x: screen column 0..79, h, tex, ti: texture column 0..15, sy: first texture row, ht: rows of the piece, curY } ; codes[24][40]
const QPOS = [[7, 5], [6, 4], [3, 1], [2, 0]];
export const overlayColumn = async (codes, a, img) => {
  if (!Q) { process.argv = [process.argv[0], process.argv[1], `${img}/textures`]; process.env.CQ_LIB = '1'; Q = await import('./charquad.mjs'); }
  const { x, h, tex, ti, sy, ht } = a, step = a.curY >> 3;
  if (!h) return;
  const hh = Math.min(h, 24); let ty = (step >> 1) + (h > 24 ? (h - 24) * step : 0);
  for (let i = 0, y = 24 + hh - 1; i < 2 * hh; i++, y--) {
    if (ty > 65535) break;
    const t = sy + (ty >> 8); if (t >= sy + ht) break;
    const v = Q.tex[tex]?.[ti & 15]?.[31 - t];
    if (v) { const q = (x & 1) | ((y & 1) << 1), [H, L] = QPOS[q], cell = codes[y >> 1][x >> 1]; codes[y >> 1][x >> 1] = (cell & ~((1 << H) | (1 << L))) | ((v >> 1) << H) | ((v & 1) << L); }
    ty += step;
  }
};
