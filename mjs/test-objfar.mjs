// test-objfar.mjs <d64> <imgDir> -- the width of an object in columns (HALFRES: _drawObject): W = round(h * k / 4) (k = texFrameWidthK: 8 5 4 3 2; the view is 2:1, K = 40 and h = 40960 / y: the original's k / 8 x 2), at least 1, at most 255, odd or even, at any distance. drawObject is run for an item at
// many distances in the middle of the view (the whole view as the span, nothing drawn yet) on the headless machine; the calls of _drawColumnTransparent are its columns, and there must be W of them. An object whose width came out
// 0 columns was not drawn at all (a lone barrel or item in the distance was missing until it came near enough for 4 columns), and the widths were all even (twice the half width).
import { runScenarioFast } from './tools/scenfast.mjs';
import { SCENARIOS } from './tests/scenarios.mjs';
const [d64, img] = process.argv.slice(2);
const r = await runScenarioFast(d64, img, { ...SCENARIOS.level1, name: 'objfar', hits: 440, checkpoints: [] });
const m = r.machine, A = n => m.addr(n), M = m.m0;
const NOBJ = M[A('numObj')];
const items = Array.from({ length: NOBJ }, (_, o) => o).filter(o => { const t = M[A('objType') + o]; return t >= 5 && t !== 13 && t !== 26 && M[A('texFrameHeight') + t] > 0; });
if (!items.length) throw new Error('no item in level 1');
const run = (item, vy) => {
  M.fill(0, A('filled'), A('filled') + 81);
  const w16 = (a, v) => { M[a] = v & 255; M[a + 1] = (v >> 8) & 255; };
  M[A('_drawObject_args') + 7] = item; w16(A('_drawObject_args') + 3, vy); w16(A('_drawObject_args') + 5, 0);
  M[A('_drawObjectsInSector_args')] = 40; M[A('_drawObjectsInSector_args') + 1] = (-40) & 255;      // the span: the whole view (x_R, x_L)
  const c = m.cpu; c.push(0xff); c.push(0xf9); c.a = 1; c.x = 0; c.pc = A('_drawObject'); let cols = 0, steps = 0;
  for (; steps < 3e6 && c.pc !== 0xfffa; steps++) { if (c.pc === A('_drawColumnTransparent')) cols++; m.step(); }
  if (c.pc !== 0xfffa) throw new Error('no return');
  return { cols, h: M[A('dobH')], k: M[A('texFrameWidthK') + M[A('objType') + item]] };
};
const widths = new Set(); let bad = 0, checked = 0;
for (const item of items.slice(0, 4)) for (let vy = 64; vy < 30000; vy = Math.ceil(vy * 1.03)) {
  const o = run(item, vy); if (o.h === 0) continue;
  const want = Math.max(1, (o.h * o.k + 2) >> 2); if (want > 70) continue; checked++; widths.add(want);
  if (o.cols !== want) { bad++; if (bad < 8) console.log(`  FAIL: item ${item} (k ${o.k}), vy ${vy}: h ${o.h}: ${o.cols} columns, wanted ${want}`); }
}
const odd = [...widths].filter(w => w & 1).length, one = widths.has(1);
console.log(`${bad || !odd || !one ? 'FAIL' : 'PASS'}: ${items.slice(0, 4).length} items, ${checked} distances: the columns drawn equal round(h * k / 4) (at least 1), ${odd} odd widths (1 included: ${one}), ${bad} wrong`);
process.exit(bad || !odd || !one ? 1 : 0);
