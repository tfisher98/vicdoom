// pushtest.mjs -- test cases for the player's wall collision (push_out) and a runner that plays them on a build's code in the emulator (tools/pushrig.mjs).
//   node pushtest.mjs gen  <img> <dumpDir> [out=mjs/tests/pushcases.json]   record the cases from the levels' geometry (the dumps of one scene per level)
//   node pushtest.mjs run  <img> <dumpDir> [cases=mjs/tests/pushcases.json] [out.json]   play them, print one row per case kind and the worst cases
// A case is a start (position 8.8, sector, heading 0..63) and a list of moves, one per frame (a string of keys F/B/L/R, the heading of the frame); after each move push_out is run, as the game's loop does.
// The kinds, all built from the real maps: slide (walk into a long wall at an angle: 6 angles from nearly along the wall to nearly head on; the player must glide along it at the speed the wall's tangent
// leaves, with no wall crossed and no stalling), corner (an inside corner of a room walked into: no sliding is possible, the player must settle there outside both walls), pillar (the outside corner of
// two walls grazed: a smooth turn round the vertex), portal (an open door's edge crossed: the sector changes), fuzz (random walks of 300 frames over a whole level).
// The checks, per frame: the player's point is inside the sector it says it is in (the polygon of the sector's edges), and its distance to every solid wall of that sector and of the sectors its open
// portals lead to is at least the collision radius less a tolerance (the radius is 2 map units = 512 raw).
import { readFileSync, writeFileSync } from 'fs';
import { openRig, segDist, R_INNER, R_OUTER } from './pushrig.mjs';
const [cmd, img, dumps, a3, a4] = process.argv.slice(2);
const U = 256, TOL = 32;
const LEVELS = (process.env.LEVELS ?? '1,2,3,4,5,6,7,8').split(',').map(Number);
const rigs = new Map(); const rigOf = l => rigs.get(l) ?? rigs.set(l, openRig(img, dumps, l)).get(l);

// ------------------------------------------------------------------ geometry (raw units)
const polyOf = sec => sec.edges.map(e => [e.x1 * U, e.y1 * U]);
function inside(poly, x, y) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c;
  }
  return c;
}
const edgeVec = e => { const ex = e.x2 - e.x1, ey = e.y2 - e.y1, l = Math.hypot(ex, ey); return { ex, ey, l, tx: ex / l, ty: ey / l, nx: ey / l, ny: -ex / l }; };   // the front normal (ey, -ex): the old code's height >= 0 side
function solidEdges(rig, sec) { return sec.edges.filter(e => rig.solid(sec, e)); }
const portalOf = (rig, sec) => sec.edges.filter(e => !rig.solid(sec, e));
// the walls near a sector: its own and those of the sectors across its open portals
function nearWalls(rig, sec) {
  const out = [...solidEdges(rig, sec).map(e => ({ sec: sec.s, e }))];
  for (const p of portalOf(rig, sec)) { const o = rig.geo.sectors[p.other]; if (o) for (const e of solidEdges(rig, o)) out.push({ sec: o.s, e }); }
  return out;
}
// a wall's end is a pillar of radius 384 (the doorway of level 1 is 3.61 units wide: a face's 516 and a pillar's 388 are what fit), a face's radius is 512
const clearOf = (rig, sec, x, y, skip = null) => { let m = Infinity, w = null; for (const { e } of nearWalls(rig, sec)) { const sd = segDist(e, x, y), d = sd.d + (sd.t < 0 || sd.t > 1 ? R_INNER - 384 : 0); if (d < m) { m = d; w = e; } } return { d: m, w }; };

