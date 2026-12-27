// benchshot.mjs <d64> <imgDir> <level> <x> <y> <angle> <sector> <out.png> [fire.json] -- put the player at a pose, let SETTLE frames draw, save VICE's screen as a png and the CPU's 64K + bank 1 as <out>.bin / <out>.b1
import { resolve } from 'path';
import { writeFileSync } from 'fs';
import { drive, startLevel } from './benchlib.mjs';
const [d64, img, level, x, y, a, sector, out] = process.argv.slice(2);
const P = { _playerx: [(+x) & 255, (+x) >> 8], _playery: [(+y) & 255, (+y) >> 8], _playera: +a, _playerSector: +sector, keys: 0 };
process.env.VICE_EXTRA = `-exitscreenshotvicii ${resolve(out).split(String.fromCharCode(92)).join('/')}`;
const body = function* (ctx) {
  for (let n = 1; n <= +level; n++) yield* startLevel(ctx, n);      // the levels in order, as the game does
  for (let k = 0; k < 12; k++) yield P;
  ctx.hook = async mon => {
    writeFileSync(out + '.bin', Buffer.from(await mon.mem(0, 0x10000)));
    const cur = /ff00\s+([0-9a-f]{2})/i.exec(await mon.cmd('m ff00 ff00'))[1];
    await mon.cmd('> ff00 7e'); writeFileSync(out + '.b1', Buffer.from(await mon.mem(0x4000, 0xc000))); await mon.cmd('> ff00 ' + cur);
    try { await mon.cmd('quit', 20000); } catch {}
    throw new Error('quit');
  };
  yield P; yield P;
};
try { await drive(d64, img, body); } catch (e) { if (e.message !== 'quit') throw e; }
await new Promise(r => setTimeout(r, 1500));
console.log('done');
