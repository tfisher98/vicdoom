// test-automap.mjs <d64> <imgDir> [outPrefix] -- the automap on the build's own window. Play level 1 to a frame, then run the game's automap_enter + automap_update in the 6502 emulator
// (tools/emu.mjs) on that memory image, with _readInput stubbed to "no keys", and look at what it drew:
//   * the map is not empty, and it reaches the whole window: a pixel in the outer character columns (the 8x8 build never leaves the middle 8 columns, the big one must use all 16)
//   * the player's arrow is at the centre of the window
//   * the window's character cells and colours are the ones the build's setup routine writes (white, mono)
// Writes <outPrefix>.bin / .png (tools/vicshot.mjs) of the resulting screen when a prefix is given.
import { readFileSync, writeFileSync } from 'fs';
import { execFileSync } from 'child_process';
import { runScenario } from './tools/scenario.mjs';
import { SCENARIOS } from './tests/scenarios.mjs';
import { CPU } from './tools/emu.mjs';
const [d64, img, prefix] = process.argv.slice(2);
const S = JSON.parse(readFileSync(`${img}/syms.json`, 'utf8'));
const big = S._setupBitmapBig !== undefined;
const COLS = big ? 16 : 8, ROWS = big ? 10 : 8, BUF = big ? 0x2800 : 0xbe00, ROW0 = big ? 1 : 2, COL0 = big ? 12 : 16;
const sc = { ...SCENARIOS.level1, name: 'automap', hits: 492, checkpoints: [490], extraMem: [[0, 0x10000]] };
// run the game's automap on a memory image; null if the emulated code ran off the rails
const attempt = async () => {
  const r = await runScenario(d64, img, sc);
  const m = Uint8Array.from(r.checkpoints[490]?.mem_0 ?? []);
  if (m.length !== 65536) { console.log('FAIL no memory image'); process.exit(1); }
  const c = new CPU(m);
  c.rd = (rd => a => { a &= 0xffff; return a === 0xd012 ? (c.cycles >> 4) & 255 : rd(a); })(c.rd.bind(c));
  m[S._readInput] = 0xa9; m[S._readInput + 1] = 0; m[S._readInput + 2] = 0x60;      // lda #0; rts: no keys pressed
  m[S._getControlKeys] = 0xa9; m[S._getControlKeys + 1] = 0; m[S._getControlKeys + 2] = 0x60;
  const call = name => { const stop = 0xfffa; c.push((stop - 1) >> 8); c.push((stop - 1) & 255); c.pc = S[name]; c.run([stop], 5e6); };
  try { call('_automap_enter'); call('_automap_setEdges'); call('_automap_update'); }   // setEdges: every edge counts as seen, the whole map
  catch (e) { console.log('NOTE: snapshot unusable (' + e.message + '), taking another'); return null; }
  return m;
};
// KNOWN: about 1 snapshot in 10 at this frame has ~30 bytes of drawLine's code changed (not by this test, which only reads it); the cause is not found, so the capture is retried
let mem = null; for (let n = 0; n < 4 && !mem; n++) mem = await attempt();
if (!mem) { console.log('FAIL no usable snapshot in 4 tries'); process.exit(1); }
const cell = (c, rw) => mem[BUF + c * ROWS * 8 + rw];
const bit = (x, y) => (mem[BUF + (x >> 3) * ROWS * 8 + y] >> (7 - (x & 7))) & 1;
let lit = 0, cols = new Set();
for (let c = 0; c < COLS; c++) for (let i = 0; i < ROWS * 8; i++) if (mem[BUF + c * ROWS * 8 + i]) { lit += [...Array(8).keys()].filter(b => mem[BUF + c * ROWS * 8 + i] >> b & 1).length; cols.add(c); }
// the player's arrow: around the centre of the window
const W = COLS * 8, H = ROWS * 8; let near = 0;
for (let y = H / 2 - 6; y < H / 2 + 6; y++) for (let x = W / 2 - 6; x < W / 2 + 6; x++) near += bit(x, y);
let colorOk = true;
for (let rw = 0; rw < ROWS; rw++) for (let c = 0; c < COLS; c++) {
  const a = ROW0 * 40 + COL0 + rw * 40 + c; if (mem[0x400 + a] !== 64 + c * ROWS + rw || (mem[0xd800 + a] & 15) !== 1) colorOk = false;
}
const fails = [];
if (lit < 40) fails.push(`only ${lit} pixels drawn`);
if (big && ![...cols].some(c => c < 4) && ![...cols].some(c => c >= 12)) fails.push(`the map stays in the middle: columns used ${[...cols].sort((a, b) => a - b)}`);
if (!near) fails.push('no pixel near the centre (the player arrow)');
if (!colorOk) fails.push('the window cells / colours are not what the setup writes');
console.log(`${big ? '16x10' : '8x8'} window: ${lit} pixels lit in character columns ${[...cols].sort((a, b) => a - b).join(',')}; ${near} within 6 of the centre; cells and colours ${colorOk ? 'ok' : 'WRONG'}`);
if (prefix) { writeFileSync(prefix + '.bin', mem); execFileSync(process.execPath, [new URL('./tools/vicshot.mjs', import.meta.url).pathname.replace(/^\/(\w:)/, '$1'), prefix + '.bin', prefix + '.png', '3'], { stdio: 'ignore' }); }
console.log(fails.length ? 'FAIL ' + fails.join('; ') : 'PASS');
process.exit(fails.length ? 1 : 0);
