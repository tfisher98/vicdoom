// movetest.mjs -- the objects' collision test (try_move of src/p_enemy.c: the sector an object would be in after a step, or $ff when a wall is in the way) run off the machine, in the 6502 emulator, from a
// memory dump of tools/scenedump.mjs (one scene of a level is enough: it reads the map, the doors and the object arrays).
//   node movetest.mjs <img> <dumpDir> [out.json]            play the cases with the code of the dump (the old, or the build's own), print cycles per call and a profile by routine
//   PATCH=1 PATCH_ASM=mjs/asm/hrmove.asm PATCH_CODE=2680 PATCH_DATA=3a00 node movetest.mjs <img> <dumpDir> [out.json]
//                                                           the module assembled on its own over the dump (tools/pushpatch.mjs), as for the player's push-out
//   node movetest.mjs cmp <a.json> <b.json>                 compare two runs case by case (the results must be equal), and the cycles
// A case: a sector, a point in it (raw units, 256 per map unit), a step (dx, dy) and the doors' states (a few of the level's doors closed). The points are the sector's own (a grid, inside the polygon),
// and many of them near its edges (0..1.5 units off a wall, the steps that cross the edge are the ones that matter); the steps are the monsters' (speed * the 8 directions) and the fireballs' (any direction).
import { readFileSync, writeFileSync } from 'fs';
import { openRig } from './pushrig.mjs';
import { CPU } from './emu.mjs';
import { patchPush } from './pushpatch.mjs';

if (process.argv[2] === 'cmp') {
  const a = JSON.parse(readFileSync(process.argv[3], 'utf8')), b = JSON.parse(readFileSync(process.argv[4], 'utf8'));
  let diff = 0, n = 0, ca = 0, cb = 0; const shown = [];
  for (let i = 0; i < a.length; i++) { n++; ca += a[i].cycles; cb += b[i].cycles; if (a[i].r !== b[i].r) { diff++; if (shown.length < 12) shown.push({ case: a[i].c, a: a[i].r, b: b[i].r }); } }
  console.log(`${n} cases, ${diff} different results; cycles a call: ${(ca / n).toFixed(0)} -> ${(cb / n).toFixed(0)} (${(100 * (cb - ca) / ca).toFixed(1)}%)`);
  for (const s of shown) console.log(JSON.stringify(s));
  process.exit(diff ? 1 : 0);
}

const [img, dumps, out] = process.argv.slice(2);
const LEVELS = (process.env.LEVELS ?? '1,2,3,4,5,6,7,8').split(',').map(Number);
const s8 = v => (v << 24) >> 24;
function prng(seed) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
const inside = (poly, x, y) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, yi] = poly[i], [xj, yj] = poly[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c; } return c; };

// the monsters' steps: speed * (xspeed, yspeed)[dir] (the game's tables; speeds as the monsters have them), and some free ones
const XS = [32, 22, 0, -22, -32, -22, 0, 22], YS = [0, 22, 32, 22, 0, -22, -32, -22];
function steps(rnd) {
  const out = [];
  for (const sp of [2, 4, 6, 8, 12]) for (let d = 0; d < 8; d++) out.push([sp * XS[d], sp * YS[d]]);
  for (let k = 0; k < 24; k++) { const a = rnd() * 2 * Math.PI, m = 40 + rnd() * 520; out.push([Math.round(Math.cos(a) * m), Math.round(Math.sin(a) * m)]); }
  return out;
}

