// wincost.mjs <d64> <imgDir> -- cycles of a frame's 3D render (the walk, the pass with the objects and the windows: from drawSpans to the end of cq_present, the interrupts in it included) of the windows' test level at several poses, on the headless machine
// (a TESTLEVEL=1 build; run it on a WINDOWS=0 build too: the same poses with the window a plain portal into the windowsill)
import { runScenarioFast } from './scenfast.mjs';
import { SCENARIOS } from '../tests/scenarios.mjs';
import { readFileSync } from 'fs';
import { join } from 'path';
const [d64, img] = process.argv.slice(2);
const syms = JSON.parse(readFileSync(join(img, 'syms.json'), 'utf8')), A = n => syms[n];
const snapshot = m => { const s = { own: {}, cpu: {} }; for (const [k, v] of Object.entries(m)) { if (ArrayBuffer.isView(v)) s.own[k] = v.slice(); else if (typeof v === 'number' || typeof v === 'boolean') s.own[k] = v; } for (const [k, v] of Object.entries(m.cpu)) if (typeof v === 'number' || typeof v === 'boolean') s.cpu[k] = v; return s; };
const restore = (m, s) => { for (const [k, v] of Object.entries(s.own)) { if (ArrayBuffer.isView(v)) m[k].set(v); else m[k] = v; } for (const [k, v] of Object.entries(s.cpu)) m.cpu[k] = v; };
const r = await runScenarioFast(d64, img, { ...SCENARIOS.level1, events: [...SCENARIOS.level1.events, { at: 301, poke: { _godMode: 1, _health: 100 } }], name: 'wincost', hits: 320, checkpoints: [] }, process.env.FREEZE ? { setup: m => { m.m0[A('_p_enemy_think')] = 0x60; } } : {});      // FREEZE=1: the enemy thinks not at all (an rts over p_enemy_think from the start): the objects are where the level puts them
const m = r.machine, M = m.m0, snap = snapshot(m); delete m.hooks[A('_readInput')];
let cnt = 0, ta = 0, cost = 0;
m.hooks[A('_displayRenderFrame')] = () => { cnt++; return cnt >= 3 ? 'stop' : undefined; };
m.hooks[A('_drawSpans')] = () => { ta = m.cpu.cycles; };
m.hooks[A('cqClearPages') - 1] = () => { if (cnt === 2) cost = m.cpu.cycles - ta; };      // (the end of the second render)
const w16 = (a, v) => { M[a] = v & 255; M[a + 1] = (v >> 8) & 255; };
const rows = [[-6, 0, 16, 0, 'window 6 units away, facing it'], [-12, 3, 16, 0, 'window 12 units away, a little off'], [-10, -2, 13, 0, 'oblique, 10 units'], [-3, 1, 18, 0, 'window 3 units away'], [-1.5, 0, 16, 0, 'window 1.5 units away (fills the view)'], [-15, 0, 48, 0, 'facing away from the window'], [14, 0, 48, 1, 'in room B facing the window (from behind)'], [-6, -9, 16, 0, 'facing the wall third (no window in view)']];
for (const [x, y, a, s, nm] of rows) { restore(m, snap); M[A('_godMode')] = 1; M[A('_health')] = 100; if (process.env.NOOBJ) for (let q = 0; q < 64; q++) M[A('sectorFirstObj') + q] = 0xff; w16(A('_playerx'), Math.round(x * 256)); w16(A('_playery'), Math.round(y * 256)); M[A('_playera')] = a; M[A('_playerSector')] = s; cnt = 0; cost = 0; m.run(6e6); console.log(`${nm.padEnd(46)} ${String(cost).padStart(7)} cycles   windows walked ${M[A('wnN')]}`); }
