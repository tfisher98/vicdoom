// test-all.mjs -- build the port and test it.
//   1. build.mjs: asm -> images -> d64 (no cc65). Without a reference build it stops there for step 1; with one (ref-build.bat output in the repo root) link.mjs also
//      requires every chunk, exported label and output file to equal the cc65 build -- the BYTE check, which a layout-changing build will no longer pass
//   2. [reference present] every file on the disk equals the original disk
//   3. x128 boots the disk and takes the title screen; [reference present] it must equal the original's, PNG byte for byte
//   4. GAME STATE: the scripted scenarios (mjs/tests/scenarios.mjs) run on the new disk and every non-volatile variable, by name, at every checkpoint equals the
//      baseline recorded from the original build (mjs/tests/baseline/*.json). This is the check that survives re-layout.
// One VICE at a time (tools/vice.mjs enforces the 3-instance limit).
//   node mjs/test-all.mjs [--layout] [ref.d64]      --layout: the layout engine on (build/doom128-layout.d64): no byte comparisons, game state only (relaxed for
//                                                   layout-dependent values: see test-state.mjs)
import { execFileSync } from 'child_process';
import { existsSync, readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
const HERE = dirname(fileURLToPath(import.meta.url)), ROOT = join(HERE, '..');
const LAYOUT = process.argv.includes('--layout'), VARIANT = LAYOUT || process.env.MERGE === '1' || process.env.FIXDRAW === '1' || process.argv.includes('--variant') || (process.env.MULTAB ?? 'runtime') !== 'runtime';
const REF = process.argv.slice(2).find(a => !a.startsWith('--')) || join(ROOT, 'doom128.d64');
const NEW = join(HERE, VARIANT ? 'build/doom128-layout.d64' : 'build/doom128.d64'), IMG = join(HERE, VARIANT ? 'build/img-layout' : 'build/img');
const haveRef = !VARIANT && existsSync(REF) && existsSync(join(ROOT, 'map.txt'));
const node = (script, args, env = {}) => execFileSync(process.execPath, [join(HERE, script), ...args], { encoding: 'utf8', env: { ...process.env, ...env }, cwd: ROOT, maxBuffer: 1 << 26 });
let fail = 0;
const step = (name, fn) => { try { const r = fn(); console.log(`PASS  ${name}${r ? '  ' + r : ''}`); } catch (e) { fail++; console.log(`FAIL  ${name}\n      ${String(e.stdout ?? e.message).trim().split('\n').slice(-8).join('\n      ')}`); } };
const png = join(HERE, 'build');

step(`build (asm -> images -> d64${LAYOUT ? ', layout engine on' : VARIANT ? ', variant' : ''})`, () => node('build.mjs', LAYOUT ? ['--layout'] : VARIANT ? ['--variant'] : []).trim().split('\n').slice(-2).join(' | '));
step('math table generators equal the original tables', () => node('generators/check.mjs', []).trim().split('\n').at(-1));
step('levels and music assembled from source equal the original files', () => node('blobs.mjs', []).trim().split('\n').at(-1));
if (haveRef) step('every file on the disk == the original disk', () => node('tools/d64cmp.mjs', [REF, NEW]).trim().split('\n').at(-1));
else console.log(`SKIP  byte comparison with the original (${VARIANT ? 'variant build' : 'no reference build in the repo root'})`);
step('title screen after 30M cycles', () => {
  node('shot.mjs', [NEW, join(png, 'port-title.png')]);
  if (haveRef) { node('shot.mjs', [REF, join(png, 'ref-title.png')]); if (!readFileSync(join(png, 'ref-title.png')).equals(readFileSync(join(png, 'port-title.png')))) throw new Error('screenshots differ'); }
  return `${readFileSync(join(png, 'port-title.png')).length} bytes${haveRef ? ', identical to the original' : ''}`;
});
for (const s of ['level1', 'levels']) step(`game state, scenario ${s}`, () => node('test-state.mjs', ['check', NEW, IMG, s]).trim().split('\n').at(-1));
// the same-height cache bug of the original (default build: fails by design, about 1 frame in 37 of the level 1 walk); the FIXDRAW=1 variant must pass
if (process.env.FIXDRAW === '1') step('render check: every drawColumn draws the rows its h asks for', () => node('test-colcheck.mjs', [NEW, IMG]).trim().split('\n').at(-1));
console.log(fail ? `\n${fail} step(s) FAILED` : '\nALL PASS');
process.exit(fail ? 1 : 0);
