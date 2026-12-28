// test-boot.mjs <d64> <imgDir> -- the headless machine (tools/machine.mjs) starts the build's program: it loads the data files the title needs and reaches the title menu (the game asks for input).
import { Machine } from './tools/machine.mjs';
const [d64, img] = process.argv.slice(2);
const m = new Machine(d64, img, { log: console.log });
m.boot();
let hits = 0; m.hooks[m.addr('_readInput')] = () => (++hits >= 3 ? 'stop' : undefined);
if (!m.run(5e7)) { console.log(`FAIL: no title menu after ${m.cpu.cycles} cycles, pc $${m.cpu.pc.toString(16)}`); process.exit(1); }
const names = (m.loaded ?? []).map(l => l[0]).join(' ');
const menu = m.m0[m.addr('_menu')];
console.log(`${menu === 0 ? 'PASS' : 'FAIL'}: the title menu after ${(m.cpu.cycles / 1e6).toFixed(1)}M cycles (${m.frames} frames), files loaded: ${names}`);
process.exit(menu === 0 ? 0 : 1);
