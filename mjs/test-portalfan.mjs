// test-portalfan.mjs -- vertices where three or more portal edges meet (a fan of sectors round a vertex: the sector features of the colour schemes and the windows make them). The sector walk took an edge with one end
// behind the camera for a front edge by the screen column of that vertex (the far end on its own side of the view), which is wrong when the edge crosses the camera plane on the other side: the walk then went
// round the vertex for ever (34 -> 35 -> 13 -> 34 ...) and the game hung. hsFfO (asm/hrwalls.asm) now mirrors the vertex behind the camera (hsMirror) to see which way the edge goes, and takes no edge that has
// nothing in front of the camera.
//   builds the game with tests/levels/e1m1-portalfan.asm as the level 1 (BUILD_VARIANT=portalfan: build/portalfan/), then renders from points round every vertex that has 3 or more portal edges (8 directions, 2 distances, 4 angles),
//   round the same number of vertices of 2 and of 1 portal edge, and the pose of the crash (sector 34, angle 0): every frame must return (each from a clean copy of the machine)
import { execFileSync } from 'child_process';
import { createRequire } from 'module';
import { readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { runScenarioFast } from './tools/scenfast.mjs';
import { SCENARIOS } from './tests/scenarios.mjs';
const HERE = dirname(fileURLToPath(import.meta.url)), LVL = join(HERE, 'tests/levels/e1m1-portalfan.asm');
if (process.env.PORTALFAN_NOBUILD !== '1') execFileSync(process.execPath, [join(HERE, 'build.mjs')], { cwd: join(HERE, '..'), stdio: 'pipe', maxBuffer: 1 << 26, env: { ...process.env, BUILD_VARIANT: 'portalfan', LEVEL1: LVL, HALFRES: '1', CHARQUAD: '1', LINWALL: '1' } });
const LL = createRequire(import.meta.url)('./tools/leveled/level.cjs'), L = LL.parse(readFileSync(LVL, 'utf8'));
const r = await runScenarioFast(join(HERE, 'build/portalfan/doom128.d64'), join(HERE, 'build/portalfan/img'), { ...SCENARIOS.level1, name: 'fan', hits: 440, checkpoints: [] });
const m = r.machine, A = n => m.addr(n), M = m.m0, c = m.cpu, sp0 = c.sp;
const snap0 = Uint8Array.from(M), snap1 = Uint8Array.from(m.m1), regs = { a: c.a, x: c.x, y: c.y, sp: c.sp, pc: c.pc, c: c.c, z: c.z, n: c.n, v: c.v, d: c.d, i: c.i };
const restore = () => { M.set(snap0); m.m1.set(snap1); Object.assign(c, regs); };
const setA = a => { c.sp = sp0; c.push(0xff); c.push(0xf9); c.a = a; c.pc = A('_setCameraAngle'); for (let i = 0; i < 1e5 && c.pc !== 0xfffa; i++) m.step(); };
const put = (x, y, s, a) => { for (const [v, lo] of [[x, '_playerx'], [y, '_playery']]) { const q = Math.round(v * 256) & 0xffff; M[A(lo)] = q & 255; M[A(lo) + 1] = q >> 8; } M[A('_playerSector')] = s; setA(a); };
const sectorAt = (x, y) => { for (let s = 0; s < L.numSectors; s++) if (LL.inside(L, s, x, y)) return s; return -1; };
const LIMIT = 3e5; let frames = 0, hung = 0; const bad = [];
const frame = (x, y, s, a, tag) => { restore(); put(x, y, s, a); c.sp = sp0; c.push(0xff); c.push(0xf9); c.pc = A('_displayRenderFrame'); let i = 0; for (; i < LIMIT && c.pc !== 0xfffa; i++) m.step(); frames++; if (i >= LIMIT) { hung++; if (bad.length < 6) bad.push(`${tag} at (${x.toFixed(2)}, ${y.toFixed(2)}) sector ${s} angle ${a}`); } };
frame(36.453125, 1.12109375, 34, 0, 'the crash pose');
frame(37.4, 2, 13, 0, 'on the line of edge 134');
const inc = Array.from({ length: L.numVerts }, () => new Set());
for (let e = 0; e < L.numEdges; e++) for (const u of LL.usesOf(L, e)) { inc[u.a].add(e); inc[u.b].add(e); }
const por = v => [...inc[v]].filter(e => L.s1[e] >= 0 && L.s2[e] >= 0).length;
const fans = [], two = [], one = [];
for (let v = 0; v < L.numVerts; v++) { const p = por(v); (p >= 3 ? fans : p === 2 ? two : p === 1 ? one : []).push(v); }
const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1], [0.7, 0.7], [-0.7, -0.7], [0.7, -0.7], [-0.7, 0.7]], dists = [0.6, 1.5], pick = vs => vs.filter((_, i) => i % Math.max(1, Math.floor(vs.length / fans.length)) === 0).slice(0, fans.length);
for (const [name, vs] of [['fan', fans], ['2 portals', pick(two)], ['1 portal', pick(one)]]) for (const v of vs) for (const [dx, dy] of dirs) for (const d of dists) { const x = L.vx[v] + dx * d, y = L.vy[v] + dy * d, s = sectorAt(x, y); if (s < 0) continue; for (let a = 0; a < 64; a += 16) frame(x, y, s, a, `vertex ${v} (${name})`); }
console.log(`${hung ? 'FAIL' : 'PASS'}: ${frames} frames from the poses round ${fans.length} fan vertices (3 or more portal edges), as many of 2 and of 1, the crash pose and a pose on an edge's line: ${hung} did not return${bad.length ? ' (' + bad.join('; ') + ')' : ''}`);
process.exit(hung ? 1 : 0);
