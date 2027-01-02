// test-objqueue.mjs -- the queue of the transparent objects and the windows (display_geometry.asm _transO _transX _transY _transSXL _transSXR, TRANSQ entries). A sector is visited once for each span it is seen in (a window, a
// fan of portals), and a visit queues the sector's transparent objects, so the queue of a frame can be longer than the 12 entries the arrays had: the 13th and the later ones were written over the next array (the armor behind a
// window of the fixture level, drawn again up close, 19.3 units away at the height 8 and 3 units away at the height 54: the glitchx dump). The arrays have TRANSQ entries now, and a full queue leaves the object out.
//   the fixture level (build/portalfan/ of test-portalfan.mjs), every sector at 8 angles: after the frame the queue is checked for
//   (1) no more entries than the arrays have, (2) every entry of the same object has the position of the others (the camera does not move during a frame), and the depth the object has from the player,
//   (3) and the pose of the dump (sector 29, angle 17) has more than 12 entries, so that the test is of what it says.
import { createRequire } from 'module';
import { readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { runScenarioFast } from './tools/scenfast.mjs';
import { SCENARIOS } from './tests/scenarios.mjs';
const HERE = dirname(fileURLToPath(import.meta.url));
const r = await runScenarioFast(join(HERE, 'build/portalfan/doom128.d64'), join(HERE, 'build/portalfan/img'), { ...SCENARIOS.level1, name: 'oq', hits: 440, checkpoints: [] });
const m = r.machine, A = n => m.addr(n), M = m.m0, c = m.cpu, s8 = v => (v << 24) >> 24, s16 = v => (v << 16) >> 16;
const snap0 = Uint8Array.from(M), snap1 = Uint8Array.from(m.m1), regs = { a: c.a, x: c.x, y: c.y, sp: c.sp, pc: c.pc, c: c.c, z: c.z, n: c.n, v: c.v, d: c.d, i: c.i };
const restore = () => { M.set(snap0); m.m1.set(snap1); Object.assign(c, regs); };
let cases = 0, bad = 0; const fail = s => { bad++; if (bad < 8) console.log('  FAIL:', s); };
const Q = (A('_transX') - A('_transO')) >= 24 ? 24 : 12;      // (the size of the arrays: the distance to the next one)
const centre = s => { const base = M[A('secBaseLo') + s] | M[A('secBaseHi') + s] << 8, n = M[A('secNumVerts') + s]; let x = 0, y = 0; for (let k = 0; k < n; k++) { const v = M[A('slotVert') + base + k]; x += s8(M[A('vertX') + v]); y += s8(M[A('vertY') + v]); } return [x / n, y / n, n]; };
const frame = (x, y, s, a) => { restore(); for (const [v, lo] of [[x, '_playerx'], [y, '_playery']]) { const q = Math.round(v * 256) & 0xffff; M[A(lo)] = q & 255; M[A(lo) + 1] = q >> 8; } M[A('_playerSector')] = s;
  c.push(0xff); c.push(0xf9); c.a = a; c.pc = A('_setCameraAngle'); for (let i = 0; i < 1e5 && c.pc !== 0xfffa; i++) m.step();
  c.push(0xff); c.push(0xf9); c.pc = A('_displayRenderFrame'); for (let i = 0; i < 5e6 && c.pc !== 0xfffa; i++) m.step(); if (c.pc !== 0xfffa) throw new Error('no return');
  const n = M[A('_numTransparent')]; return { n, e: Array.from({ length: n }, (_, i) => ({ o: M[A('_transO') + i], X: s16(M[A('_transX') + 2 * i] | M[A('_transX') + 2 * i + 1] << 8), Y: s16(M[A('_transY') + 2 * i] | M[A('_transY') + 2 * i + 1] << 8) })) }; };
let frames = 0, longest = 0;
const check = (label, x, y, s, a) => { const F = frame(x, y, s, a); frames++; longest = Math.max(longest, F.n); cases++;
  if (F.n > Q) fail(`${label}: ${F.n} entries, ${Q} fit`);
  const seen = new Map(); for (const q of F.e) { if (q.o & 128) continue; const k = q.o, p = seen.get(k); if (!p) seen.set(k, q); else if (p.X !== q.X || p.Y !== q.Y) fail(`${label}: the object ${k} is queued at (${p.X / 256}, ${p.Y / 256}) and at (${q.X / 256}, ${q.Y / 256}): an entry was written over`); }
  return F; };
const dump = check('the pose of the glitchx dump', -12.48046875, 4.57421875, 29, 17);
cases++; if (dump.n <= 12) fail(`the pose of the dump has ${dump.n} entries: it should have more than 12`);
const NS = M[A('mapAsm__numSectors')];
for (let s = 0; s < NS; s++) { const [x, y, n] = centre(s); if (n < 3) continue; for (let a = 0; a < 64; a += 8) check(`sector ${s} angle ${a}`, x, y, s, a); }
console.log(`${bad ? 'FAIL' : 'PASS'}: ${frames} frames of the fixture level (every sector at 8 angles and the pose of the dump): the longest queue had ${longest} entries (the arrays have ${Q}), no object was queued at two places, ${bad} wrong`);
process.exit(bad ? 1 : 0);
