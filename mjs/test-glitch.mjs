// test-glitch.mjs <d64> <imgDir> -- stand at the pose of the glitched frame and report, per screen column, the rows that carry ink in the VIEW buffer ($2200).
// The glitch: after a frame that ended in transparent objects, the first wall columns with the same height as the last one of the previous frame were drawn with
// the OBJECT's height. In the glitched pose columns 4-6 have h = 10 (rows 22..41) and were drawn at rows 14..49.
import { runScenario } from './tools/scenario.mjs';
import { SCENARIOS } from './tests/scenarios.mjs';
const [d64, img] = process.argv.slice(2);
const r = await runScenario(d64, img, SCENARIOS.glitch);
for (const hit of Object.keys(r.checkpoints)) {
  const m = r.checkpoints[hit].mem_2200;
  const ext = x => { const rows = []; for (let y = 0; y < 64; y++) if ((m[64 * (x >> 2) + y] >> (6 - 2 * (x & 3))) & 3) rows.push(y); return rows.length ? `${rows[0]}..${rows.at(-1)}` : '-'; };
  console.log(`hit ${hit}: columns 2..7 rows with ink: ${[2, 3, 4, 5, 6, 7].map(x => `x${x}=${ext(x)}`).join('  ')}`);
}
if (process.env.POSE) for (const hit of Object.keys(r.checkpoints)) { const c = r.checkpoints[hit], g = n => (c[n] ?? []).map(x => x.toString(16).padStart(2, '0')).join(''); console.log(`hit ${hit}: level ${g('_level')} sector ${g('_playerSector')}/${g('_curSector')} cameraX ${g('cameraX_hi')}${g('cameraX')} cameraY ${g('cameraY_hi')}${g('cameraY')} angle ${g('angle')} health ${g('_health')}`); }