// ------------------------------------------------------------------ the generator
function gen() {
  const cases = [], gates = []; let id = 0;
  const heads = (vx, vy) => { const th = Math.atan2(vx, vy); return ((Math.round(th / (Math.PI * 2) * 64) % 64) + 64) % 64; };
  const hvec = a => [Math.sin(a * Math.PI / 32), Math.cos(a * Math.PI / 32)];
  for (const level of LEVELS) {
    const rig = rigOf(level), G = rig.geo;
    const clear = (sec, x, y, r) => clearOf(rig, sec, x, y).d >= r;
    // ---- slides
    const walls = [];
    for (const sec of G.sectors) for (const e of solidEdges(rig, sec)) { const v = edgeVec(e); if (v.l >= 12) walls.push({ sec, e, v }); }
    walls.sort((a, b) => b.v.l - a.v.l);
    let took = 0; const used = new Set();
    for (const w of walls) {
      if (took >= 4 || used.has(w.sec.s)) continue;
      const { sec, e, v } = w, mx = (e.x1 + e.x2) / 2 * U, my = (e.y1 + e.y2) / 2 * U;
      used.add(sec.s); took++;
      for (const dirSign of [1, -1]) {
        // heading targets: the angle off the wall's tangent that the player walks at, into the wall
        for (const target of [6, 17, 34, 56, 73, 84]) {
          let best = null;
          for (let a = 0; a < 64; a++) {
            const [hx, hy] = hvec(a), along = (hx * v.tx + hy * v.ty) * dirSign, into = -(hx * v.nx + hy * v.ny);
            if (along <= 0 || into <= 0) continue;
            const ang = Math.atan2(into, along) * 180 / Math.PI;
            if (!best || Math.abs(ang - target) < Math.abs(best.ang - target)) best = { a, ang };
          }
          if (!best || Math.abs(best.ang - target) > 4) continue;
          // the room along the wall: frames so that the player stays 3 units short of the wall's end
          // the start: 4 units in from the wall's end it walks away from, 3.2 units off the wall (just outside the collision radius: the contact is at once), and the frames to walk the wall's length to 4 units short
          const t0 = dirSign > 0 ? 4 : v.l - 4, dist = 3.2, sx = e.x1 * U + (v.tx * t0 + v.nx * dist) * U, sy = e.y1 * U + (v.ty * t0 + v.ny * dist) * U;
          if (!inside(polyOf(sec), sx, sy)) continue;
          let near = Infinity; for (const o of solidEdges(rig, sec)) if (o !== e) near = Math.min(near, segDist(o, sx, sy).d); if (near < 2.3 * U) continue;
          const room = v.l - 8, frames = Math.max(8, Math.min(70, Math.floor(room * U / (4 * 127 * Math.cos(best.ang * Math.PI / 180)))));
          cases.push({ id: id++, kind: 'slide', level, sector: sec.s, edge: e.i, x: Math.round(sx), y: Math.round(sy), a: best.a, alpha: +best.ang.toFixed(1), dir: dirSign, frames, keys: 'F' });
        }
      }
    }
    // ---- corners (inside: the room's two walls meet at less than 180) and pillars (outside: more than 180)
    let cin = 0, cout = 0;
    for (const sec of G.sectors) {
      const n = sec.nv;
      for (let i = 0; i < n; i++) {
        const e1 = sec.edges[i], e2 = sec.edges[(i + 1) % n];
        if (!rig.solid(sec, e1) || !rig.solid(sec, e2)) continue;
        const a = edgeVec(e1), b = edgeVec(e2); if (a.l < 5 || b.l < 5) continue;
        const cross = a.ex * b.ey - a.ey * b.ex, dot = a.ex * b.ex + a.ey * b.ey, turn = Math.atan2(cross, dot) * 180 / Math.PI;      // < 0: turns right: an inside corner (interior on the right)
        const Vx = e2.x1 * U, Vy = e2.y1 * U;
        let ux = a.nx + b.nx, uy = a.ny + b.ny; const ul = Math.hypot(ux, uy); if (ul < 1e-6) continue; ux /= ul; uy /= ul;      // into the free space, away from the vertex
        if (turn < -25 && turn > -120 && cin < 3) {
          const sx = Vx + ux * 8 * U, sy = Vy + uy * 8 * U;
          if (!inside(polyOf(sec), sx, sy) || !clear(sec, sx, sy, 5 * U)) continue;
          cin++;
          for (const off of [0, 1, -1, 2, -2, 3, -3]) {
            const a0 = heads(-ux, -uy), ah = (a0 + off + 64) % 64;
            cases.push({ id: id++, kind: 'corner', level, sector: sec.s, edge: e1.i, x: Math.round(sx), y: Math.round(sy), a: ah, off, turn: +turn.toFixed(0), frames: 40, keys: 'F' });
          }
        }
      }
    }
    // ---- pillars: the jamb of an open portal grazed: the player walks through the opening 1.2 units from one of its ends (a solid wall of the next sector meets the portal there)
    let jc = 0;
    for (const sec of G.sectors) for (const e of portalOf(rig, sec)) {
      const v = edgeVec(e); if (v.l < 4 || v.l > 14 || jc >= 5) continue;
      jc++;
      for (const end of [0, 1]) {
        const Vx = (end ? e.x2 : e.x1) * U, Vy = (end ? e.y2 : e.y1) * U, sgn = end ? -1 : 1;      // along the portal, into the opening
        const sx = Vx + v.nx * 6 * U + v.tx * sgn * 1.2 * U, sy = Vy + v.ny * 6 * U + v.ty * sgn * 1.2 * U;
        if (!inside(polyOf(sec), sx, sy)) continue;
        cases.push({ id: id++, kind: 'pillar', level, sector: sec.s, edge: e.i, other: e.other, vx: Vx, vy: Vy, x: Math.round(sx), y: Math.round(sy), a: heads(-v.nx, -v.ny), frames: 16, keys: 'F' });
      }
    }
    // ---- portals
    let pc = 0;
    for (const sec of G.sectors) for (const e of portalOf(rig, sec)) {
      if (pc >= 5) break;
      const v = edgeVec(e); if (v.l < 5) continue;
      const mx = (e.x1 + e.x2) / 2 * U, my = (e.y1 + e.y2) / 2 * U, sx = mx + v.nx * 6 * U, sy = my + v.ny * 6 * U;
      if (!inside(polyOf(sec), sx, sy)) continue;
      const a0 = heads(-v.nx, -v.ny);
      for (const off of [0, 2]) cases.push({ id: id++, kind: 'portal', level, sector: sec.s, edge: e.i, other: e.other, x: Math.round(sx), y: Math.round(sy), a: (a0 + off) % 64, frames: 10, keys: 'F' });
      pc++;
      cases.push({ id: id++, kind: 'door', level, sector: sec.s, edge: e.i, other: e.other, gedge: e.edge, x: Math.round(sx), y: Math.round(sy), a: a0 % 64, frames: 16, keys: 'F' });
    }
    // ---- gates: a doorway narrower than 4.5 units (the doorway of level 1 is 3.61, level 2's door 4.0, open here) walked straight through from 6 units off: the ends' radius must leave room for the player
    for (const sec of G.sectors) for (const e of portalOf(rig, sec).concat(sec.edges.filter(q => q.other !== 255 && rig.closed(q.edge)))) {
      const v = edgeVec(e); if (v.l >= 4.5) continue;
      const mx = (e.x1 + e.x2) / 2 * U, my = (e.y1 + e.y2) / 2 * U, sx = mx + v.nx * 6 * U, sy = my + v.ny * 6 * U;
      if (!inside(polyOf(sec), sx, sy)) continue;
      gates.push({ kind: 'gate', level, sector: sec.s, edge: e.i, other: e.other, gedge: e.edge, x: Math.round(sx), y: Math.round(sy), a: heads(-v.nx, -v.ny), frames: 8, keys: 'F' });
    }
    // ---- fuzz
    for (let seed = 1; seed <= 6; seed++) cases.push({ id: id++, kind: 'fuzz', level, seed: level * 100 + seed, frames: 400 });
  }
  for (const g of gates) cases.push({ id: id++, ...g });      // after all the others: the ids of the other cases stay what they were
  return cases;
}

