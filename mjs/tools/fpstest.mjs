// fpstest.mjs <d64> <imgDir> [seconds=30] -- game frames in <seconds> of emulated time (x128 in warp; the monitor's stopwatch counts the machine's cycles, so the wall clock does not matter)
//   PAL=1: -pal (985,248 cycles a second), else -ntsc (1,022,730). The game is level 1 with god mode, walking a loop (the holds of the level1 scenario, repeated), from frame 420, after the
//   start-up and the first steps; a frame is one call of _readInput. Prints frames, the average frames a second and the cycles per frame (the stopwatch's, first to last).
import { runScenario } from './scenario.mjs';
import { SCENARIOS } from '../tests/scenarios.mjs';
const [d64, img, secs = '30'] = process.argv.slice(2);
const T0 = 420, PERIOD = 340, HZ = process.env.PAL === '1' ? 985248 : 1022730, LIMIT = HZ * +secs;
const base = SCENARIOS.level1, holds = [];
for (let r = 0; r < 60; r++) for (const h of base.holds) if (h.from >= T0 && h.from < T0 + PERIOD) holds.push({ ...h, from: h.from + r * PERIOD, to: h.to + r * PERIOD });
const sc = { ...base, name: 'fps', hits: 60 * PERIOD, events: [...base.events, { at: 301, poke: { _godMode: 1 } }], holds, checkpoints: [] };
let t0 = 0, cyc0 = 0, done = null, first = true;
const stopwatch = async mon => {
  const o = await mon.cmd('stopwatch'), m = /(\d+)/.exec(o.replace(/\(C:\$[0-9a-f]+\)/gi, ''));
  if (first) { first = false; console.log('stopwatch reply:', JSON.stringify(o.trim())); }
  if (!m) throw new Error('no stopwatch value in: ' + o);
  return +m[1];
};
try {
  await runScenario(d64, img, sc, {
    onHit: async (h, mon) => {
      if (h === T0) { await mon.cmd('stopwatch reset'); t0 = h; cyc0 = await stopwatch(mon); return; }
      if (h > T0) {
        const c = await stopwatch(mon) - cyc0;
        if (c >= LIMIT) { done = { frames: h - t0, cycles: c }; try { await mon.cmd('quit', 20000); } catch {} throw new Error('quit'); }
      }
    },
  });
} catch (e) { if (e.message !== 'quit') throw e; }
if (!done) throw new Error('the scenario ended before the time was up');
const sec = done.cycles / HZ;
console.log(`${process.env.PAL === '1' ? 'PAL' : 'NTSC'}: ${done.frames} frames in ${sec.toFixed(2)} s = ${(done.frames / sec).toFixed(2)} frames/s, ${Math.round(done.cycles / done.frames)} cycles/frame`);
