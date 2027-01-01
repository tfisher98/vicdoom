// errstat.mjs <d64> <imgDir> [angleStep=4] -- where do the wall ends land against the geometry (in columns)? For every wall the walk draws, its far end (the vertex nxt) and near end (cur):
//   b_T  the boundary the walk uses (xfvertScreenX: the log/exp division of the transformed vertex, kept inside the span)
//   b_R  the boundary the ray test makes of it at the far end: b_T minus the columns hwBeyond rejects
//   s    the float screen position of the same transformed vertex (K * X / Y, K calibrated); ideal rounding gives mean |b - s| = 0.25
import { runScenarioFast } from './scenfast.mjs';
import { SCENARIOS } from '../tests/scenarios.mjs';
import { readFileSync } from 'fs';
import { join } from 'path';
const [d64, img, astepArg = '4'] = process.argv.slice(2), ASTEP = +astepArg;
const syms = JSON.parse(readFileSync(join(img, 'syms.json'), 'utf8')), A = n => { if (syms[n] === undefined) throw new Error('no symbol ' + n); return syms[n]; };
const w = (M, a) => M[a] | M[a + 1] << 8, s16 = v => v > 32767 ? v - 65536 : v, s8 = v => v > 127 ? v - 256 : v;
const snapshot = m => { const s = { own: {}, cpu: {} }; for (const [k, v] of Object.entries(m)) { if (ArrayBuffer.isView(v)) s.own[k] = v.slice(); else if (typeof v === 'number' || typeof v === 'boolean') s.own[k] = v; } for (const [k, v] of Object.entries(m.cpu)) if (typeof v === 'number' || typeof v === 'boolean') s.cpu[k] = v; return s; };
const restore = (m, s) => { for (const [k, v] of Object.entries(s.own)) { if (ArrayBuffer.isView(v)) m[k].set(v); else m[k] = v; } for (const [k, v] of Object.entries(s.cpu)) m.cpu[k] = v; };
const FROM = 430, TO = 780, STEP = 6, got = []; let hit = 0;
const setup = m => { const M = m.m0; const o = m.step.bind(m); m.step = () => { if (m.cpu.pc === A('_readInput')) { hit++; if (hit >= FROM && hit <= TO && (hit - FROM) % STEP === 0) got.push({ x: w(M, A('_playerx')), y: w(M, A('_playery')), s: M[A('_playerSector')] }); } return o(); }; };
const r = await runScenarioFast(d64, img, { ...SCENARIOS.level1, name: 'err', hits: TO + 1, checkpoints: [] }, { setup });
const m = r.machine, M = m.m0; m.step = Object.getPrototypeOf(m).step.bind(m);
let cnt = 0; m.hooks[A('_readInput')] = () => { cnt++; return cnt >= 3 ? 'stop' : undefined; };
const snap = snapshot(m);
const vtx = i => ({ X: s16(M[A('xfvertXlo') + i] | M[A('xfvertXhi') + i] << 8), Y: s16(M[A('xfvertYlo') + i] | M[A('xfvertYhi') + i] << 8), cls: M[A('xfvertCls') + i], sx: s8(M[A('xfvertScreenX') + i]) });
const walls = []; let ctx = null, inRender = false;
const fin = () => { if (ctx) walls.push(ctx); ctx = null; };
m.hooks[A('hsDrawWall')] = () => { fin(); const c = M[A('hsCurI')], n = M[A('hsNxtI')]; ctx = { cur: vtx(c), nxt: vtx(n), curX: s8(M[A('hsCurX')]), nxtX: s8(M[A('hsNxtX')]), nb: 0 }; };
m.hooks[A('hwBeyond')] = () => { if (ctx) ctx.nb++; };
m.hooks[A('_displayRenderFrame')] = () => { fin(); };
let frames = 0;
for (const p of got) for (let ang = 0; ang < 64; ang += ASTEP) {
  restore(m, snap); M[A('_godMode')] = 1; M[A('_health')] = 100; M[A('_playerx')] = p.x & 255; M[A('_playerx') + 1] = p.x >> 8; M[A('_playery')] = p.y & 255; M[A('_playery') + 1] = p.y >> 8; M[A('_playera')] = ang; M[A('_playerSector')] = p.s;
  cnt = 0; ctx = null; m.hooks[A('_readInput')] = () => { cnt++; return cnt >= 3 ? 'stop' : undefined; };
  if (!m.run(6e6)) continue; fin(); frames++;
}
// K: the screen column per unit of X / Y
const ratios = []; for (const c of walls) for (const v of [c.cur, c.nxt]) if (v.cls === 2 && v.Y > 400) { const q = v.X / v.Y; if (Math.abs(q) > 0.15 && Math.abs(q) < 0.9) ratios.push(v.sx / q); }
ratios.sort((a, b) => a - b);
const vs = []; for (const c of walls) for (const v of [c.cur, c.nxt]) if (v.cls === 2 && v.Y > 400 && Math.abs(v.sx) < 38) vs.push(v);
let K = 0, best = 1e9; const sweep = [];
for (let k = 28; k <= 36; k += 0.05) { let s = 0; for (const v of vs) s += Math.abs(v.sx - k * v.X / v.Y); s /= vs.length; if (s < best) { best = s; K = k; } if (Math.abs(k - Math.round(k)) < 0.026) sweep.push(k.toFixed(0) + ':' + s.toFixed(3)); }
console.log('K sweep (mean |sx - K X/Y| over ' + vs.length + ' vertices):', sweep.join('  '), ' best K', K.toFixed(2), 'MAE', best.toFixed(3));
for (const sgn of [1, -1]) { let s = 0, n = 0; for (const v of vs) if (Math.sign(v.X) === sgn) { s += v.sx - K * v.X / v.Y; n++; } console.log('  mean (sx - s) for X', sgn > 0 ? '>0' : '<0', (s / n).toFixed(3)); }
const SH = +(process.env.SH ?? 0); if (process.env.K) K = +process.env.K;
console.log(`${frames} frames, ${walls.length} walls; K = ${K.toFixed(3)} columns per X/Y (from ${ratios.length} vertices, spread ${ratios[Math.floor(ratios.length * .1)].toFixed(2)}..${ratios[Math.floor(ratios.length * .9)].toFixed(2)})`);
const stat = (name, es, ints) => { const ab = es.map(Math.abs); const mae = ab.reduce((a, b) => a + b, 0) / ab.length; const h = {}; for (const e of ints) h[e] = (h[e] ?? 0) + 1; console.log(`${name.padEnd(46)} n=${String(es.length).padStart(4)}  mean|b-s| ${mae.toFixed(3)}  mean (b-s) ${(es.reduce((a, b) => a + b, 0) / es.length).toFixed(3)}  max|b-s| ${Math.max(...ab).toFixed(2)}   b-round(s): ${Object.entries(h).sort((a, b) => a[0] - b[0]).map(([k, v]) => k + ':' + v).join(' ')}`); };
const far = [], nearT = [], farR = [], ideal = [];
for (const c of walls) {
  if (c.nxt.cls !== 2 || c.nxt.Y < 400) continue;
  const s = (K * c.nxt.X / c.nxt.Y - SH); if (Math.abs(s) > 36 || c.nxtX !== c.nxt.sx) continue;      // an end the span does not clip
  far.push({ e: c.nxtX - s, i: c.nxtX - Math.round(s) }); farR.push({ e: c.nxtX - c.nb - s, i: c.nxtX - c.nb - Math.round(s) }); ideal.push({ e: Math.round(s) - s, i: 0 });
}
for (const c of walls) {
  if (c.cur.cls !== 2 || c.cur.Y < 400) continue;
  const s = (K * c.cur.X / c.cur.Y - SH); if (Math.abs(s) > 36 || c.curX !== c.cur.sx) continue;
  nearT.push({ e: c.curX - s, i: c.curX - Math.round(s) });
}
stat('ideal rounding (b = round(s))', ideal.map(x => x.e), ideal.map(x => x.i));
stat('far end, transform boundary (what the span uses)', far.map(x => x.e), far.map(x => x.i));
stat('far end, after the ray test rejects past-end cols', farR.map(x => x.e), farR.map(x => x.i));
stat('near end (start), transform boundary', nearT.map(x => x.e), nearT.map(x => x.i));
console.log(`walls with at least one past-the-end column: ${walls.filter(c => c.nb).length} of ${walls.length}`);
// least squares of each boundary against q = X / Y at the far end: b = a q + c  (the slope is the scale in columns per X/Y, c the offset), and the scatter about the line
const lsq = (xs, ys) => { const n = xs.length, mx = xs.reduce((a, b) => a + b, 0) / n, my = ys.reduce((a, b) => a + b, 0) / n; let sxx = 0, sxy = 0; for (let i = 0; i < n; i++) { sxx += (xs[i] - mx) ** 2; sxy += (xs[i] - mx) * (ys[i] - my); } const a = sxy / sxx, c = my - a * mx; let r = 0; for (let i = 0; i < n; i++) r += Math.abs(ys[i] - (a * xs[i] + c)); return { a, c, mae: r / n }; };
const Q = [], BT = [], BR = []; for (const c of walls) { if (c.nxt.cls !== 2 || c.nxt.Y < 400) continue; const q = c.nxt.X / c.nxt.Y; if (Math.abs(q * 31) > 36 || c.nxtX !== c.nxt.sx) continue; Q.push(q); BT.push(c.nxtX); BR.push(c.nxtX - c.nb); }
for (const [n, ys] of [['transform boundary', BT], ['ray-test boundary', BR]]) { const l = lsq(Q, ys); console.log(`${n.padEnd(22)} b = ${l.a.toFixed(3)} * X/Y ${l.c >= 0 ? '+' : '-'} ${Math.abs(l.c).toFixed(3)}   mean |b - line| ${l.mae.toFixed(3)}`); }
// the same for the near end (the transform boundary only)
const Q2 = [], B2 = []; for (const c of walls) { if (c.cur.cls !== 2 || c.cur.Y < 400) continue; const q = c.cur.X / c.cur.Y; if (Math.abs(q * 31) > 36 || c.curX !== c.cur.sx) continue; Q2.push(q); B2.push(c.curX); } { const l = lsq(Q2, B2); console.log(`near end transform     b = ${l.a.toFixed(3)} * X/Y ${l.c >= 0 ? '+' : '-'} ${Math.abs(l.c).toFixed(3)}   mean |b - line| ${l.mae.toFixed(3)}`); }
