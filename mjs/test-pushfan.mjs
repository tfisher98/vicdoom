// test-pushfan.mjs -- the player's sector after a move near a vertex where three or more portal edges meet (a fan of sectors). The player's push (asm/hrpush.asm _push_out) took a portal as crossed only when his point was
// between its ends, and only for the portals of the sectors his box touched, each sector once: a point that went past an end (round a vertex) kept the old sector, and a neighbour's portal was taken as if he were in that
// neighbour (the sector 13 -> 34 near the vertex 95 of the fixture level ended as 27: the sector of a glitch dump: the walk of the renderer started in the wrong sector). ppLocate now takes the sector across for every open
// portal whose line the point is behind, again and again (at most 8), whenever his box touches a portal or a wall pushed him.
//   the fixture level (tests/levels/e1m1-portalfan.asm, the build/portalfan/ of test-portalfan.mjs): from points near the three fan vertices (95, 96, 105) a step of 0.2, 0.4, 0.8 units in 16 directions; _push_out is run
//   on the new position with the old sector, and the sector it leaves must be the one the position it leaves is in. Points within 0.05 of an edge line (before the move, and where the push leaves him), and steps between a room and a windowsill (nobody enters it), are not counted.
import { createRequire } from 'module';
import { readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { runScenarioFast } from './tools/scenfast.mjs';
import { SCENARIOS } from './tests/scenarios.mjs';
const HERE = dirname(fileURLToPath(import.meta.url)), LVL = join(HERE, 'tests/levels/e1m1-portalfan.asm');
const LL = createRequire(import.meta.url)('./tools/leveled/level.cjs'), L = LL.parse(readFileSync(LVL, 'utf8'));
const r = await runScenarioFast(join(HERE, 'build/portalfan/doom128.d64'), join(HERE, 'build/portalfan/img'), { ...SCENARIOS.level1, name: 'pf', hits: 440, checkpoints: [] });
const m = r.machine, A = n => m.addr(n), M = m.m0, c = m.cpu;
const snap0 = Uint8Array.from(M), snap1 = Uint8Array.from(m.m1), regs = { a: c.a, x: c.x, y: c.y, sp: c.sp, pc: c.pc, c: c.c, z: c.z, n: c.n, v: c.v, d: c.d, i: c.i };
const restore = () => { M.set(snap0); m.m1.set(snap1); Object.assign(c, regs); };
const sectorAt = (x, y) => { for (let s = 0; s < L.numSectors; s++) if (LL.inside(L, s, x, y)) return s; return -1; };
const sv = v => ((v << 16) >> 16) / 256;
const push = (x, y, s) => { restore(); for (const [v, lo] of [[x, '_playerx'], [y, '_playery']]) { const q = Math.round(v * 256) & 0xffff; M[A(lo)] = q & 255; M[A(lo) + 1] = q >> 8; } M[A('_playerSector')] = s;
  c.push(0xff); c.push(0xf9); c.pc = A('_push_out'); let i = 0; for (; i < 2e6 && c.pc !== 0xfffa; i++) m.step();
  return { sec: M[A('_playerSector')], x: sv(M[A('_playerx')] | M[A('_playerx') + 1] << 8), y: sv(M[A('_playery')] | M[A('_playery') + 1] << 8), hung: i >= 2e6 }; };
const clear = (x, y) => { for (let s = 0; s < L.numSectors; s++) { const S = L.sectors[s]; for (let k = 0; k < S.n; k++) { const a = S.v[k], b = S.v[(k + 1) % S.n], ex = L.vx[b] - L.vx[a], ey = L.vy[b] - L.vy[a], len = Math.hypot(ex, ey), h = Math.abs((x - L.vx[a]) * ey - (y - L.vy[a]) * ex) / len, t = ((x - L.vx[a]) * ex + (y - L.vy[a]) * ey) / (len * len); if (h < 0.05 && t > -0.05 && t < 1.05) return false; } } return true; };
const winPair = (a, b) => { for (let e = 0; e < L.numEdges; e++) if (LL.texType(L.tex[e]) === 2 && (L.s1[e] === a && L.s2[e] === b || L.s1[e] === b && L.s2[e] === a)) return true; return false; };
const groups = new Map(); let n = 0, bad = 0, changed = 0;
const inc = Array.from({ length: L.numVerts }, () => new Set()); for (let e = 0; e < L.numEdges; e++) for (const u of LL.usesOf(L, e)) { inc[u.a].add(e); inc[u.b].add(e); }
const fans = []; for (let v = 0; v < L.numVerts; v++) if ([...inc[v]].filter(e => L.s1[e] >= 0 && L.s2[e] >= 0).length >= 3) fans.push(v);
const dirs16 = Array.from({ length: 16 }, (_, k) => [Math.cos(k * Math.PI / 8 + 0.07), Math.sin(k * Math.PI / 8 + 0.07)]);
for (const v of fans) for (let dx = -2.6; dx <= 2.6; dx += 0.4) for (let dy = -2.6; dy <= 2.6; dy += 0.4) { const x0 = L.vx[v] + dx + 0.013, y0 = L.vy[v] + dy + 0.011, s0 = sectorAt(x0, y0); if (s0 < 0 || !clear(x0, y0)) continue;
  for (const [ux, uy] of dirs16) for (const step of [0.2, 0.4, 0.8]) { const x1 = x0 + ux * step, y1 = y0 + uy * step, s1 = sectorAt(x1, y1); if (s1 < 0 || !clear(x1, y1) || winPair(s0, s1)) continue;
    const o = push(x1, y1, s0); if (!o.hung && !clear(o.x, o.y)) continue;      // (a push that leaves him on an edge line, within the 1/256 of a unit of the game: either sector is right)
    n++; if (s1 !== s0) changed++; const real = sectorAt(o.x, o.y);
    if (o.hung || o.sec !== real) { bad++; const k = `${s0} -> ${s1} (really ${real}) kept ${o.sec}`, g = groups.get(k) || { c: 0, ex: '' }; g.c++; if (!g.ex) g.ex = `(${x0.toFixed(2)}, ${y0.toFixed(2)}) to (${x1.toFixed(2)}, ${y1.toFixed(2)})`; groups.set(k, g); } } }
if (bad) console.log([...groups.entries()].map(([k, g]) => `  ${g.c}x ${k}, e.g. ${g.ex}`).join('\n'));
const enough = n > 10000 && changed > 1000;
console.log(`${bad || !enough ? 'FAIL' : 'PASS'}: ${n} moves near the ${fans.length} fan vertices (${changed} into another sector): ${bad} leave the player in a sector his point is not in${enough ? '' : ' (too few moves to mean anything)'}`);
process.exit(bad || !enough ? 1 : 0);
