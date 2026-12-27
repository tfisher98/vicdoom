// hrmsg.mjs <d64> <imgDir> <out.png> -- play level 1 to frame 500, call cputsxy three times from a stub (the door message, an absolute column, the level-name row) so the HUD's right half shows the text, and save what VICE shows at frame 520
import { resolve } from 'path';
import { existsSync, readFileSync } from 'fs';
import { runScenario } from './scenario.mjs';
import { SCENARIOS } from '../tests/scenarios.mjs';
const [d64, img, out] = process.argv.slice(2);
const syms = JSON.parse(readFileSync(resolve(img, 'syms.json'), 'utf8'));
const sc = { ...SCENARIOS.level1, name: 'hrmsg', hits: 521, checkpoints: [] };
process.env.VICE_EXTRA = `-exitscreenshotvicii ${resolve(out).split(String.fromCharCode(92)).join('/')}`;
const STUB = 0x2720, ASC = s => [...s].map(c => c.charCodeAt(0)).concat(0);
const str = [ASC('TO OPEN THIS DOOR!'), ASC('GREEN'), ASC('ABSOLUTE 24')], strAt = [];
let p = STUB + 0x50; for (const s of str) { strAt.push(p); p += s.length; }
const call = (x, y, k) => [0xa9, x, 0x20, syms.pusha & 255, syms.pusha >> 8, 0xa9, y, 0x20, syms.pusha & 255, syms.pusha >> 8, 0xa9, strAt[k] & 255, 0xa2, strAt[k] >> 8, 0x20, syms._cputsxy & 255, syms._cputsxy >> 8];
const callAt = (x, y, a) => [0xa9, x, 0x20, syms.pusha & 255, syms.pusha >> 8, 0xa9, y, 0x20, syms.pusha & 255, syms.pusha >> 8, 0xa9, a & 255, 0xa2, a >> 8, 0x20, syms._cputsxy & 255, syms._cputsxy >> 8];
const code = [0xa9, 7, 0x20, syms._textcolor & 255, syms._textcolor >> 8, ...callAt(1, 16, syms.cqMsgKey), ...call(2, 17, 0), ...call(8, 16, 1), ...call(24, 18, 2), 0x4c, syms._readInput & 255, syms._readInput >> 8];
try {
  await runScenario(d64, img, sc, { onHit: async (h, mon) => {
    if (h === 500) {
      await mon.cmd(`> ${STUB.toString(16)} ${code.map(b => b.toString(16)).join(' ')}`);
      let q = STUB + 0x50; for (const s of str) { await mon.cmd(`> ${q.toString(16)} ${s.map(b => b.toString(16)).join(' ')}`); q += s.length; }
      await mon.cmd(`r pc=${STUB.toString(16)}`);
    }
    if (h === 520) { try { await mon.cmd('quit', 20000); } catch {} throw new Error('quit'); }
  } });
} catch (e) { if (e.message !== 'quit') throw e; }
await new Promise(r => setTimeout(r, 1500));
console.log(existsSync(out) ? `saved ${out}` : 'NO screenshot');
