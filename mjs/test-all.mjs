// test-all.mjs -- build the game and test it.   node mjs/test-all.mjs
//   1. build.mjs: asm -> images -> d64 (no cc65)
//   2. the math table generators equal the original's tables; the level and music files assembled from source equal the original's
//   3. x128 boots the disk to the title screen
//   4. GAME STATE: the scripted scenarios (mjs/tests/scenarios.mjs) run on the disk and every variable, by name, at every checkpoint equals the baseline recorded from the
//      ORIGINAL game (mjs/tests/baseline/*.json), except the timing-dependent and layout-dependent ones and the ones changed on purpose (tests/*.json). The layout is
//      free to change; the behaviour is not -- unless a change says so and the baseline is re-recorded.
//   5. RENDER: every drawColumn call draws the rows its height asks for (the original draws a whole frame wrong in about 1 of 37 frames of the level 1 walk)
// One VICE at a time (tools/vice.mjs enforces the 3-instance limit).
import { execFileSync } from 'child_process';
import { readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
const HERE = dirname(fileURLToPath(import.meta.url)), ROOT = join(HERE, '..');
process.env.PACE ??= '0';      // the tests measure what the game does, not how long it takes: no minimum display time (the step 'minimum display time' builds a PACE=1 variant)
const BD = process.env.BUILD_VARIANT ? `build/${process.env.BUILD_VARIANT}` : 'build';
const NEW = join(HERE, BD, 'doom128.d64'), IMG = join(HERE, BD, 'img');
const node = (script, args, env = {}) => execFileSync(process.execPath, [join(HERE, script), ...args], { encoding: 'utf8', env: { ...process.env, ...env }, cwd: ROOT, maxBuffer: 1 << 26 });
let fail = 0;
// A VICE that does not answer its monitor within the time limit (the machine was busy: the step passes alone) is not a test result: the step is run again, twice at most.
const hung = e => /monitor reply timeout|no text monitor/.test(String(e.stderr) + String(e.stdout));
const step = (name, fn) => {
  for (let k = 0; ; k++) {
    try { const r = fn(); console.log(`PASS  ${name}${r ? '  ' + r : ''}${k ? `  (VICE hung ${k}x, rerun)` : ''}`); return; }
    catch (e) {
      if (hung(e) && k < 2) continue;
      const tail = (s, n) => String(s).trim().split('\n').slice(-n).join('\n      ');
      fail++; console.log(`FAIL  ${name}\n      ${tail(e.stdout ?? e.message, 8)}${e.stderr ? '\n      ' + tail(e.stderr, 3) : ''}`); return;
    }
  }
};
const png = join(HERE, 'build');
// The scenarios run on the headless machine (tools/machine.mjs: the 6502 emulator with the C128's memory, interrupts and KERNAL loads) unless HEADLESS=0 asks for x128: seconds instead of minutes, and the same answer every time.
if (process.env.HEADLESS !== '0') process.env.HEADLESS = '1';

step('build (asm -> images -> d64)', () => node('build.mjs', []).trim().split('\n').slice(-2).join(' | '));
if (process.env.HEADLESS === '1' && process.env.HALFRES === '1') step('the minimum display time of a picture (a PACE=1 build): 4 display frames on PAL, the next picture drawn while the swap waits', () => { node('build.mjs', [], { PACE: '1', BUILD_VARIANT: 'pace' }); return node('test-pace.mjs', [join(HERE, 'build/pace/doom128.d64'), join(HERE, 'build/pace/img'), '30']).trim().split('\n').slice(-1)[0]; });
step('the level editor (tools/leveled.html): the levels read and written back as the same text with no finding, every check fires, split edge on every edge of every level, the page itself in a headless browser', () => node('tools/test-leveled.mjs', []).trim().split('\n').slice(-3).join(' | '));
step('math table generators equal the original tables', () => node('generators/check.mjs', []).trim().split('\n').at(-1));
step('levels and music assembled from source equal the original files', () => node('blobs.mjs', []).trim().split('\n').at(-1));
if (process.env.HEADLESS === '1') step('the program starts and reaches the title menu', () => node('test-boot.mjs', [NEW, IMG]).trim().split('\n').at(-1));
else step('title screen after 30M cycles', () => { node('shot.mjs', [NEW, join(png, 'title.png')]); return `${readFileSync(join(png, 'title.png')).length} bytes`; });
const CQ = process.env.CHARQUAD === '1';
for (const s of CQ ? ['level1'] : ['level1', 'levels']) step(`game state, scenario ${s}`, () => node('test-state.mjs', ['check', NEW, IMG, s]).trim().split('\n').at(-1));
if (CQ) {
  // CHARQUAD=1: objects are not drawn, so the baselines only hold for level 1 (tests/changed-charquad.json). The screen against the model, and the level change path:
  step('CHARQUAD: the screen equals the model at 4 frames of level 1', () => node('test-charquad.mjs', ['frames', NEW, IMG]).trim().split('\n').slice(-2).join(' | '));
  step('CHARQUAD: a pose that made the projection wrap (vertex at y=2, x=-2738) shows its walls', () => node('test-charquad.mjs', ['pose', NEW, IMG]).trim().split('\n').slice(-2).join(' | '));
  step('CHARQUAD: the level change path (summary screens, loads of levels 2-9) runs through', () => node('test-charquad.mjs', ['levels', NEW, IMG]).trim().split('\n').at(-1));
} else step('render check: every drawColumn draws the rows its h asks for', () => node('test-colcheck.mjs', [NEW, IMG]).trim().split('\n').at(-1));
if (process.env.HEADLESS === '1') step('pickups: every type, near and far, armor, ammunition, health, weapons, keys, the object, the message (4000 cases against the C rules)', () => node('test-pickups.mjs', [NEW, IMG]).trim().split('\n').at(-1));
if (process.env.HEADLESS === '1' && process.env.HALFRES === '1') step('the rows of a pair (a pair of a window, a range by cqoGo, the rows of the walls and of the buffer: cqFnb): the rows drawn are the same pixels as the whole pair, the others untouched', () => node('test-pairrange.mjs', [NEW, IMG]).trim().split('\n').at(-1));
if (process.env.HEADLESS === '1') step('the sector lists of the objects: moves and removals against a model', () => node('test-objlists.mjs', [NEW, IMG]).trim().split('\n').at(-1));
if (process.env.HEADLESS === '1') step('a door that shuts on a monster kills it (and only it)', () => node('test-doors.mjs', [NEW, IMG]).trim().split('\n').at(-1));
if (process.env.HEADLESS === '1') step('the end of a level: the melt and the summary screen run in the KERNAL mode, nothing under the ROM is run or read there', () => node('test-summary.mjs', [NEW, IMG]).trim().split('\n').at(-1));
if (process.env.HEADLESS === '1') step('P_CheckSight: close enemies see the player only in its sector or next to it, not through a closed door', () => node('test-sight.mjs', [NEW, IMG]).trim().split('\n').at(-1));
if (process.env.HEADLESS === '1') step('the colour clash: chip B (the flush with the clash list), the split line and vector, the VIC chip bit', () => node('test-clash.mjs', [NEW, IMG]).trim().split('\n').at(-1));
if (process.env.HEADLESS === '1') step('the appearance of an edge (edgeTex type * 16 + appearance): a pressed switch is lit (5 -> 7, the texture 5 with white cells), its door shutting darkens it, a new level darkens all', () => node('test-switch.mjs', [NEW, IMG]).trim().split('\n').at(-1));
if (process.env.HEADLESS === '1') step('the colour schemes of the sectors (secColor): the global colours follow the sector the player is in; the tables are 160 vertices, 240 edges', () => node('test-scheme.mjs', [NEW, IMG]).trim().split('\n').at(-1));
if (process.env.HEADLESS === '1') step('the skybox (the colour scheme 3): every pixel above a wall is the sky of the mountain profile at the view angle, the scheme 0 has none, a turn moves it the way the walls move', () => node('test-sky.mjs', [NEW, IMG]).trim().split('\n').at(-1));
if (process.env.HEADLESS === '1') step('portal fans (three or more portal edges at a vertex): a level with them builds and every frame from the poses round them returns (the sector walk no longer goes round a vertex for ever)', () => node('test-portalfan.mjs', []).trim().split('\n').at(-1));
if (process.env.HEADLESS === '1') step('the skybox and a window: the room beyond shows its sky through the opening, the near room its sky above the face, whatever the other has', () => node('test-skywindow.mjs', [], { SKYWINDOW_REUSE: '1' }).trim().split('\n').at(-1));
if (process.env.HEADLESS === '1') step('the player sector after a move near a fan vertex: the sector his point is in (a crossing past the end of a portal, round a vertex, is seen)', () => node('test-pushfan.mjs', []).trim().split('\n').at(-1));
if (process.env.HEADLESS === '1') step('the queue of transparent objects and windows: a level with windows queues more than 12 (the armor behind a window was drawn up close): every entry of an object has its position', () => node('test-objqueue.mjs', []).trim().split('\n').at(-1));
if (process.env.HEADLESS === '1') step('an object far away is drawn (the width round(h * k / 4), at least a column, odd or even)', () => node('test-objfar.mjs', [NEW, IMG]).trim().split('\n').at(-1));
if (process.env.HEADLESS === '1') step('an object is drawn over the columns beside its sector\'s span where the walls are farther (not where nearer or nothing has taken them), and a close one is drawn', () => node('test-objclip.mjs', [NEW, IMG]).trim().split('\n').at(-1));
if (process.env.HEADLESS === '1' && process.env.HALFRES === '1') step('the melt of the HALFRES view (a win and a death)', () => node('test-melt.mjs', [NEW, IMG]).trim().split('\n').at(-1));
step('automap draws on the window of the build (map, player arrow, cells)', () => node('test-automap.mjs', [NEW, IMG]).trim().split('\n').slice(-2).join(' | '));
console.log(fail ? `\n${fail} step(s) FAILED` : '\nALL PASS');
process.exit(fail ? 1 : 0);
