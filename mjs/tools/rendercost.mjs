// rendercost.mjs <d64> <imgDir> -- cycles of the 3D render (drawSpans to the end of cq_present) of level 1 at the scenario's pose and at poses around it, on the headless machine (no windows in view)
import { runScenarioFast } from './scenfast.mjs';
import { SCENARIOS } from '../tests/scenarios.mjs';
import { readFileSync } from 'fs';
import { join } from 'path';
const [d64, img] = process.argv.slice(2);
const syms = JSON.parse(readFileSync(join(img, 'syms.json'), 'utf8')), A = n => syms[n];
const snapshot = m => { const s = { own: {}, cpu: {} }; for (const [k, v] of Object.entries(m)) { if (ArrayBuffer.isView(v)) s.own[k] = v.slice(); else if (typeof v === 'number' || typeof v === 'boolean') s.own[k] = v; } for (const [k, v] of Object.entries(m.cpu)) if (typeof v === 'number' || typeof v === 'boolean') s.cpu[k] = v; return s; };
const restore = (m, s) => { for (const [k, v] of Object.entries(s.own)) { if (ArrayBuffer.isView(v)) m[k].set(v); else m[k] = v; } for (const [k, v] of Object.entries(s.cpu)) m.cpu[k] = v; };
const r = await runScenarioFast(d64, img, { ...SCENARIOS.level1, events: [...SCENARIOS.level1.events, { at: 301, poke: { _godMode: 1, _health: 100 } }], name: 'rendercost', hits: 320, checkpoints: [] });
const m = r.machine, M = m.m0, snap = snapshot(m); delete m.hooks[A('_readInput')];
let cnt = 0, ta = 0, cost = 0;
m.hooks[A('_displayRenderFrame')] = () => { cnt++; return cnt >= 3 ? 'stop' : undefined; };
m.hooks[A('_drawSpans')] = () => { ta = m.cpu.cycles; };
m.hooks[A('cqClearPages') - 1] = () => { if (cnt === 2) cost = m.cpu.cycles - ta; };
let sum = 0;
for (let a = 0; a < 64; a += 8) { restore(m, snap); M[A('_godMode')] = 1; M[A('_health')] = 100; M[A('_playera')] = a; cnt = 0; cost = 0; m.run(6e6); sum += cost; console.log(`angle ${String(a).padStart(2)}: ${cost} cycles`); }
console.log(`mean ${Math.round(sum / 8)}`);
