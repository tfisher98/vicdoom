// bench.mjs <d64> <imgDir> [out.json] [scenes.json] -- cycles per game frame in the bench scenes (tests/benchscenes.json, recorded by benchrec.mjs): for each level the scenes' poses are put in the game
// (position, angle, sector), left SETTLE frames to draw, then MEASURE frames are timed (the CPU clock VICE prints at each _readInput stop, differenced: every cycle of the frame, IRQs included).
// FIRE=1 adds, for the scenes that have a fireball position, a second run of the scene with a fireball just ahead of the player (the game's own missile object put in the sector's list;
// momentum 0, its move count and life reset each frame so it neither flies nor dies). Output: one row per scene (level, index, pose, fire, mean/min/max cycles) and a mean over all.
import { readFileSync, writeFileSync } from 'fs';
import { drive, startLevel, KEY } from './benchlib.mjs';
import { verifyDump } from './benchverify.mjs';
const [d64, img, out = 'mjs/build/bench.json', file = 'mjs/tests/benchscenes.json'] = process.argv.slice(2);
const SETTLE = +(process.env.SETTLE ?? 4), MEASURE = +(process.env.MEASURE ?? 8);
const scenes = JSON.parse(readFileSync(file, 'utf8')).filter(s => !process.env.LEVELS || process.env.LEVELS.split(',').map(Number).includes(s.level));
const levels = [...new Set(scenes.map(s => s.level))];
// the fireball scenes: for each scene the pose the player walks on to a little way ahead (benchrec.mjs keeps them) is where the fireball is put: 'near' = the first at least NEAR raw units away, 'mid' = MID
const NEAR = +(process.env.NEAR ?? 700), MID = +(process.env.MID ?? 1600);
if (process.env.FIRE === '1') for (const s of scenes) { const pick = (d, name) => { const q = s.ahead.find(a => a.dist >= d); return q ? { name, x: q.x, y: q.y, sector: q.sector } : null; }; s.fires = [null, pick(NEAR, 'near'), pick(MID, 'mid')].filter((f, i) => i === 0 || f); }
const CHECK = process.env.CHECK === '1', checks = [];
const img_ = img;
const poke = s => ({ _playerx: [s.x & 255, s.x >> 8], _playery: [s.y & 255, s.y >> 8], _playera: s.a, _playerSector: s.sector, keys: 0 });
const body = function* (ctx) {
  for (const n of levels) {
    yield* startLevel(ctx, n);
    for (const [i, s] of scenes.filter(q => q.level === n).entries()) {
      for (const f of s.fires ?? [null]) {
        ctx.fire(f);
        const name = `${n}.${i}${f ? '+' + f.name : ''}`;
        for (let k = 0; k < SETTLE + MEASURE; k++) {
          ctx.mark(k < SETTLE ? null : name);
          if (CHECK && k === SETTLE + MEASURE - 2) {      // the state at the entry of this frame's render (the replay starts there: its object columns are the ones the game drew), and at the next frame's start (what it drew)
            const dump = async mon => {
              const m = Uint8Array.from(await mon.mem(0, 0x10000)), cur = /ff00\s+([0-9a-f]{2})/i.exec(await mon.cmd('m ff00 ff00'))[1];
              await mon.cmd('> ff00 7e'); const m1 = Uint8Array.from(await mon.mem(0x4000, 0xc000)); await mon.cmd('> ff00 ' + cur); return { m, m1 };
            };
            let pre = null;
            ctx.early = async mon => { pre = await dump(mon); };
            ctx.hook = async mon => { const post = await dump(mon), { v, calls } = await verifyDump(img_, pre, post); checks.push({ name, bad: v.bad, columns: calls.length, diffs: v.diffs.slice(0, 3) }); };
          }
          yield poke(s);
        }
        ctx.mark(null);
      }
    }
    ctx.fire(null); yield* (function* () { for (let k = 0; k < 3; k++) yield {}; })();
  }
};
const r = await drive(d64, img, body, { log: m => process.env.BLOG && console.log(m), renderBreak: CHECK });
const by = new Map();
for (const [h, name] of r.label) { if (name === null) continue; const a = r.clk.get(h), b = r.clk.get(h + 1); if (a === undefined || b === undefined) continue; (by.get(name) ?? by.set(name, []).get(name)).push(b - a); }
const rows = [...by].map(([name, d]) => ({ name, n: d.length, mean: Math.round(d.reduce((s, x) => s + x, 0) / d.length), min: Math.min(...d), max: Math.max(...d) }));
writeFileSync(out, JSON.stringify(rows, null, 1));
for (const x of rows) console.log(x.name.padEnd(10), String(x.mean).padStart(8), `(${x.min}..${x.max}, ${x.n} frames)`);
if (CHECK) { for (const c of checks) console.log('check', c.name.padEnd(10), `${c.columns} object columns, ${c.bad} cells differ`, c.diffs.join('; ')); const bad = checks.filter(c => c.bad); console.log(`${checks.length} scenes checked against the model, ${checks.reduce((t, c) => t + c.columns, 0)} object columns, ${bad.length} scenes with differences`); writeFileSync(out.replace(/\.json$/, '') + '-check.json', JSON.stringify(checks, null, 1)); }
console.log(`${rows.length} scenes; mean ${Math.round(rows.reduce((s, x) => s + x.mean, 0) / rows.length)} cycles per frame`);
process.exit(0);
