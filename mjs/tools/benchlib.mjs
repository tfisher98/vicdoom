// benchlib.mjs -- shared by benchrec.mjs (record scene poses) and bench.mjs (measure cycles per frame in them): drive a level-1 start, load levels 2-9 by the game's own next-level path, and read/poke the player's pose.
// The pose = _playerx, _playery (16 bit), _playera, _playerSector. A fireball is the game's missile object (object 47, mobj 20, type kOT_ImpShot, state 18) put in a sector's list by hand, as A_Missile would.
import { readFileSync } from 'fs';
import { join } from 'path';
import { runScenario } from './scenario.mjs';
import { SCENARIOS } from '../tests/scenarios.mjs';

export const KEY = { S: 1, A: 2, D: 4, W: 8, J: 0x10, L: 0x20, FIRE: 0x40, USE: 0x80 };
const OBJ = 47, MOBJ = 20, OT_IMPSHOT = 25, MOBJINFO_IMPSHOT = 4, STATE_IMPSHOTFLY = 18;
const hex = n => n.toString(16);

// body(ctx) is a generator: `st = yield pokes` once per game frame. ctx = { st (the state variables, 1 byte each), pose() (read at this frame), frame (hit count), fire(spec | null), mark(label), want }
// -> { clk: Map hit -> CPU clock at the start of that frame, label: Map hit -> label, log }
export async function drive(d64, img, body, { log = () => {}, renderBreak = false } = {}) {
  const S = JSON.parse(readFileSync(join(img, 'syms.json'), 'utf8'));
  const clk = new Map(), label = new Map();
  const ctx = { renderBreak, frame: 0, label: null, pose: null, fireSpec: null, injected: false, st: null, S };
  ctx.mark = l => { ctx.label = l; };
  ctx.fire = spec => { ctx.fireSpec = spec; };
  let mon = null;
  const rd = async (a, n) => Array.from(await mon.mem(a, n));
  const wr = (a, bytes) => mon.cmd(`> ${hex(a)} ${[].concat(bytes).map(b => (b & 255).toString(16)).join(' ')}`);
  const word = async a => { const b = await rd(a, 2); return b[0] | b[1] << 8; };
  // the sector list of the fireball: it is always put at the head of its sector's list, so taking it out is `first = next; next->prev = $ff`
  const unlink = async () => {
    const sec = (await rd(S.objSec + OBJ, 1))[0]; if (sec === 0xff) return;
    const first = (await rd(S.sectorFirstObj + sec, 1))[0], next = (await rd(S.sectorNextObj + OBJ, 1))[0], prev = (await rd(S.sectorPrevObj + OBJ, 1))[0];
    if (first === OBJ) { await wr(S.sectorFirstObj + sec, next); if (next !== 0xff) await wr(S.sectorPrevObj + next, 0xff); }
    else if (prev !== 0xff) { await wr(S.sectorNextObj + prev, next); if (next !== 0xff) await wr(S.sectorPrevObj + next, prev); }
    await wr(S.objSec + OBJ, 0xff);
  };
  const putFire = async f => {      // f = { x, y, sector } ; every frame: the same state (the missile must neither move nor die)
    const cur = (await rd(S.objSec + OBJ, 1))[0];
    if (cur !== f.sector) {
      await unlink();
      const first = (await rd(S.sectorFirstObj + f.sector, 1))[0];
      await wr(S.sectorNextObj + OBJ, first); await wr(S.sectorPrevObj + OBJ, 0xff);
      if (first !== 0xff) await wr(S.sectorPrevObj + first, OBJ);
      await wr(S.sectorFirstObj + f.sector, OBJ); await wr(S.objSec + OBJ, f.sector);
    }
    await wr(S.objXlo + OBJ, f.x & 255); await wr(S.objXhi + OBJ, f.x >> 8 & 255); await wr(S.objYlo + OBJ, f.y & 255); await wr(S.objYhi + OBJ, f.y >> 8 & 255);
    await wr(S.objType + OBJ, OT_IMPSHOT);
    await wr(S.mobjForObj + OBJ, MOBJ); await wr(S.objForMobj + MOBJ, OBJ);
    await wr(S.mobjAllocated + MOBJ, 1); await wr(S.mobjInfoType + MOBJ, MOBJINFO_IMPSHOT); await wr(S.mobjStateIndex + MOBJ, STATE_IMPSHOTFLY);
    await wr(S.mobjHealth + MOBJ, 10); await wr(S.mobjMovecount + MOBJ, 32); await wr(S.mobjTimeout + MOBJ, 0);
    await wr(S._missile_momx, [0, 0]); await wr(S._missile_momy, [0, 0]);
    ctx.injected = true;
  };
  const gen = body(ctx);
  const sc = { ...SCENARIOS.level1, name: 'bench', hits: 200000, holds: [], checkpoints: [], events: [...SCENARIOS.level1.events, { at: 301, poke: { _godMode: 1 } }], maxEarly: 100000,
    stateVars: ['_level', '_endLevel', '_frame', '_health'],
    driver: function* () {
      let st = yield;
      for (;;) {        // one step of the body per frame: its pokes for this frame, and the label it has set for the frame that follows this stop
        ctx.st = st;
        const r = gen.next();
        if (r.done) return;
        if (ctx.label !== null) label.set(ctx.frame, ctx.label);
        st = yield r.value;
      }
    } };
  process.env.SCREPLY = process.env.SCREPLY ?? '120000';
  await runScenario(d64, img, sc, {
    log,
    setup: async (m, addr) => { mon = m; if (ctx.renderBreak) await m.cmd(`break ${hex(addr('_displayRenderFrame'))}`); },      // renderBreak: also stop at the entry of the frame's render (ctx.early runs there once)
    onEarly: async (o, m) => { if (ctx.early) { const e = ctx.early; ctx.early = null; await e(m); } },
    onReply: (h, text) => { if (h > 0) { const m = /([0-9]+) *[\r\n]+\(C:/.exec(text); if (m) clk.set(h, +m[1]); ctx.frame = h; } },
    onHit: async h => {
      ctx.frame = h;
      const x = await word(S._playerx), y = await word(S._playery), [a, sec] = [(await rd(S._playera, 1))[0], (await rd(S._playerSector, 1))[0]];
      ctx.pose = { x, y, a, sector: sec };
      if (ctx.hook) { const hk = ctx.hook; ctx.hook = null; await hk(mon, h); }      // one-shot async action at this frame's stop (memory capture, quit)
      if (ctx.fireSpec) await putFire(ctx.fireSpec); else if (ctx.injected) { await unlink(); await wr(S.mobjAllocated + MOBJ, 0); ctx.injected = false; }
    },
  });
  return { clk, label, ctx };
}

// frame helpers for bodies: `yield* idle(ctx, n)`; the keys must be poked every frame to be held
export function* idle(n, poke = {}) { for (let i = 0; i < n; i++) yield poke; }
export function* hold(keys, n) { for (let i = 0; i < n; i++) yield { keys }; }

// start level `n` (1: the game has started it; 2-9: the next-level path), and wait until the game loop runs it. god mode is on from frame 301.
export function* startLevel(ctx, n) {
  if (n === 1) { while (ctx.frame < 440) yield {}; return; }
  yield { _level: n, _clev: 1, _endLevel: 1, _health: 100 };
  for (let i = 0; i < 400; i++) { yield { keys: i < 150 ? KEY.W : 0 }; if (i > 20 && ctx.st._endLevel === 0 && ctx.st._level === n) { yield* idle(30); return; } }
  throw new Error(`level ${n} did not start`);
}
