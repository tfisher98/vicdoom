// test-all.mjs -- build the port and test it.
//   1. build.mjs: asm -> images -> d64 (no cc65). Without a reference build it stops there for step 1; with one (ref-build.bat output in the repo root) link.mjs also
//      requires every chunk, exported label and output file to equal the cc65 build -- the BYTE check, which a layout-changing build will no longer pass
//   2. [reference present] every file on the disk equals the original disk
//   3. x128 boots the disk and takes the title screen; [reference present] it must equal the original's, PNG byte for byte
//   4. GAME STATE: the scripted scenarios (mjs/tests/scenarios.mjs) run on the new disk and every non-volatile variable, by name, at every checkpoint equals the
//      baseline recorded from the original build (mjs/tests/baseline/*.json). This is the check that survives re-layout.
// One VICE at a time (tools/vice.mjs enforces the 3-instance limit).
//   node mjs/test-all.mjs [ref.d64]
import { execFileSync } from 'child_process';
import { existsSync, readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
const HERE = dirname(fileURLToPath(import.meta.url)), ROOT = join(HERE, '..');
const REF = process.argv[2] || join(ROOT, 'doom128.d64'), NEW = join(HERE, 'build/doom128.d64'), IMG = join(HERE, 'build/img');
const haveRef = existsSync(REF) && existsSync(join(ROOT, 'map.txt'));
const node = (script, args, env = {}) => execFileSync(process.execPath, [join(HERE, script), ...args], { encoding: 'utf8', env: { ...process.env, ...env }, cwd: ROOT, maxBuffer: 1 << 26 });
let fail = 0;
const step = (name, fn) => { try { const r = fn(); console.log(`PASS  ${name}${r ? '  ' + r : ''}`); } catch (e) { fail++; console.log(`FAIL  ${name}\n      ${String(e.stdout ?? e.message).trim().split('\n').slice(-8).join('\n      ')}`); } };
const png = join(HERE, 'build');

step('build (asm -> images -> d64)', () => node('build.mjs', []).trim().split('\n').slice(-2).join(' | '));
step('levels and music assembled from source equal the original files', () => node('blobs.mjs', []).trim().split('\n').at(-1));
if (haveRef) step('every file on the disk == the original disk', () => node('tools/d64cmp.mjs', [REF, NEW]).trim().split('\n').at(-1));
else console.log('SKIP  byte comparison with the original (no reference build in the repo root)');
step('title screen after 30M cycles', () => {
  node('shot.mjs', [NEW, join(png, 'port-title.png')]);
  if (haveRef) { node('shot.mjs', [REF, join(png, 'ref-title.png')]); if (!readFileSync(join(png, 'ref-title.png')).equals(readFileSync(join(png, 'port-title.png')))) throw new Error('screenshots differ'); }
  return `${readFileSync(join(png, 'port-title.png')).length} bytes${haveRef ? ', identical to the original' : ''}`;
});
for (const s of ['level1', 'levels']) step(`game state, scenario ${s}`, () => node('test-state.mjs', ['check', NEW, IMG, s]).trim().split('\n').at(-1));
console.log(fail ? `\n${fail} step(s) FAILED` : '\nALL PASS');
process.exit(fail ? 1 : 0);
