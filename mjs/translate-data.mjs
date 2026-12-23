// translate-data.mjs: the separately loaded data files -- levels 2-9 (map data at $ae00), the music (at $b750) -- as asm modules under mjs/asm/levels and
// mjs/asm/music, so they are built like everything else and not copied as binaries. Level 1 and its music stay in the main image (mapAsm.s includes them; its labels
// are what the engine's code addresses). Every level's data has the same layout, so the engine finds level N's tables at the same offsets.
import './tools/porting-guard.mjs';
import { translate } from './tools/ca65tr.mjs';
import { writeFileSync, mkdirSync } from 'fs';
const mods = [];
for (let n = 2; n <= 9; n++) mods.push({ name: `e1m${n}`, file: `src/levels/e1m${n}.s`, desc: `level ${n}: sector, vertex, edge and object tables (src/levels/e1m${n}.s)` });
for (let n = 1; n <= 9; n++) { const f = n === 1 ? 'src/levels/e1m1mus.s' : `mid2vic/e1m${n}mus.s`; mods.push({ name: `e1m${n}mus`, file: f, desc: `music of level ${n}, three voices (${f})` }); }
mods.push({ name: 'intermus', file: 'mid2vic/intermus.s', desc: 'intermission music (mid2vic/intermus.s)' });
mods.push({ name: 'victormus', file: 'mid2vic/victormus.s', desc: 'victory music (mid2vic/victormus.s)' });
const outs = translate(mods, { inc: ['src', 'src/levels', '.'] });
mkdirSync('mjs/asm/levels', { recursive: true }); mkdirSync('mjs/asm/music', { recursive: true });
for (const o of outs) {
  const dir = /mus$/.test(o.name) ? 'music' : 'levels';
  // mid2vic's music files have no .segment: they are the whole file
  const text = /^!segment /m.test(o.text) ? o.text : o.text.replace(/\n\n/, '\n\n!segment DATA\n');
  writeFileSync(`mjs/asm/${dir}/${o.name}.asm`, text);
  console.log(`${dir}/${o.name}`.padEnd(24), String(text.split('\n').length).padStart(5), 'lines');
}