// ------------------------------------------------------------------ the runner
function prng(seed) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
function play(rig, c, tab) {
  const sec0 = c.sector;
  let st = { x: c.x, y: c.y, sector: sec0 }, a = c.a; const frames = [];
  if (c.kind === 'fuzz') {
    // start where the dump's player is: a valid place
    const m = rig.start; st = { x: m.x, y: m.y, sector: m.sector }; a = m.a;
  }
  rig.pokes = c.kind === 'door' ? [[rig.S.doorStatus + c.gedge, 1]] : c.kind === 'gate' ? [[rig.S.doorStatus + c.gedge, 0]] : [];
  const rnd = prng(c.seed ?? 1);
  for (let f = 0; f < c.frames; f++) {
    let keys = c.keys;
    if (c.kind === 'fuzz') {
      const r = rnd();
      if (rnd() < 0.25) a = (a + Math.round((rnd() - 0.5) * 8) + 64) % 64;
      keys = r < 0.7 ? 'F' : r < 0.8 ? 'B' : r < 0.9 ? 'L' : 'R';
      if (rnd() < 0.15) keys += 'F';
    }
    const sv = tab.sin[a], cv = tab.cos[a], ox = st.x, oy = st.y; let nx = st.x, ny = st.y;
    if (keys.includes('L')) { nx -= 2 * cv; ny += 2 * sv; }
    if (keys.includes('R')) { nx += 2 * cv; ny -= 2 * sv; }
    if (keys.includes('F')) { nx += 4 * sv; ny += 4 * cv; }
    if (keys.includes('B')) { nx -= 2 * sv; ny -= 2 * cv; }
    const wrap = v => ((v + 32768) & 65535) - 32768;
    const r = rig.push({ x: wrap(nx), y: wrap(ny), ox, oy, sector: st.sector });
    frames.push({ x: r.x, y: r.y, sector: r.sector, cycles: r.cycles, dx: nx - ox, dy: ny - oy, a, hit: r.x !== wrap(nx) || r.y !== wrap(ny) });
    st = { x: r.x, y: r.y, sector: r.sector };
  }
  return frames;
}
function judge(rig, c, fr) {
  const G = rig.geo; rig.pokes = c.kind === 'door' ? [[rig.S.doorStatus + c.gedge, 1]] : c.kind === 'gate' ? [[rig.S.doorStatus + c.gedge, 0]] : [];
  const _ = null, out = { id: c.id, kind: c.kind, level: c.level, frames: fr.length, cycles: fr.reduce((s, f) => s + f.cycles, 0) / fr.length, maxCycles: Math.max(...fr.map(f => f.cycles)) };
  out.dg = fr.reduce((h, f) => (Math.imul(h, 31) + f.x * 7 + f.y * 13 + f.sector) >>> 0, 0);      // a digest of every frame's position and sector: a change that must not alter the results leaves it as it was
  let minClear = Infinity, outside = 0, below = 0;
  for (const f of fr) {
    const sec = G.sectors[f.sector]; if (!sec) { outside++; continue; }
    // inside: the polygon, or within the tolerance of its boundary (the frame a portal is crossed)
    let ok = inside(polyOf(sec), f.x, f.y);
    if (!ok) { let md = Infinity; for (const e of sec.edges) md = Math.min(md, segDist(e, f.x, f.y).d); ok = md < TOL; }
    if (!ok) outside++;
    const cl = clearOf(rig, sec, f.x, f.y).d; if (cl < minClear) minClear = cl; if (cl < R_INNER - TOL) below++;
  }
  const hits = fr.filter(f => f.hit), free = fr.filter(f => !f.hit); out.hitFrames = hits.length; out.hitCycles = hits.reduce((s, f) => s + f.cycles, 0); out.freeCycles = free.reduce((s, f) => s + f.cycles, 0);
  out.minClear = +(minClear / U).toFixed(3); out.outside = outside; out.below = below;
  // kind specific
  if (c.kind === 'slide') {
    const sec = G.sectors[c.sector], e = sec.edges[c.edge], v = edgeVec(e), s0 = { x: c.x, y: c.y };
    let prev = s0, n = 0, sumM = 0, sumE = 0, maxErr = 0, stall = 0; const norm = [];
    for (const f of fr) {
      const clw = segDist(e, f.x, f.y), t = ((f.x - e.x1 * U) * v.tx + (f.y - e.y1 * U) * v.ty) / U;
      const inMid = t > 2.5 && t < v.l - 2.5 && clw.d < R_OUTER + 140;      // in contact with the wall's face, away from its ends
      if (inMid) {
        const meas = ((f.x - prev.x) * v.tx + (f.y - prev.y) * v.ty), exp = f.dx * v.tx + f.dy * v.ty;
        sumM += meas; sumE += exp; n++; maxErr = Math.max(maxErr, Math.abs(meas - exp)); if (Math.abs(meas) < 0.4 * Math.abs(exp)) stall++;
        norm.push(clw.d);
      }
      prev = f;
    }
    out.alpha = c.alpha; out.contact = n; out.speedRatio = n ? +(sumM / sumE).toFixed(3) : null; out.maxTanErr = +maxErr.toFixed(1); out.stalls = stall;
    out.normRange = norm.length ? +((Math.max(...norm) - Math.min(...norm)) / U).toFixed(3) : null; out.normMean = norm.length ? +(norm.reduce((s, x) => s + x, 0) / norm.length / U).toFixed(3) : null;
  } else if (c.kind === 'corner') {
    const last = fr.slice(-10); let jit = 0; for (let i = 1; i < last.length; i++) jit = Math.max(jit, Math.hypot(last[i].x - last[i - 1].x, last[i].y - last[i - 1].y));
    out.jitter = (c.turn <= -60 && Math.abs(c.off) <= 2) ? +jit.toFixed(1) : 0;
    const sec = G.sectors[c.sector], e1 = sec.edges[c.edge], e2 = sec.edges[(c.edge + 1) % sec.nv], f = fr[fr.length - 1];
    out.cornerClear = +(Math.min(segDist(e1, f.x, f.y).d, segDist(e2, f.x, f.y).d) / U).toFixed(3);
  } else if (c.kind === 'pillar') {
    const Vx = c.vx, Vy = c.vy;
    let md = Infinity, rev = 0, maxStep = 0, prev = { x: c.x, y: c.y };
    for (const f of fr) { md = Math.min(md, Math.hypot(f.x - Vx, f.y - Vy)); maxStep = Math.max(maxStep, Math.hypot(f.x - prev.x, f.y - prev.y)); if ((f.x - prev.x) * f.dx + (f.y - prev.y) * f.dy < 0) rev++; prev = f; }
    out.vertexClear = +(md / U).toFixed(3); out.maxStep = +maxStep.toFixed(0); out.reversals = rev;
  } else if (c.kind === 'portal') {
    out.crossed = fr.some(f => f.sector === c.other);
  } else if (c.kind === 'gate') {
    out.crossed = fr.some(f => f.sector === c.other);
  } else if (c.kind === 'door') {
    out.crossed = fr.some(f => f.sector === c.other);
    const sec = G.sectors[c.sector], e = sec.edges[c.edge], f = fr[fr.length - 1]; out.doorClear = +(segDist(e, f.x, f.y).d / U).toFixed(3);
  }
  return out;
}

