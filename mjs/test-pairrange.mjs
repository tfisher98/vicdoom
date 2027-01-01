// test-pairrange.mjs <d64> <imgDir> -- the pair routines with a range of rows (cqDrawPairX, cqDrawPairR: bank 1's own RAM, generators/charhalf.mjs hrPairxImage) against the whole pair (cqDrawPair), on the headless machine:
// level 1 is played to a frame (the textures, tables and the routines are loaded), then random cases: a pair of the current frame's columns (or random heights), a buffer, a start and an end row, the page bytes filled with noise. For every case
// the rows of the range must be the bytes the whole pair makes, the other rows the noise as it was, and the code of the pair loop must be as it was (the patched rts is put back).
import { runScenarioFast } from './tools/scenfast.mjs';
import { SCENARIOS } from './tests/scenarios.mjs';
import { BAND_PAGE } from './generators/charhalf.mjs';
const [d64, img] = process.argv.slice(2);
const r = await runScenarioFast(d64, img, { ...SCENARIOS.level1, name: 'pairrange', hits: 440, checkpoints: [] });
const m = r.machine, A = n => m.addr(n), M = m.m0, M1 = m.m1, R = 20;
// no interrupt in a call: the raster IRQs and the timer NMI would run over the test's stack
const call = pc => {
  const c = m.cpu, i0 = c.i, t2 = m.t2on, ring = []; c.i = 1; m.t2on = false; c.push(0xff); c.push(0xf9); c.pc = pc;
  if (process.env.TRACE) console.log(`  call $${pc.toString(16)}: sp ${c.sp.toString(16)} stack ${[1, 2, 3, 4].map(i => m.m0[0x100 + c.sp + i].toString(16)).join(' ')} cr ${m.cr.toString(16)}`);
  try { for (let k = 0; k < 2e5 && c.pc !== 0xfffa; k++) { ring.push(c.pc); if (ring.length > 14) ring.shift(); m.step(); } }
  catch (e) { throw new Error(e.message + ' | last pcs ' + ring.map(p => p.toString(16)).join(' ') + ' | cr ' + m.cr.toString(16)); }
  c.i = i0; m.t2on = t2; if (c.pc !== 0xfffa) throw new Error('no return from $' + pc.toString(16));
};
const code0 = A('cqDrawPair'), code1 = A('_cq_present'), X = A('cqDrawPairX'), RR = A('cqDrawPairR'), REA = A('cqREa'), RS = A('cqRS'), RE = A('cqRE');
let seed = 12345; const rnd = n => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return (seed >> 8) % n; };
const colsH = [], colsL = [], colsP = []; for (let i = 0; i < 80; i++) { colsH.push(M[A('cqH') + i]); colsL.push(M[A('cqPLO') + i]); colsP.push(M[A('cqPHI') + i]); }
const codeBefore = Uint8Array.from(M1.subarray(code0, code1));
const patched = new Set(); for (let k = 0; k < R; k++) for (const n of ['cqxt', 'cqxb']) patched.add(A(n + k) + 1 - code0);      // the operands the rows patch themselves (ora #imm): they change with every pair
const pagesOf = col => BAND_PAGE.map(a => M1[a + col]);
const setPages = (col, v) => BAND_PAGE.forEach((a, i) => { M1[a + col] = v[i]; });
const saveCr = m.cr; let bad = 0, cases = 0, lastMsg = '';
for (let n = 0; n < 600; n++) {
  const back = rnd(2) * 40, p = rnd(40), col = back + p;
  const c1 = rnd(80), c2 = rnd(80), real = rnd(4) > 0;
  const h1 = real ? colsH[c1] : rnd(90), h2 = real ? colsH[c2] : rnd(90);
  M[A('cqBack')] = back;      // (cqDrawPairX finds the pair by cqCOL - cqBack, as the pass has it)
  M[0xf9] = h1; M[0xfa] = h2; M[0xfb] = col;
  const tcaL = real ? colsL[c1] : 0, tcaH = real ? colsP[c1] : 0x40, tcbL = real ? colsL[c2] : 0, tcbH = real ? colsP[c2] : 0x40;
  M[0xfc] = tcaL; M[0xfd] = tcaH; M[0xfe] = tcbL; M[0xff] = tcbH;
  const mode = rnd(3), rs = mode === 0 ? 0 : rnd(R), re = 1 + rs + rnd(R - rs);
  if (process.env.TRACE) console.log(`case ${n}: mode ${mode} rs ${rs} re ${re} col ${col} h ${h1},${h2}`);      // 0: cqDrawPairX (rows 0 .. re - 1), else cqDrawPairR
  const noise = BAND_PAGE.map(() => rnd(256));
  m.cr = 0x7e;
  setPages(col, noise); call(code0); const whole = pagesOf(col);
  setPages(col, noise);
  if (mode === 0) { const e = Math.max(1, re - rs); M[REA + p] = e; call(X); if (M[REA + p] !== e) { bad++; lastMsg = `cqREa[${p}] is ${M[REA + p]} after the call (${e} expected: the routine leaves it)`; } M[REA + p] = R; }
  else { M[RS] = rs; M[RE] = re; call(RR); }
  const got = pagesOf(col); m.cr = saveCr; cases++;
  const lo = mode === 0 ? 0 : rs, hi = mode === 0 ? Math.max(1, re - rs) : re;
  for (let k = 0; k < R; k++) for (const [pg, idx] of [[R - 1 - k, 'top'], [R + k, 'bottom']]) {
    const want = k >= lo && k < hi ? whole[pg] : noise[pg];
    if (got[pg] !== want) { bad++; lastMsg = `case ${n}: mode ${mode} rows ${lo}..${hi - 1}: row ${k} ${idx} page ${pg}: ${got[pg]} want ${want} (whole ${whole[pg]}, noise ${noise[pg]}); h ${h1},${h2} col ${col}`; }
  }
  const codeAfter = M1.subarray(code0, code1); for (let i = 0; i < codeBefore.length; i++) if (codeAfter[i] !== codeBefore[i] && !patched.has(i)) { bad++; lastMsg = `case ${n}: the pair loop's byte $${(code0 + i).toString(16)} is ${codeAfter[i]}, was ${codeBefore[i]}`; M1[code0 + i] = codeBefore[i]; break; }
}
console.log(bad ? `FAIL: ${bad} wrong in ${cases} cases; the last: ${lastMsg}` : `PASS: ${cases} cases (cqDrawPairX and cqDrawPairR, random rows and heights, real columns of frame 440), the rows of the range equal the whole pair's, the others untouched, the pair loop's code intact`);
process.exit(bad ? 1 : 0);
