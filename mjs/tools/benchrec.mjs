// benchrec.mjs <d64> <imgDir> [out.json] -- record the bench scenes: tour each level (levels 1-9; LEVELS=1,2 to restrict) the way a player would (walk, turn, use doors) in god mode, and keep the pose
// (x, y, angle, sector: the game's own values, so the sector is right) every SPACING frames. For the fireball scenes each pose also keeps the poses the player walks on to in the same direction
// (`ahead`: j frames later, with the distance from the pose), so a fireball can be put just ahead of the player in a sector it really is in.
import { writeFileSync } from 'fs';
import { drive, startLevel, KEY } from './benchlib.mjs';
const [d64, img, out = 'mjs/tests/benchscenes.json'] = process.argv.slice(2);
const LEVELS = (process.env.LEVELS ?? '1,2,3,4,5,6,7,8,9').split(',').map(Number), TOUR = +(process.env.TOUR ?? 900), SPACING = +(process.env.SPACING ?? 110);
const rec = {};
let seed = 12345; const rnd = n => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return (seed >> 8) % n; };
const body = function* (ctx) {
  for (const n of LEVELS) {
    yield* startLevel(ctx, n);
    const samples = [];
    let t = 0;
    const sample = keys => { if (ctx.pose) samples.push({ t, ...ctx.pose, w: !!(keys & KEY.W) }); t++; };
    // walk; pull the use key now and then (doors); when the walk makes no progress for 4 frames (a wall), turn away for a random while
    let still = 0, px = -1, py = -1;
    segs: while (t < TOUR) {
      const keys = KEY.W | (t % 6 === 5 ? KEY.USE : 0);
      sample(keys); yield { keys }; if (ctx.st._endLevel) break segs;
      const p = ctx.pose; still = p && p.x === px && p.y === py ? still + 1 : 0; px = p?.x; py = p?.y;
      if (still >= 4 || (t % 70 === 69 && rnd(3) === 0)) {
        const turn = [KEY.J, KEY.L][rnd(2)], k = 4 + rnd(still >= 4 ? 18 : 8);
        for (let i = 0; i < k && t < TOUR; i++) { sample(turn); yield { keys: turn }; if (ctx.st._endLevel) break segs; }
        still = 0;
      }
    }
    rec[n] = samples;
    console.log(`level ${n}: ${samples.length} frames toured, ${new Set(samples.map(s => s.sector)).size} sectors`);
  }
};
const r = await drive(d64, img, body, { log: m => process.env.BLOG && console.log(m) });
const scenes = [];
for (const n of LEVELS) {
  const S = rec[n] ?? []; let last = -1e9;
  for (let i = 30; i < S.length - 20; i++) {
    const s = S[i]; if (s.t - last < SPACING) continue;
    last = s.t;
    const ahead = [];
    for (let j = 1; j <= 24 && i + j < S.length; j++) { const q = S[i + j]; if (q.a !== s.a || !q.w) break; ahead.push({ j, x: q.x, y: q.y, sector: q.sector, dist: Math.round(Math.hypot((q.x << 16 >> 16) - (s.x << 16 >> 16), (q.y << 16 >> 16) - (s.y << 16 >> 16))) }); }
    scenes.push({ level: n, t: s.t, x: s.x, y: s.y, a: s.a, sector: s.sector, ahead });
  }
}
writeFileSync(out, JSON.stringify(scenes, null, 1));
console.log(`${scenes.length} scenes -> ${out}; per level: ${LEVELS.map(n => `${n}:${scenes.filter(s => s.level === n).length}`).join(' ')}`);
process.exit(0);