function cases() {
  const all = [];
  for (const level of LEVELS) {
    const rig = openRig(img, dumps, String(level), '0', false), G = rig.geo, rnd = prng(level * 7919 + 13);
    const doors = []; for (const sec of G.sectors) for (const e of sec.edges) if (e.other !== 255 && !doors.includes(e.edge)) doors.push(e.edge);
    for (const sec of G.sectors) {
      const poly = sec.edges.map(e => [e.x1 * 256, e.y1 * 256]);
      const xs = poly.map(p => p[0]), ys = poly.map(p => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
      const pts = [];
      for (let t = 0; t < 400 && pts.length < 24; t++) { const x = Math.round(x0 + rnd() * (x1 - x0)), y = Math.round(y0 + rnd() * (y1 - y0)); if (inside(poly, x, y)) pts.push([x, y]); }
      // near the edges: a point 0.05..1.5 units inside an edge's line, along it
      for (const e of sec.edges) {
        const ex = (e.x2 - e.x1) * 256, ey = (e.y2 - e.y1) * 256, l = Math.hypot(ex, ey); if (!l) continue;
        for (let k = 0; k < 3; k++) {
          const t = 0.1 + 0.8 * rnd(), off = 12 + rnd() * 380, x = Math.round(e.x1 * 256 + ex * t + (ey / l) * off), y = Math.round(e.y1 * 256 + ey * t - (ex / l) * off);
          if (inside(poly, x, y)) pts.push([x, y]);
        }
      }
      for (const [x, y] of pts) {
        const st = steps(rnd);
        for (let k = 0; k < 14; k++) { const [dx, dy] = st[Math.floor(rnd() * st.length)]; const closed = rnd() < 0.2 ? doors.filter(() => rnd() < 0.5) : []; all.push({ level, sector: sec.s, x, y, dx, dy, closed }); }
      }
    }
  }
  return all;
}

const rigs = new Map(), res = [], acc = new Map();
let labels = null, addrs = null;
const t0 = Date.now();
for (const c of cases()) {
  let rig = rigs.get(c.level);
  if (!rig) {
    rig = openRig(img, dumps, String(c.level), '0', false); rig.base = Uint8Array.from(readFileSync(`${dumps}/${c.level}.0.bin`));
    rig.entry = rig.S._try_move;
    if (process.env.PATCH === '1') { const r = patchPush(img, rig.base); rig.entry = r.labels._try_move; labels = r.labels; }
    rigs.set(c.level, rig);
  }
  const S = rig.S, mem = Uint8Array.from(rig.base), w16 = (a, v) => { mem[a] = v & 255; mem[a + 1] = (v >> 8) & 255; };
  const o = 3; mem[S._objIndex] = o; mem[S.objSec + o] = c.sector;
  mem[S.objXlo + o] = c.x & 255; mem[S.objXhi + o] = (c.x >> 8) & 255; mem[S.objYlo + o] = c.y & 255; mem[S.objYhi + o] = (c.y >> 8) & 255;
  for (const e of c.closed) mem[S.doorStatus + e] = 1;
  w16(S._try_move_args + 2, c.dx);                       // trydx
  const cpu = new CPU(mem);
  cpu.a = c.dy & 255; cpu.x = (c.dy >> 8) & 255;         // trydy
  cpu.sp = 0xee; cpu.push(0x02); cpu.push(0xff); cpu.pc = rig.entry;
  let last = 0, lastPc = -1;
  const hook = process.env.PROF ? (cpu2) => { if (lastPc >= 0) { const n = nameOf(rig, lastPc); acc.set(n, (acc.get(n) ?? 0) + (cpu2.cycles - last)); } last = cpu2.cycles; lastPc = cpu2.pc; } : undefined;
  cpu.run([0x0300], 2e6, hook);
  res.push({ c: [c.level, c.sector, c.x, c.y, c.dx, c.dy, c.closed.length], r: cpu.a, cycles: cpu.cycles });
}
function nameOf(rig, pc) {
  if (labels && pc >= labels._try_move && pc < labels._try_move + 0x1000) { rig.mine ??= Object.entries(labels).filter(([k, v]) => v >= labels._try_move && v < labels._try_move + 0x1000).sort((x, y) => x[1] - y[1]); let best = rig.mine[0][0]; for (const [k, v] of rig.mine) { if (v <= pc) best = k; else break; } return best; }
  if (!rig.sorted) rig.sorted = Object.entries({ ...rig.S, ...(labels ?? {}) }).filter(([k, v]) => v < 0xd000 && typeof v === 'number' && !/^[_a-z]*L[0-9A-F]{4}$/.test(k) && !/_L[0-9A-F]{4}$/.test(k)).sort((a, b) => a[1] - b[1]);
  let lo = 0, hi = rig.sorted.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (rig.sorted[m][1] <= pc) lo = m; else hi = m - 1; }
  return rig.sorted[lo][0];
}
const total = res.reduce((s, x) => s + x.cycles, 0), blocked = res.filter(x => x.r === 255).length, moved = res.filter(x => x.r !== 255).length;
const sorted = [...res].sort((a, b) => a.cycles - b.cycles);
console.log(`${res.length} calls (${((Date.now() - t0) / 1000).toFixed(0)} s): mean ${(total / res.length).toFixed(0)} cycles, median ${sorted[res.length >> 1].cycles}, max ${sorted.at(-1).cycles}; blocked ${blocked}, free ${moved}, sector changes ${res.filter(x => x.r !== 255 && x.r !== x.c[1]).length}`);
if (process.env.PROF) { const rows = [...acc].sort((a, b) => b[1] - a[1]).slice(0, 40); for (const [n, v] of rows) console.log(String(n).padEnd(28), String((v / res.length).toFixed(0)).padStart(7), (100 * v / total).toFixed(1).padStart(6) + '%'); }
if (out) writeFileSync(out, JSON.stringify(res));
