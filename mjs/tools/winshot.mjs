// winshot.mjs <d64> <imgDir> <hit> <out.png> -- the windows' test level (a TESTLEVEL=1 build) in x128: new game, god mode, the player walks east from the spawn (forward held from frame 330), and what VICE shows at frame <hit> is saved
import { resolve } from 'path';
import { existsSync } from 'fs';
import { runScenario } from './scenario.mjs';
import { SCENARIOS } from '../tests/scenarios.mjs';
const [d64, img, hit, out] = process.argv.slice(2);
const sc = { ...SCENARIOS.level1, name: 'winshot', hits: +hit + 1, events: [...SCENARIOS.level1.events, { at: 301, poke: { _godMode: 1, _health: 100 } }], holds: [{ from: 330, to: 2000, poke: { keys: 0x08 } }], checkpoints: [] };
process.env.VICE_EXTRA = `-exitscreenshotvicii ${resolve(out).split(String.fromCharCode(92)).join('/')}`;
try { await runScenario(d64, img, sc, { onHit: async (h, mon) => { if (h === +hit) { try { await mon.cmd('quit', 20000); } catch {} throw new Error('quit'); } } }); } catch (e) { if (e.message !== 'quit') throw e; }
await new Promise(r => setTimeout(r, 1500));
console.log(existsSync(out) ? `saved ${out}` : 'NO screenshot');
