// scenedump.mjs <d64> <imgDir> <outDir> [scenes.json] -- for each bench scene (tests/benchscenes.json; FIRE=1 adds the fireball variants) put the player in it, and at the entry of the frame's render (_displayRenderFrame)
// save the CPU's 64K (<name>.bin) and $4000-$ffff of bank 1 (<name>.b1) in outDir: tools/scenereplay.mjs replays the render from them in the emulator
import { readFileSync, writeFileSync, mkdirSync } from 'fs';
import { join } from 'path';
import { drive, startLevel } from './benchlib.mjs';
const [d64, img, outDir, file = 'mjs/tests/benchscenes.json'] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const SETTLE = 4;
const scenes = JSON.parse(readFileSync(file, 'utf8')).filter(s => !process.env.LEVELS || process.env.LEVELS.split(',').map(Number).includes(s.level));
const levels = [...new Set(scenes.map(s => s.level))];
const NEAR = +(process.env.NEAR ?? 700), MID = +(process.env.MID ?? 1600);
if (process.env.FIRE === '1') for (const s of scenes) { const pick = (d, name) => { const q = s.ahead.find(a => a.dist >= d); return q ? { name, x: q.x, y: q.y, sector: q.sector } : null; }; s.fires = [null, pick(NEAR, 'near'), pick(MID, 'mid')].filter((f, i) => i === 0 || f); }
const poke = s => ({ _playerx: [s.x & 255, s.x >> 8], _playery: [s.y & 255, s.y >> 8], _playera: s.a, _playerSector: s.sector, _playeroldx: [s.x & 255, s.x >> 8], _playeroldy: [s.y & 255, s.y >> 8], keys: 0, _frame: 0 });
const names = [];
const body = function* (ctx) {
  for (const n of levels) {
    yield* startLevel(ctx, n);
    // the enemies are made static barrels (type 12): they would walk differently in two builds (their speeds differ) and the renders of the two could not be compared
    ctx.hook = async mon => {
      const S = ctx.S, types = Array.from(await mon.mem(S.objType, 48));
      for (let i = 0; i < 48; i++) if (types[i] < 5) await mon.cmd(`> ${(S.objType + i).toString(16)} 0c`);
    };
    yield {}; yield {};
    for (const [i, s] of scenes.filter(q => q.level === n).entries()) for (const f of s.fires ?? [null]) {
      ctx.fire(f);
      const name = `${n}.${i}${f ? '+' + f.name : ''}`;
      for (let k = 0; k < SETTLE + 1; k++) {
        if (k === SETTLE) ctx.early = async mon => {
          writeFileSync(join(outDir, name + '.bin'), Buffer.from(await mon.mem(0, 0x10000)));
          const cur = /ff00\s+([0-9a-f]{2})/i.exec(await mon.cmd('m ff00 ff00'))[1];
          await mon.cmd('> ff00 7e'); writeFileSync(join(outDir, name + '.b1'), Buffer.from(await mon.mem(0x4000, 0xc000))); await mon.cmd('> ff00 ' + cur);
          names.push(name);
        };
        yield poke(s);
      }
    }
    ctx.fire(null); for (let k = 0; k < 3; k++) yield {};
  }
};
await drive(d64, img, body, { renderBreak: true });
writeFileSync(join(outDir, 'names.json'), JSON.stringify(names));
console.log(names.length, 'scenes dumped to', outDir);
process.exit(0);
