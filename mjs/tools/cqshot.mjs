// cqshot.mjs <d64> <imgDir> <hit> <out> -- play level 1 (the `level1` scenario) to frame <hit> in x128 and save the 64K memory image (<out>.bin) and the screen (<out>.png, tools/vicshot.mjs)
import { writeFileSync } from 'fs';
import { execFileSync } from 'child_process';
import { runScenario } from './scenario.mjs';
import { SCENARIOS } from '../tests/scenarios.mjs';
const [d64, img, hit, out] = process.argv.slice(2);
const sc = { ...SCENARIOS.level1, name: 'cqshot', hits: +hit + 2, checkpoints: [+hit], extraMem: [[0, 0x10000]] };
const r = await runScenario(d64, img, sc);
const m = Uint8Array.from(r.checkpoints[+hit]?.mem_0 ?? []);
if (m.length !== 65536) { console.log('no memory image'); process.exit(1); }
writeFileSync(out + '.bin', m);
execFileSync(process.execPath, [new URL('./vicshot.mjs', import.meta.url).pathname.replace(/^\/(\w:)/, '$1'), out + '.bin', out + '.png', '3'], { stdio: 'inherit' });
