// test-pairrange.mjs <d64> <imgDir> -- the rows of a pair: cqDrawPairW (bank 1's own RAM, generators/charhalf.mjs hrPairxImage: a window's pair draws the rows 0 .. cqREa - 1, any other the rows its walls fill and its buffer held, cqFnb) and a range of rows by cqoGo (in at the row b - 1, an rts over
// the row a - 1 when a > 0: what the window's face pass does) against the whole pair (cqDrawPair), on the headless machine: level 1 is played to a frame (the textures, tables and the routines are loaded), then random cases: a pair of the current frame's columns
// (or random heights), a buffer, the rows, the page bytes filled with noise. For every case the rows drawn must be the bytes the whole pair makes, the other rows the noise as it was (the pair loop's rows beyond the rows of the walls and of the buffer's old content are empty: what it may leave out), cqFnb must say what the pair holds now, and the code of the pair loop must be as it was (the patched rts is put back).
import { runScenarioFast } from './tools/scenfast.mjs';
import { SCENARIOS } from './tests/scenarios.mjs';
import { BAND_PAGE, TALL } from './generators/charhalf.mjs';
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
const code0 = A('cqDrawPair'), code1 = A('_cq_present'), W = A('cqDrawPairW'), GO = A('cqoGo'), ENT = A('cqoEnt'), END = A('cqoEnd'), REA = A('cqREa'), FNB = A('cqFnb'), WIN = A('cqWin'), ROWS = A('cqRows');
let seed = 12345; const rnd = n => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return (seed >> 8) % n; };
const colsH = [], colsL = [], colsP = []; for (let i = 0; i < 80; i++) { colsH.push(M[A('cqH') + i]); colsL.push(M[A('cqPLO') + i]); colsP.push(M[A('cqPHI') + i]); }
const codeBefore = Uint8Array.from(M1.subarray(code0, code1));
const patched = new Set(); for (let k = 0; k < R; k++) for (const n of ['cqxt', 'cqxb']) patched.add(A(n + k) + 1 - code0);      // the operands the rows patch themselves (ora #imm): they change with every pair
const pagesOf = col => BAND_PAGE.map(a => M1[a + col]);
const setPages = (col, v) => BAND_PAGE.forEach((a, i) => { M1[a + col] = v[i]; });
const saveCr = m.cr; let bad = 0, cases = 0, lastMsg = '';
for (let n = 0; n < 800; n++) {
  const mode = rnd(5), rs = mode === 1 || mode === 2 ? rnd(R) : 0, re = 1 + rs + rnd(R - rs);      // 0: a window's pair (cqREa), 1 and 2: a range by cqoGo, 3: any other pair (the rows of the walls and of the buffer), 4: a pair with a cqREa above 20 (a far opening that fills every row: drawn as any other)
  const back = rnd(2) * 40, p = rnd(40), col = back + p;
  const c1 = rnd(80), c2 = rnd(80), real = rnd(4) > 0;
  const cap = mode === 0 ? TALL - 1 : 255, h1 = Math.min(cap, real ? colsH[c1] : rnd(90)), h2 = Math.min(cap, real ? colsH[c2] : rnd(90));      // (a window's pair with a column that fills all the rows is drawn whole: the face pass writes over what the far content's rows left)
  M[A('cqBack')] = back;      // (cqDrawPairW finds the pair by cqCOL - cqBack, as the pass has it)
  M[0xf9] = h1; M[0xfa] = h2; M[0xfb] = col;
  const tcaL = real ? colsL[c1] : 80, tcaH = real ? colsP[c1] : 0x40, tcbL = real ? colsL[c2] : 80, tcbH = real ? colsP[c2] : 0x40;      // (a made-up column: the first of the texture 0, past the band's screen cells: the rows write those, and the order they run in must not matter)
  M[0xfc] = tcaL; M[0xfd] = tcaH; M[0xfe] = tcbL; M[0xff] = tcbH;
  if (process.env.TRACE) console.log(`case ${n}: mode ${mode} rs ${rs} re ${re} col ${col} h ${h1},${h2}`);
  const rowsOf = h => M1[ROWS + h] / 4, need = Math.max(rowsOf(h1), rowsOf(h2)), stale = rnd(R + 1);
  const noise = BAND_PAGE.map(() => rnd(256));
  // (a buffer whose pair holds something only in the rows before "stale": the others are empty, what the optimisation relies on)
  const start = mode >= 3 ? noise.map((v, pg) => { const k = pg < R ? R - 1 - pg : pg - R; return k < stale ? v : 0; }) : noise;
  m.cr = 0x7e;
  setPages(col, start); call(code0); const whole = pagesOf(col);
  setPages(col, start); M1[FNB + col] = mode >= 3 ? 4 * stale : 0; let lo = 0, hi = R, fnbWant = null;
  if (mode === 0) { hi = Math.max(1, re - rs); M[REA + p] = hi; M[WIN] = 1; call(W); if (M[REA + p] !== hi) { bad++; lastMsg = `cqREa[${p}] is ${M[REA + p]} after the call (${hi} expected: the routine leaves it)`; } M[REA + p] = 0xff; fnbWant = 4 * R; }
  else if (mode >= 3) { M[REA + p] = mode === 3 ? 0xff : 21 + rnd(40); M[WIN] = mode === 3 ? rnd(2) : 1; call(W); M[REA + p] = 0xff; hi = Math.max(need, stale); fnbWant = 4 * need; }
  else { lo = rs; hi = re; M[ENT] = A('cqdp' + re) & 255; M[ENT + 1] = A('cqdp' + re) >> 8; const endA = rs === 0 ? A('cqoDummy') : A('cqdp' + rs); M[END] = endA & 255; M[END + 1] = endA >> 8; /* (rs 0: the loop ends at its own rts: nothing to patch, as hwdFlush does) */ m.cr = saveCr; call(GO); fnbWant = 4 * R; }
  const got = pagesOf(col); m.cr = saveCr; cases++;
  if (M1[FNB + col] !== fnbWant) { bad++; lastMsg = `case ${n}: mode ${mode}: cqFnb[${col}] is ${M1[FNB + col]}, ${fnbWant} expected`; }
  for (let k = 0; k < R; k++) for (const [pg, idx] of [[R - 1 - k, 'top'], [R + k, 'bottom']]) {
    const want = k >= lo && k < hi ? whole[pg] : start[pg];
    if (got[pg] !== want) { bad++; lastMsg = `case ${n}: mode ${mode} rows ${lo}..${hi - 1}: row ${k} ${idx} page ${pg}: ${got[pg]} want ${want} (whole ${whole[pg]}, before ${start[pg]}); h ${h1},${h2} col ${col} stale ${stale}`; }
  }
  if (mode >= 3) for (let k = 0; k < R; k++) for (const pg of [R - 1 - k, R + k]) if (k >= hi && whole[pg] !== start[pg]) { bad++; lastMsg = `case ${n}: the whole pair changes row ${k} (${start[pg]} -> ${whole[pg]}) beyond the rows drawn (${hi}): it is not empty there; h ${h1},${h2} stale ${stale}`; }
  const codeAfter = M1.subarray(code0, code1); for (let i = 0; i < codeBefore.length; i++) if (codeAfter[i] !== codeBefore[i] && !patched.has(i)) { bad++; lastMsg = `case ${n}: the pair loop's byte $${(code0 + i).toString(16)} is ${codeAfter[i]}, was ${codeBefore[i]}`; M1[code0 + i] = codeBefore[i]; break; }
}
console.log(bad ? `FAIL: ${bad} wrong in ${cases} cases; the last: ${lastMsg}` : `PASS: ${cases} cases (a window's pair, a range by cqoGo, any other pair with a buffer that is empty beyond cqFnb; random rows and heights, real columns of frame 440), the rows drawn equal the whole pair's, the others untouched, cqFnb right, the pair loop's code intact`);
process.exit(bad ? 1 : 0);
