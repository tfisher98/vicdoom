// test-pace.mjs <d64> <imgDir> [frames=40] -- the minimum display time of a picture (a PACE=1 build): level 1 is played on the headless machine (PAL: 63 cycles a line, 312 lines), and at every buffer swap (cqp_fl) the display frames counted
// by the IRQ 227 (cqFrames) and the cycles are noted. Every picture must have been shown for at least cqMinF = 4 display frames (12.5 pictures a second at most), and the drawing of the next one must start before the swap has waited:
// the time from a swap to the next _drawSpans is less than a display frame (the next picture is drawn into the other buffer while the last one is shown; only the swap waits). Prints the distribution of the display times.
import { runScenarioFast } from './tools/scenfast.mjs';
import { SCENARIOS } from './tests/scenarios.mjs';
const [d64, img, framesArg = '40'] = process.argv.slice(2), N = +framesArg;
const r = await runScenarioFast(d64, img, { ...SCENARIOS.level1, events: [...SCENARIOS.level1.events, { at: 301, poke: { _godMode: 1, _health: 100 } }], name: 'pace', hits: 440, checkpoints: [] });
const m = r.machine, A = n => m.addr(n), M = m.m0, FRAME = 63 * 312;
const minF = M[A('cqMinF')];
delete m.hooks[A('_readInput')]; M[A('_godMode')] = 1; M[A('_health')] = 100;
if (process.env.CHEAP) { M[A('_p_enemy_think')] = 0x60; for (let q = 0; q < 64; q++) M[A('sectorFirstObj') + q] = 0xff; M[A('_playera')] = +process.env.CHEAP; }      // CHEAP=<angle>: the enemies frozen, no objects, the player turned to that angle: a picture that costs less than 4 display frames
const swaps = [], starts = [];
m.hooks[A('cqp_fl')] = () => { swaps.push({ fr: M[A('cqFrames')], cy: m.cpu.cycles }); if (swaps.length > N) return 'stop'; };
m.hooks[A('_drawSpans')] = () => { starts.push(m.cpu.cycles); };
m.run(60e6);
let bad = 0, lastMsg = ''; const hist = {};
for (let i = 1; i < swaps.length; i++) {
  const df = (swaps[i].fr - swaps[i - 1].fr) & 255; hist[df] = (hist[df] ?? 0) + 1;
  if (df < minF) { bad++; lastMsg = `swap ${i}: shown ${df} display frames, the least is ${minF}`; }
  if (swaps[i].cy - swaps[i - 1].cy < minF * FRAME - 3000) { bad++; lastMsg = `swap ${i}: ${swaps[i].cy - swaps[i - 1].cy} cycles between swaps, ${minF * FRAME} expected at least`; }
}
let late = 0; for (let i = 1; i < swaps.length; i++) { const s = starts.find(c => c > swaps[i - 1].cy); if (s === undefined || s - swaps[i - 1].cy >= FRAME) late++; }
if (late > swaps.length / 4) { bad++; lastMsg = `the drawing of the next picture starts a display frame or more after the swap in ${late} of ${swaps.length - 1} pictures: the wait is not only at the swap`; }
console.log(`cqMinF ${minF}; display frames per picture: ${Object.entries(hist).map(([k, v]) => k + ' x' + v).join(', ')}`);
console.log(bad || swaps.length < N ? `FAIL: ${bad || 'too few swaps: ' + swaps.length}; ${lastMsg}` : `PASS: ${swaps.length - 1} pictures, each shown at least ${minF} display frames (PAL: ${(50 / minF).toFixed(1)} pictures a second at most), the next one drawn while the wait runs`);
process.exit(bad || swaps.length < N ? 1 : 0);