if (cmd === 'gen') {
  const cases = gen();
  writeFileSync(a3 ?? 'mjs/tests/pushcases.json', JSON.stringify(cases));
  const by = {}; for (const c of cases) by[c.kind] = (by[c.kind] ?? 0) + 1;
  console.log(cases.length, 'cases:', JSON.stringify(by));
} else if (cmd === 'trace') {
  const cases = JSON.parse(readFileSync('mjs/tests/pushcases.json', 'utf8')), c = cases.find(q => q.id === +a3), rig = rigOf(c.level);
  if (c.kind === 'fuzz') { const m = Uint8Array.from(readFileSync(dumps + '/' + c.level + '.0.bin')), S = rig.S, r16 = x => (m[x] | m[x + 1] << 8) << 16 >> 16; rig.start = { x: r16(S._playerx), y: r16(S._playery), sector: m[S._playerSector], a: m[S._playera] }; }
  console.log(JSON.stringify(c));
  const fr = play(rig, c, rig.sinTable()); let px = c.x, py = c.y;
  for (const [i, f] of fr.entries()) { console.log(String(i).padStart(3), 'x', String(f.x).padStart(6), 'y', String(f.y).padStart(6), 'sec', f.sector, 'step', String(f.x - px).padStart(5), String(f.y - py).padStart(5), 'move', String(f.dx).padStart(5), String(f.dy).padStart(5), 'cyc', f.cycles, (() => { const sec = rig.geo.sectors[f.sector]; if (!sec) return 'NOSECTOR'; let ok = inside(polyOf(sec), f.x, f.y); if (!ok) { let md = Infinity; for (const e of sec.edges) md = Math.min(md, segDist(e, f.x, f.y).d); ok = md < TOL; } return (ok ? '' : 'OUTSIDE ') + 'clear ' + (clearOf(rig, sec, f.x, f.y).d / U).toFixed(2); })()); px = f.x; py = f.y; }
} else if (cmd === 'run') {
  const cases = JSON.parse(readFileSync(a3 ?? 'mjs/tests/pushcases.json', 'utf8')).filter(c => LEVELS.includes(c.level));
  const tabs = new Map(), res = [];
  const t0 = Date.now();
  for (const c of cases) {
    const rig = rigOf(c.level);
    if (!rig.start) { const m = Uint8Array.from(readFileSync(`${dumps}/${c.level}.0.bin`)), S = rig.S, r16 = x => (m[x] | m[x + 1] << 8) << 16 >> 16; rig.start = { x: r16(S._playerx), y: r16(S._playery), sector: m[S._playerSector], a: m[S._playera] }; }
    const tab = rig.tab ??= rig.sinTable();
    const fr = play(rig, c, tab); res.push(judge(rig, c, fr));
  }
  if (a4) writeFileSync(a4, JSON.stringify(res));
  report(res); console.log(`(${((Date.now() - t0) / 1000).toFixed(0)} s)`);
}

