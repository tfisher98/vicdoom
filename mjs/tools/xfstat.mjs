// xfstat.mjs <d64> <imgDir> [from=420] [to=780] -- per frame: sector pops (repeats), vertices transformed (global ids: shared ones transformed again), depth classes, divisions, off-screen results
import { readFileSync } from 'fs';
import { join } from 'path';
import { runScenarioFast } from './scenfast.mjs';
import { SCENARIOS } from '../tests/scenarios.mjs';
const [d64, img, from = '420', to = '780'] = process.argv.slice(2);
const F = +from, T = +to;
const syms = JSON.parse(readFileSync(join(img, 'syms.json'), 'utf8'));
const A = n => { if (syms[n] === undefined) throw new Error('no symbol ' + n); return syms[n]; };
let n = 0, frames = 0;
const tot = { pops: 0, distinctSecs: 0, verts: 0, distinctVerts: 0, cls0: 0, cls1: 0, cls2: 0, off: 0, offFar: 0, walkRead: 0, popsRepeat: 0, vertsRepeatSec: 0 };
let fr = null, cur = null, wait = false;
const newFrame = () => ({ secs: new Map(), gv: new Map() });
const flush = () => { if (!fr) return; tot.distinctSecs += fr.secs.size; tot.distinctVerts += fr.gv.size; fr = null; };
const setup = m => {
  const M = m.m0, live = () => n >= F && n < T;
  const grab = () => {
    if (!live() || !wait) return; wait = false;
    if (!fr) fr = newFrame();
    const s = M[A('hsSec')], nv = M[A('secNumVerts') + s], base = M[A('secBaseLo') + s] | (M[A('secBaseHi') + s] << 8);
    tot.pops++; if (fr.secs.has(s)) { tot.popsRepeat++; tot.vertsRepeatSec += nv; }
    fr.secs.set(s, (fr.secs.get(s) ?? 0) + 1);
    const side = i => { const c = M[A('xfvertCls') + i], x = M[A('xfvertScreenX') + i], sx = x > 127 ? x - 256 : x; if (c === 0) return 'B'; if (c === 2 && sx > 41) return 'R'; if (c === 2 && sx < -41) return 'L'; return '.'; };
    for (let i = 0; i < nv; i++) { const a = side((i + nv - 1) % nv), b = side(i), c = side((i + 1) % nv); const inv = (p, q) => p === q && p !== '.'; if (inv(a, b) && inv(b, c)) tot.skippable = (tot.skippable ?? 0) + 1; if (inv(b, c) || inv(a, b)) tot.edgeOut = (tot.edgeOut ?? 0) + 1; }
    for (let i = 0; i < nv; i++) {
      const g = M[A('slotVert') + base + i], cls = M[A('xfvertCls') + i], sx = M[A('xfvertScreenX') + i], ssx = sx > 127 ? sx - 256 : sx;
      tot.verts++; fr.gv.set(g, (fr.gv.get(g) ?? 0) + 1);
      tot['cls' + cls]++;
      if (cls === 2) { if (ssx > 41 || ssx < -41) tot.off++; if (ssx >= 63 || ssx <= -64) tot.offFar++; }
    }
  };
  m.hooks[A('hsGo')] = () => { if (live()) wait = true; };
  m.hooks[A('hsFfO')] = grab; m.hooks[A('hsFfP')] = grab;
  m.hooks[A('_displayRenderFrame')] = () => { if (live()) { flush(); frames++; } };
  const o = m.step.bind(m);
  m.step = () => { if (m.cpu.pc === A('_readInput')) n++; return o(); };
};
await runScenarioFast(d64, img, { ...SCENARIOS.level1, name: 'xfstat', hits: T + 1, checkpoints: [] }, { setup });
flush();
const f = frames;
console.log('skippable (both adjacent edges provably out)', (tot.skippable / frames).toFixed(2), 'touching an out edge', (tot.edgeOut / frames).toFixed(2));
console.log(`frames ${f}: per frame pops ${(tot.pops / f).toFixed(2)} (distinct sectors ${(tot.distinctSecs / f).toFixed(2)}, repeated pops ${(tot.popsRepeat / f).toFixed(2)} = ${(tot.vertsRepeatSec / f).toFixed(2)} verts), verts transformed ${(tot.verts / f).toFixed(2)} (distinct global ${(tot.distinctVerts / f).toFixed(2)}), cls 0/1/2 ${(tot.cls0 / f).toFixed(2)}/${(tot.cls1 / f).toFixed(2)}/${(tot.cls2 / f).toFixed(2)}, of cls2 offscreen(|sx|>41) ${(tot.off / f).toFixed(2)}, clamped(>=63) ${(tot.offFar / f).toFixed(2)}`);
