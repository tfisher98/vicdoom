// cqverify.mjs <64k.bin> <imgDir> -- check the CHARQUAD screen of a memory dump (tools/cqshot.mjs): from the dump's recorded columns (cqH, cqPLO, cqPHI) the model (tools/charquad.mjs) works out
// the 40x24 char codes; they must equal the screen RAM the dump's VIC shows. That tests the draw pass, the stride tables, the textures expanded into bank 1 and the screen flip in the real game.
import { readFileSync } from 'fs';
const [bin, img] = process.argv.slice(2);
process.argv.splice(2, 2, `${img}/textures`);       // the model reads its textures from argv[2]
process.env.CQ_LIB = '1';
const Q = await import('./charquad.mjs');
const m = readFileSync(bin), S = JSON.parse(readFileSync(`${img}/syms.json`, 'utf8'));
const screen = ((m[0xd018] >> 4) & 15) * 0x400;
let bad = 0, rows = new Set(), cols = new Set();
const H = c => m[S.cqH + c], addr = c => m[S.cqPLO + c] | m[S.cqPHI + c] << 8;
const colOf = c => { const a = addr(c), hi = a >> 8, tex = (hi - 0x40) >> 2, texI = (((hi - 0x40) & 3) << 2) | ((a & 255) >> 6); return Q.colData[tex]?.[texI]; };
for (let i = 0; i < 40; i++) {
  const A = colOf(2 * i), B = colOf(2 * i + 1); if (!A || !B) { console.log(`pair ${i}: pointer outside the textures`); bad++; continue; }
  for (let k = 0; k < 12; k++) {
    const [t, b] = Q.pairRow(k, H(2 * i), H(2 * i + 1), A, B);
    for (const [row, want] of [[11 - k, t], [12 + k, b]]) if (m[screen + row * 40 + i] !== want) { bad++; rows.add(row); cols.add(i); }
  }
}
console.log(`screen $${screen.toString(16)}: ${bad} of 960 cells differ from the model${bad ? ` (rows ${[...rows].join(',')}; pairs ${[...cols].join(',')})` : ''}`);
console.log(`heights: ${Array.from({ length: 80 }, (_, c) => H(c)).join(' ')}`);
process.exit(bad ? 1 : 0);
