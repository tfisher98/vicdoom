// pairrows.mjs <d64> <imgDir> [from=420] [to=780] -- per pair drawn by cqDrawPair: the rows that are not blank (stride != 0: 2k < max(h1, h2)), and what a "dirty extent" would need: max(rows now, the rows this buffer's column held when it was last drawn)
import { readFileSync } from 'fs';
import { join } from 'path';
import { runScenarioFast } from './scenfast.mjs';
import { SCENARIOS } from '../tests/scenarios.mjs';
const [d64, img, from = '420', to = '780'] = process.argv.slice(2);
const F = +from, T = +to;
const syms = JSON.parse(readFileSync(join(img, 'syms.json'), 'utf8'));
const A = n => { if (syms[n] === undefined) throw new Error('no symbol ' + n); return syms[n]; };
let n = 0, pairs = 0, rowsNow = 0, rowsDirty = 0, frames = 0, blankPairs = 0, rowsHist = new Array(21).fill(0);
const prev = new Array(80).fill(20);
const setup = m => {
  const M = m.m0, live = () => n >= F && n < T;
  m.hooks[A('cqDrawPair')] = () => {
    const h1 = M[0xf9], h2 = M[0xfa], col = M[0xfb];
    const h = Math.max(h1, h2), now = h === 0 ? 0 : Math.min(20, Math.ceil(h / 2));
    const dirty = Math.max(now, prev[col]);
    if (live()) { pairs++; rowsNow += now; rowsDirty += dirty; rowsHist[now]++; if (now === 0) blankPairs++; }
    prev[col] = now;
  };
  m.hooks[A('_displayRenderFrame')] = () => { if (live()) frames++; };
  const o = m.step.bind(m);
  m.step = () => { if (m.cpu.pc === A('_readInput')) n++; return o(); };
};
await runScenarioFast(d64, img, { ...SCENARIOS.level1, name: 'pairrows', hits: T + 1, checkpoints: [] }, { setup });
console.log(`frames ${frames}: ${(pairs / frames).toFixed(1)} pairs a frame; rows drawn today 20 a pair; rows not blank ${(rowsNow / pairs).toFixed(2)} a pair; with a dirty extent (this buffer's last frame too) ${(rowsDirty / pairs).toFixed(2)}; fully blank pairs ${(100 * blankPairs / pairs).toFixed(1)}%`);
console.log('histogram of rows not blank (0..20):', rowsHist.join(' '));
const saved = (20 - rowsDirty / pairs) * 66 * pairs / frames;
console.log(`rows skipped by the dirty extent: ${(20 - rowsDirty / pairs).toFixed(2)} a pair = ${saved.toFixed(0)} cycles a frame at 66 a row`);
