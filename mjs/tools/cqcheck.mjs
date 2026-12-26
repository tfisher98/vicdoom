// cqcheck.mjs -- verifyDump(mem64k, syms, imgDir): the CHARQUAD screen of a memory dump against the model (tools/charquad.mjs). From the columns the game recorded (cqH, cqPLO, cqPHI) the model
// works out the 40x24 char codes; they must equal the screen RAM the dump's VIC shows. That tests the draw pass, the stride tables, the textures expanded into bank 1 and the screen flip.
// -> { screen, bad, rows, pairs, heights }
let Q = null;
export const verifyDump = async (m, S, img) => {
  if (!Q) { process.argv = [process.argv[0], process.argv[1], `${img}/textures`]; process.env.CQ_LIB = '1'; Q = await import('./charquad.mjs'); }
  const screen = ((m[0xd018] >> 4) & 15) * 0x400;
  let bad = 0; const rows = new Set(), pairs = new Set();
  const H = c => m[S.cqH + c], addr = c => m[S.cqPLO + c] | m[S.cqPHI + c] << 8;
  const colOf = c => { const a = addr(c), hi = a >> 8, tex = (hi - 0x40) >> 2, texI = (((hi - 0x40) & 3) << 2) | ((a & 255) >> 6); return Q.colData[tex]?.[texI]; };
  for (let i = 0; i < 40; i++) {
    const A = colOf(2 * i), B = colOf(2 * i + 1); if (!A || !B) { bad++; pairs.add(i); continue; }
    for (let k = 0; k < 12; k++) {
      const [t, b] = Q.pairRow(k, H(2 * i), H(2 * i + 1), A, B);
      for (const [row, want] of [[11 - k, t], [12 + k, b]]) if (m[screen + row * 40 + i] !== want) { bad++; rows.add(row); pairs.add(i); }
    }
  }
  return { screen, bad, rows: [...rows], pairs: [...pairs], heights: Array.from({ length: 80 }, (_, c) => H(c)) };
};