function report(res) {
  const mean = a => a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0, f = (x, d = 0) => x.toFixed(d);
  console.log('kind     cases frames  cyc/frame(mean)  cyc max   below-radius frames  outside frames  min clearance   frames pushed  cyc/pushed frame  cyc/free frame');
  for (const k of ['slide', 'corner', 'pillar', 'portal', 'door', 'gate', 'fuzz']) {
    const r = res.filter(x => x.kind === k); if (!r.length) continue;
    console.log(k.padEnd(8), String(r.length).padStart(5), String(r.reduce((s, x) => s + x.frames, 0)).padStart(6), f(mean(r.map(x => x.cycles))).padStart(12), String(Math.max(...r.map(x => x.maxCycles))).padStart(10),
      String(r.reduce((s, x) => s + x.below, 0)).padStart(14), String(r.reduce((s, x) => s + x.outside, 0)).padStart(16), String(Math.min(...r.map(x => x.minClear))).padStart(14), String(r.reduce((s, x) => s + x.hitFrames, 0)).padStart(14), f(r.reduce((s, x) => s + x.hitCycles, 0) / Math.max(1, r.reduce((s, x) => s + x.hitFrames, 0))).padStart(16), f(r.reduce((s, x) => s + x.freeCycles, 0) / Math.max(1, r.reduce((s, x) => s + x.frames - x.hitFrames, 0))).padStart(15));
  }
  const sl = res.filter(x => x.kind === 'slide' && x.contact > 3);
  if (sl.length) {
    console.log('\nslides: angle into the wall -> speed ratio (measured tangential / the free motion\'s), worst tangential error (raw), stalled frames, clearance mean and range (units)');
    const byA = new Map(); for (const x of sl) { const c = [6, 17, 34, 56, 73, 84].reduce((p, q) => Math.abs(q - x.alpha) < Math.abs(p - x.alpha) ? q : p); (byA.get(c) ?? byA.set(c, []).get(c)).push(x); }
    for (const [al, r] of [...byA].sort((p, q) => p[0] - q[0])) console.log(`  ${String(al).padStart(5)}  n=${String(r.length).padStart(3)}  ratio ${f(mean(r.map(x => x.speedRatio)), 3)} (min ${f(Math.min(...r.map(x => x.speedRatio)), 3)})  maxTanErr ${f(Math.max(...r.map(x => x.maxTanErr)), 1)}  stalls ${r.reduce((s, x) => s + x.stalls, 0)}  clear ${f(mean(r.map(x => x.normMean)), 3)} range ${f(Math.max(...r.map(x => x.normRange)), 3)}`);
  }
  const co = res.filter(x => x.kind === 'corner'); if (co.length) console.log(`\ncorners: ${co.length} cases, final clearance min ${Math.min(...co.map(x => x.cornerClear))} mean ${f(mean(co.map(x => x.cornerClear)), 3)}, jitter in the last 10 frames: worst ${Math.max(...co.map(x => x.jitter))} raw, mean ${f(mean(co.map(x => x.jitter)), 1)}`);
  const pi = res.filter(x => x.kind === 'pillar'); if (pi.length) console.log(`pillars: ${pi.length} cases, closest to the vertex ${Math.min(...pi.map(x => x.vertexClear))} units, largest step ${Math.max(...pi.map(x => x.maxStep))}, reversing frames ${pi.reduce((s, x) => s + x.reversals, 0)}`);
  const dr = res.filter(x => x.kind === 'door'); if (dr.length) console.log(`closed doors: ${dr.length} cases, crossed ${dr.filter(x => x.crossed).length}, closest to the door ${Math.min(...dr.map(x => x.doorClear))} units`);
  console.log('digest of all frames:', res.reduce((h, x) => (h + x.dg) >>> 0, 0).toString(16), '  cycles/frame, all cases:', (res.reduce((s, x) => s + x.cycles * x.frames, 0) / res.reduce((s, x) => s + x.frames, 0)).toFixed(0));
  const ga = res.filter(x => x.kind === 'gate'); if (ga.length) console.log(`gates (narrow doorways walked straight through): ${ga.length} cases, crossed ${ga.filter(x => x.crossed).length}`);
  const po = res.filter(x => x.kind === 'portal'); if (po.length) console.log(`portals: ${po.length} cases, crossed ${po.filter(x => x.crossed).length}`);
}
export { report };
