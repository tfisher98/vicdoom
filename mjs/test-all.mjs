// test-all.mjs -- build the port and prove it is the original:
//   1. build.mjs: asm -> images -> disk (no cc65); link.mjs has already checked every chunk, exported label and output file against the cc65 build
//   2. every file on the new disk equals the same file on the original's disk (d64cmp)
//   3. x128 boots both disks for the same number of cycles: the two title screens are the same PNG, byte for byte
//   4. both are played through the game's own input path (menu -> new game -> walk, turn, walk): the camera position and angle at every checkpoint match
// One VICE at a time (the 3-instance limit is enforced by tools/vice.mjs). Needs the reference build in the repo root (ref-build.bat) and exomizer.
//   node mjs/test-all.mjs [ref.d64]
import { execFileSync } from 'child_process';
import { existsSync, readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
const HERE = dirname(fileURLToPath(import.meta.url)), ROOT = join(HERE, '..');
const REF = process.argv[2] || join(ROOT, 'doom128.d64'), NEW = join(HERE, 'build/doom128.d64');
const node = (script, args, env = {}) => execFileSync(process.execPath, [join(HERE, script), ...args], { encoding: 'utf8', env: { ...process.env, ...env }, cwd: ROOT, maxBuffer: 1 << 26 });
let fail = 0;
const step = (name, fn) => { try { const r = fn(); console.log(`PASS  ${name}${r ? '  ' + r : ''}`); } catch (e) { fail++; console.log(`FAIL  ${name}\n      ${String(e.stdout ?? e.message).trim().split('\n').slice(-6).join('\n      ')}`); } };
if (!existsSync(REF)) { console.error(`no reference disk at ${REF}: run ref-build.bat first`); process.exit(2); }

step('build (asm -> images -> d64), chunks/labels/files == cc65 build', () => node('build.mjs', []).trim().split('\n').slice(-2).join(' | '));
step('every file on the disk == the original disk', () => node('tools/d64cmp.mjs', [REF, NEW]).trim().split('\n').at(-1));
const png = join(HERE, 'build');
step('title screen after 30M cycles: identical PNG', () => {
  node('shot.mjs', [REF, join(png, 'ref-title.png')]); node('shot.mjs', [NEW, join(png, 'port-title.png')]);
  if (!readFileSync(join(png, 'ref-title.png')).equals(readFileSync(join(png, 'port-title.png')))) throw new Error('screenshots differ');
  return `${readFileSync(join(png, 'port-title.png')).length} bytes`;
});
let tr = {};
for (const [k, d] of [['ref', REF], ['port', NEW]]) tr[k] = node('test-play.mjs', [d, join(png, `play-${k}.bin`), '900'], { SYMS: join(HERE, 'build/img/syms.json') }).split('\n').filter(l => /^hit /.test(l)).map(l => l.replace(/ clk=\d+/, ''));
step('play-through: camera position/angle at 9 checkpoints equal', () => {
  if (tr.ref.length !== 9 || tr.port.length !== 9) throw new Error(`expected 9 checkpoints, got ${tr.ref.length} / ${tr.port.length}`);
  tr.ref.forEach((l, i) => { if (l !== tr.port[i]) throw new Error(`checkpoint ${i + 1}: ref "${l}" vs port "${tr.port[i]}"`); });
  return tr.port.at(-1);
});
console.log(fail ? `\n${fail} step(s) FAILED` : '\nALL PASS: the mjs build is the original');
process.exit(fail ? 1 : 0);
