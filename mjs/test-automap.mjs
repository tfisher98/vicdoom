// test-automap.mjs <d64> <imgDir> [outPrefix] -- the automap.
// HALFRES: the automap is drawn in the bitmap of the 3D view (4x2 single-colour pixels in the 8 bits of a char code, 160x80 pixels: cqAmPlot, cqAmClear), on the headless machine (tools/machine.mjs: bank 1 is
// modelled). Level 1 to frame 400, the automap key, every edge marked seen, a few frames of the automap, then the key again: what the test reads is bank 1's pages and character sets:
//   * the map is not empty, it is more than a few pixels and wider than the arrow, and the player's arrow is at the centre of the window (80, 40)
//   * while the automap is on, the character sets of the three blocks are the automap's glyphs (the code's bits 7-4 / 3-0 are the pixels of the upper / lower pixel row, 2 dots wide), the view's colour is white
//   * after it, the 3D view's glyphs and colours are back, and a frame of the 3D view runs
// The other builds (the 8x8 window of the original and BIGVIEW, in the character cells at $BE00 / the big window): the older test, below.
import { readFileSync, writeFileSync } from 'fs';
import { execFileSync } from 'child_process';
import { SCENARIOS } from './tests/scenarios.mjs';
const [d64, img, prefix] = process.argv.slice(2);
const S = JSON.parse(readFileSync(`${img}/syms.json`, 'utf8'));
if (process.env.HALFRES === '1') {
  const { Machine } = await import('./tools/machine.mjs');
  const { hrnib, hrcharset, BAND_PAGE, CHARSETS } = await import('./generators/charhalf.mjs');
  const m = new Machine(d64, img, {});
  m.boot();
  const RI = m.addr('_readInput'), A = n => m.addr(n), rd = n => m.m0[A(n)];
  const CTRL = 0x40, ev = [...SCENARIOS.level1.events, { at: 400, poke: { ctrlKeys: CTRL } }, { at: 403, poke: { ctrlKeys: 0 } }, { at: 430, poke: { ctrlKeys: CTRL } }, { at: 433, poke: { ctrlKeys: 0 } }];
  const snap = {}; let h = 0;
  const grab = tag => {
    const pages = BAND_PAGE.map(a => Array.from(m.m1.subarray(a, a + 80)));
    snap[tag] = { pages, show: rd('cqShow'), col: rd('cqCol'), no: rd('cqNO'), now: rd('cqNow'), active: rd('cqActive'), cs: CHARSETS.map(a => Array.from(m.m1.subarray(a, a + 2048))) };
  };
  let clears = 0; m.hooks[m.addr('cqAmClear')] = () => { clears++; };      // the map is drawn again only when moved or zoomed: once for the first frame, not on every one
  m.hooks[m.addr('cqamp_w')] = () => { m.m0[A('cqD52')] = rd('cqShow') ? 0x78 : 0x7c; };      // the frame IRQ is not run here: it latches the shown buffer in cqD52 (cqFrame)
  m.hooks[RI] = () => {
    h++;
    for (const e of ev) if (e.at === h) { for (const [n, v] of Object.entries(e.poke)) { m.poke(n, v); m.poke('somethingToRead', 1); } }
    if (h === 399) for (let i = 0; i < 32; i++) m.m0[A('edgesSeen') + i] = 0xff;      // every edge seen: the whole map
    if (h === 425) grab('on');
    if (h === 470) { grab('off'); return 'stop'; }
  };
  const budget = 9e9; while (m.cpu.cycles < budget) if (m.step() === 'stop') break;
  const fails = [];
  const on = snap.on, off = snap.off;
  if (clears !== 1) fails.push(`the map was cleared and drawn ${clears} times in a still automap (once expected)`);
  if (!on || !off) { console.log('FAIL the run did not reach the frames asked for (hit ' + h + ')'); process.exit(1); }
  // the pixels of the buffer that is shown
  const px = (s, x, y) => (s.pages[y >> 1][s.show + (x >> 2)] >> (7 - (y & 1) * 4 - (x & 3)) & 1) & 1;
  let lit = 0, minx = 999, maxx = -1, miny = 999, maxy = -1, near = 0;
  for (let y = 0; y < 80; y++) for (let x = 0; x < 160; x++) if (px(on, x, y)) { lit++; minx = Math.min(minx, x); maxx = Math.max(maxx, x); miny = Math.min(miny, y); maxy = Math.max(maxy, y); if (Math.abs(x - 80) <= 6 && Math.abs(y - 40) <= 6) near++; }
  if (lit < 150) fails.push(`only ${lit} pixels lit`);
  if (!near) fails.push('no pixel near the centre (the player arrow)');
  if (maxx - minx < 40) fails.push(`the map is ${maxx - minx + 1} pixels wide`);
  // the glyphs: nibble n = four pixels of 2 dots, left to right = bits 3..0; glyph lines 0,1,4,5 = the upper pixel row (c >> 4), 2,3,6,7 = the lower (c & 15)
  const nib = hrnib();
  let badMono = 0, bad3d = 0; const cs3d = hrcharset();
  for (const a of [0, 1, 2]) for (let c = 0; c < 256; c++) for (let r = 0; r < 8; r++) {
    const want = (r & 2) ? nib[16 + (c & 15)] : nib[16 + (c >> 4)];
    if (on.cs[a][c * 8 + r] !== want) badMono++;
    if (off.cs[a][c * 8 + r] !== cs3d[c * 8 + r]) bad3d++;
  }
  if (badMono) fails.push(`${badMono} glyph bytes are not the automap's while it is on`);
  if (bad3d) fails.push(`${bad3d} glyph bytes are not the 3D view's after it`);
  if (on.col !== 1 || on.no !== 16 || on.now !== 16) fails.push(`while on: cqCol ${on.col} cqNO ${on.no} cqNow ${on.now}`);
  if (off.col !== 0x0e || off.no !== 0 || off.now !== 0 || off.active !== 128) fails.push(`after: cqCol ${off.col} cqNO ${off.no} cqNow ${off.now} cqActive ${off.active}`);
  console.log(`HALFRES automap: ${lit} pixels lit (x ${minx}..${maxx}, y ${miny}..${maxy}); ${near} within 6 of the centre; glyphs ${badMono ? 'WRONG' : 'ok'} while on, ${bad3d ? 'WRONG' : 'ok'} after`);
  if (prefix) { let t = ''; for (let y = 0; y < 80; y += 2) { let l = ''; for (let x = 0; x < 160; x++) l += px(on, x, y) || px(on, x, y + 1) ? '#' : '.'; t += l + '\n'; } writeFileSync(prefix + '.txt', t); }
  console.log(fails.length ? 'FAIL ' + fails.join('; ') : 'PASS');
  process.exit(fails.length ? 1 : 0);
}
// ---- the other builds: the window of the build's own setup, in the 6502 emulator on a VICE snapshot of level 1
const { runScenario } = await import('./tools/scenario.mjs');
const { CPU } = await import('./tools/emu.mjs');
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
