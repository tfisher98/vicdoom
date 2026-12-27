// endlevel.mjs <d64> <imgDir> -- finish level 1 the way the last door does (_clev = 0, _endLevel = 1) and check the game gets to level 2 and renders frames there (a hang at the disk load shows as a monitor timeout)
import { runScenario } from './scenario.mjs';
import { SCENARIOS } from '../tests/scenarios.mjs';
const [d64, img] = process.argv.slice(2);
const sc = { ...SCENARIOS.level1, name: 'endlevel', hits: 520, events: [...SCENARIOS.level1.events, { at: 500, poke: { _clev: 0, _endLevel: 1, _health: 100 } }], holds: [], checkpoints: [490], extraMem: [] };
process.env.SCREPLY = process.env.SCREPLY ?? '60000';
const r = await runScenario(d64, img, sc, { log: console.log });
for (const h of [490]) console.log(h, '_level', r.checkpoints[h]._level, '_frame', r.checkpoints[h]._frame);
