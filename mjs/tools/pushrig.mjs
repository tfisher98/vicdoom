// pushrig.mjs -- the player's push-out (the wall collision of vicdoom.c, `_push_out`) run off the machine: a level's memory (a dump of tools/scenedump.mjs, one scene of each level is enough: the push-out reads only
// the map, the doors and the player) is run in the 6502 emulator with the player put where a test says. The cycle count is the emulator's (NMOS timing, page crossings).
//   const rig = openRig(imgDir, dumpDir, level);   rig.push({x, y, ox, oy, sector}) -> { x, y, sector, cycles }   (the position 8.8 in raw units: 256 = one map unit; ox, oy = where the player was before the move)
//   rig.geo = the level's sectors, edges and vertices, read from the memory (for the tests' geometry and for the model of "in bounds")
import { readFileSync } from 'fs';
import { join } from 'path';
import { CPU } from './emu.mjs';
import { patchPush } from './pushpatch.mjs';

export const R_INNER = 512, R_OUTER = 528;      // the collision radii of vicdoom.c (raw units; 256 per map unit)

export function openRig(img, dir, level, scene = '0', patch = process.env.PATCH === '1') {
  const S = JSON.parse(readFileSync(join(img, 'syms.json'), 'utf8'));
  const base = Uint8Array.from(readFileSync(join(dir, `${level}.${scene}.bin`)));
  let mem = Uint8Array.from(base);
  if (patch) { const r = patchPush(img, base); S._push_out = r.labels._push_out; }     // PATCH=1: the module assembled on its own, written over the old push-out in the dump
  const s8 = v => (v << 24) >> 24;
  const geo = (() => {
    const m = base, ns = m[S.mapAsm__numSectors], sectors = [];
    for (let s = 0; s < ns; s++) {
      const nv = m[S.secNumVerts + s], b = m[S.secBaseLo + s] | m[S.secBaseHi + s] << 8, edges = [];
      for (let i = 0; i < nv; i++) {
        const e = m[S.slotEdge + b + i], v = m[S.slotVert + b + i], o = m[S.slotOther + b + i];
        edges.push({ i, edge: e, v, other: o, slot: b + i });
      }
      sectors.push({ s, nv, base: b, edges });
    }
    const vx = i => s8(m[S.vertX + i]), vy = i => s8(m[S.vertY + i]);
    for (const sec of sectors) for (const e of sec.edges) { const e2 = sec.edges[(e.i + 1) % sec.nv]; e.x1 = vx(e.v); e.y1 = vy(e.v); e.x2 = vx(e2.v); e.y2 = vy(e2.v); }
    return { ns, sectors, vx, vy };
  })();
  const rig = {
    S, geo, level,
    pokes: [],
    closed: e => (mem[S.doorStatus + e] & 15) !== 0 || rig.pokes.some(([a, v]) => a === S.doorStatus + e && (v & 15)),
    solid: (sec, e) => { const o = e.other; return o === 0xff || rig.closed(e.edge); },
    // the game's sine table as the movement reads it: sin[a] = _getSinOf(a), cos[a] = _getCosOf(a), signed bytes
    sinTable() {
      const call = (addr, a) => { const m = Uint8Array.from(base), cpu = new CPU(m); cpu.a = a; cpu.sp = 0xee; cpu.push(0x02); cpu.push(0xff); cpu.pc = addr; cpu.run([0x0300], 1000); return s8(cpu.a); };
      const sin = [], cos = []; for (let a = 0; a < 64; a++) { sin.push(call(S._getSinOf, a)); cos.push(call(S._getCosOf, a)); }
      return { sin, cos };
    },
    push({ x, y, ox, oy, sector }, hook = null) {
      mem = Uint8Array.from(base); for (const [a, v] of rig.pokes) mem[a] = v;
      const w16 = (a, v) => { mem[a] = v & 255; mem[a + 1] = (v >> 8) & 255; };
      w16(S._playerx, x); w16(S._playery, y); w16(S._playeroldx, ox ?? x); w16(S._playeroldy, oy ?? y); mem[S._playerSector] = sector;
      const cpu = new CPU(mem);
      cpu.sp = 0xee; cpu.push(0x02); cpu.push(0xff); cpu.pc = S._push_out;
      cpu.run([0x0300], 2e6, hook ? c => hook(c, mem) : undefined);
      const r16 = a => (mem[a] | mem[a + 1] << 8) << 16 >> 16;
      rig.lastMem = mem;
      return { x: r16(S._playerx), y: r16(S._playery), sector: mem[S._playerSector], cycles: cpu.cycles };
    },
  };
  return rig;
}

// the model of the constraint: the distance from (x, y) (raw units) to the wall's segment, and the signed side (>= 0: in front, the sector's inside)
export function segDist(e, x, y) {
  const X1 = e.x1 * 256, Y1 = e.y1 * 256, ex = (e.x2 - e.x1) * 256, ey = (e.y2 - e.y1) * 256;
  const px = x - X1, py = y - Y1, l2 = ex * ex + ey * ey;
  let t = l2 ? (px * ex + py * ey) / l2 : 0; const tc = Math.max(0, Math.min(1, t));
  const dx = px - ex * tc, dy = py - ey * tc, d = Math.hypot(dx, dy);
  const side = Math.sign(px * (ey) - py * ex);      // the old code's height = px*ey - py*ex >= 0 in front
  return { d, side, t };
}
