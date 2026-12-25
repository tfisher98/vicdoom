// viewmodel.mjs <walls.json> [verbose] -- error model of analytic wall projection, over the walls the game really drew (tools/wallcap.mjs).
//
// The game's own view-space integers x1, y1, dx, dy of each wall are the input. For column c the ray has slope s = (2c+3)/32 (default build) or /64 (BIGVIEW); it meets the wall at
//   t = (s*y1 - x1) / (dx - s*dy),  curY = y1 + dy*t,  h = K / curY  (K = 32768, or 65536 in BIGVIEW, capped at 255 there),  texI from t.
// That is the EXACT picture (floats). Compared with it:
//   current    what the game drew (h from div128over's 8-bit log and exp, per column; texI from div88's t)
//   stage A    1/z is linear in the screen column, so h is a straight line between the wall's two ends and t = lam*wB / (wA*(1-lam) + wB*lam), lam = (c-uA)/(uB-uA).
//              Only the ends are computed with logs: wA = K/yA, wB = K/yB, uA = 16*xA/yA - 1.5 (the column the ray hits at)... through a log of chosen precision.
// Log variants are LEST's (SEAMLOG): a 16-bit value normalised, the top M mantissa bits pick a bucket CENTRE (unbiased), S steps an octave; a quotient is a log difference.
import { readFileSync } from 'fs';
const [file, verbose] = process.argv.slice(2);
const D = JSON.parse(readFileSync(file, 'utf8')); const BIG = D.big;
const K = BIG ? 65536 : 32768, SLOPE = BIG ? 64 : 32, HMAX = BIG ? 255 : 127, FULL = BIG ? 40 : 32, COLS = BIG ? 64 : 32;
// ---- the exact picture of one column of one wall (null when the ray misses the wall) ----
const exact = (w, c) => {
  const s = (2 * c + 3) / SLOPE, den = w.dx - s * w.dy; if (den <= 0) return null;
  const t = (s * w.y1 - w.x1) / den; if (t < 0 || t > 1) return { t, miss: true };
  const y = w.y1 + w.dy * t; if (y <= 0) return null;
  return { t, y, h: Math.min(HMAX + 1, K / y) };
};
// texture column from t, the game's way
const texOf = (w, t) => { const ti = Math.min(255, Math.floor(t * 256)); return w.fit === 1 ? ti >> 4 : w.fit === 2 ? -1 : ((((ti >> 1) * w.len) >> 5) & 15); };
// ---- quantised log / exp, LEST style ----
// logq(v, S, M): v > 0 real. normalise to m in [1,2) * 2^e; the mantissa is cut to M bits (the top one is the leading 1) and the bucket's centre is used; log in 1/S octave steps.
const logq = (v, S, M, edge) => {
  const e = Math.floor(Math.log2(v)); let m = v / 2 ** e;                    // [1, 2)
  const nb = 2 ** (M - 1), j = Math.min(nb - 1, Math.floor((m - 1) * nb)), mc = 1 + (j + (edge ? 0 : 0.5)) / nb;   // edge: the bucket's start, as the game's log2tab is
  return e * S + Math.round(S * Math.log2(mc));
};
// expq(l, S, F): 2^(l/S) with the fraction part from a table of S entries, the result kept to F fraction bits
const expq = (l, S, F) => { const e = Math.floor(l / S), f = l - e * S; const v = 2 ** e * (1 + Math.floor(256 * (2 ** (f / S) - 1) + 0.5) / 256); return Math.round(v * 2 ** F) / 2 ** F; };
const variants = [
  { name: 'exact ends, no logs (the floor of stage A)', exact: true },
  { name: 'S=64  M=7  (LEST as shipped)', S: 64, M: 7 },
  { name: 'S=64  M=8', S: 64, M: 8 },
  { name: 'S=128 M=8', S: 128, M: 8 },
  { name: 'S=256 M=8', S: 256, M: 8 },
  { name: 'S=256 M=9  (the game\'s table, centred)', S: 256, M: 9 },
  { name: 'S=256 M=9, bucket start (log2tab as is)', S: 256, M: 9, edge: true },
  { name: 'S=512 M=10', S: 512, M: 10 },
  // LEST's other log: the height lookup (hLogT/hExpT, build-iray.mjs). A row is the value folded 32 rows an octave (5 fraction bits = M=6), the exp table has S=40 steps an octave and
  // returns whole pixels (F=0); HFRAC adds 3 bits of the value below the row (M=9) and quarter pixels (F=2).
  { name: 'LEST height lookup: 32 rows/oct, S=40, whole px', S: 40, M: 6, F: 0 },
  { name: 'LEST height lookup + HFRAC: M=9, S=40, 1/4 px', S: 40, M: 9, F: 2 },
];
// the end of a wall as stage A computes it: (x, y) view coordinates -> { w = K/y, u = SLOPE/2 * x/y - 1.5 } through logs of variant v
const endOf = (x, y, v) => {
  if (v.exact) return { w: K / y, u: (SLOPE / 2) * x / y - 1.5 };
  const F = v.F ?? 4;
  const ly = logq(y, v.S, v.M, v.edge), w = expq(Math.round(Math.log2(K) * v.S) - ly, v.S, F);
  const ax = Math.abs(x), u = ax === 0 ? 0 : Math.sign(x) * expq(logq(ax, v.S, v.M, v.edge) - ly + Math.round(Math.log2(SLOPE / 2) * v.S), v.S, Math.max(F, 2));
  return { w, u: u - 1.5 };
};
// the wall's two ends at the near plane if one is behind it; exact clip in floats, as the game's denom <= 0 break does per column
const NEAR = 4;
const clip = w => {
  let a = { x: w.x1, y: w.y1, f: 0 }, b = { x: w.x1 + w.dx, y: w.y1 + w.dy, f: 1 };
  if (a.y < NEAR && b.y < NEAR) return null;
  const cut = (p, q) => { const f = (NEAR - p.y) / (q.y - p.y); return { x: p.x + f * (q.x - p.x), y: NEAR, f: p.f + f * (q.f - p.f) }; };
  if (a.y < NEAR) a = cut(a, b); else if (b.y < NEAR) b = cut(b, a);
  return [a, b];
};
// ---- statistics ----
const mk = () => ({ n: 0, sum: 0, abs: 0, max: 0, maxAt: '', exact: 0, two: 0, tex: 0, texN: 0 });
// err = (the integer h drawn) - floor(exact h): 0 is the picture an exact renderer draws; the mean of the signed error is the bias
const add = (st, err, tag) => { st.n++; st.sum += err; st.abs += Math.abs(err); if (Math.abs(err) > st.max) { st.max = Math.abs(err); st.maxAt = tag; } if (err === 0) st.exact++; if (Math.abs(err) >= 2) st.two++; };
const rows = { current: { all: mk(), near: mk(), tex: mk() } };
for (const v of variants) rows[v.name] = { all: mk(), near: mk(), tex: mk() };
let skipped = 0, used = 0;
for (const f of D.frames) for (const w of f.walls) {
  const ends = clip(w);
  for (const col of w.cols) {
    const ex = exact(w, col.x); if (!ex || ex.miss) { skipped++; continue; }
    used++;
    const tag = `hit ${f.hit} x=${col.x} h=${ex.h.toFixed(2)}`;
    const hc = Math.min(HMAX, ex.h), near = ex.h >= FULL;                 // h at or above FULL is drawn as a full-height column: only its texture scale depends on it
    const cur = { all: rows.current.all, near: rows.current.near };
    const hi = Math.floor(hc);
    add(rows.current.all, col.h - hi, tag); if (!near) add(rows.current.near, col.h - hi, tag);
    const tx = texOf(w, ex.t); if (tx >= 0) { rows.current.tex.n++; if (col.texI !== tx) rows.current.tex.tex++; }
    if (!ends) continue;
    for (const v of variants) {
      const A = endOf(ends[0].x, ends[0].y, v), B = endOf(ends[1].x, ends[1].y, v);
      const lam = (col.x - A.u) / (B.u - A.u);
      const h = Math.min(HMAX, A.w + (B.w - A.w) * lam);
      const r = rows[v.name]; add(r.all, Math.floor(h) - hi, tag); if (!near) add(r.near, Math.floor(h) - hi, tag);
      const t = Math.max(0, Math.min(255 / 256, lam * B.w / (A.w * (1 - lam) + B.w * lam)));
      const tm = texOf(w, ends[0].f + t * (ends[1].f - ends[0].f)); if (tx >= 0) { r.tex.n++; if (tm !== tx) r.tex.tex++; }
    }
  }
}
const pad = (s, n) => String(s).padEnd(n), f2 = x => x.toFixed(3);
console.log(`${file}: ${BIG ? 'BIGVIEW 64 columns' : 'default 32 columns'}, ${D.frames.length} frames, ${used} wall columns compared (${skipped} where the ray misses the wall in exact arithmetic), exact picture = floats`);
console.log(`error = the integer h drawn minus floor(exact h), over columns with h < ${FULL} (the rest are full-height columns; "all" includes them, capped at ${HMAX})`);
console.log(pad('', 44) + pad('bias', 8) + pad('mean|e|', 9) + pad('worst', 7) + pad('= exact', 9) + pad('|e|>=2', 8) + pad('worst(all)', 11) + 'texI differs');
for (const [name, r] of Object.entries(rows)) {
  const a = r.near, b = r.all;
  console.log(pad(name, 44) + pad(f2(a.sum / a.n).slice(0, 6), 8) + pad(f2(a.abs / a.n).slice(0, 6), 9) + pad(a.max, 7) + pad((100 * a.exact / a.n).toFixed(1) + '%', 9) + pad(a.two, 8) + pad(b.max, 11) + `${r.tex.tex}/${r.tex.n} = ${(100 * r.tex.tex / Math.max(1, r.tex.n)).toFixed(2)}%`);
  if (verbose) console.log('     worst h<' + FULL + ': ' + a.maxAt);
}
// ---- the ends alone, independent of the walk: w = K/y through each log, swept over y, as an error in ROWS (what the eye sees) ----
console.log(`\nthe end value w = K/y alone, swept over y (every integer and 3 fractions between, where w is 4 .. ${HMAX}): error in rows of h`);
console.log(pad('', 44) + pad('bias', 8) + pad('rms', 8) + pad('worst', 8) + pad('worst, w<' + FULL, 12) + 'worst, w>=' + FULL);
for (const v of variants.filter(v => !v.exact)) {
  let s = 0, s2 = 0, mx = 0, mxN = 0, mxF = 0, n = 0;
  for (let y = Math.ceil(K / HMAX); y <= K / 4; y++) for (const fr of [0, 0.25, 0.5, 0.75]) {
    const yy = y + fr, t = K / yy, e = endOf(1, yy, v).w - t; s += e; s2 += e * e; n++; mx = Math.max(mx, Math.abs(e)); if (t < FULL) mxN = Math.max(mxN, Math.abs(e)); else mxF = Math.max(mxF, Math.abs(e)); }
  console.log(pad(v.name, 44) + pad((s / n).toFixed(3), 8) + pad(Math.sqrt(s2 / n).toFixed(3), 8) + pad(mx.toFixed(2), 8) + pad(mxN.toFixed(2), 12) + mxF.toFixed(2));
}
