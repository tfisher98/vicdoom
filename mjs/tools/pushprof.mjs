// pushprof.mjs <img> <dumpDir> [kind] -- where the push-out's cycles go: every case of the kind (default all) played in the rig with PATCH=1 (the module assembled on its own); cycles are attributed to the routine label
// (the module's labels, and the library routines it calls: multiply setups, log2, exp2) the program counter is in, by the emulator's own count of each step.
import { readFileSync } from 'fs';
import { openRig } from './pushrig.mjs';
import { patchPush } from './pushpatch.mjs';
const [img, dumps, kind] = process.argv.slice(2);
const cases = JSON.parse(readFileSync('mjs/tests/pushcases.json', 'utf8')).filter(c => !kind || c.kind === kind);
// reuse pushtest's player model by importing its play loop would run the CLI; a small copy of the move here
const acc = new Map(); let frames = 0, total = 0;
const rigs = new Map();
for (const c of cases) {
  if (c.kind === 'fuzz') continue;
  let rig = rigs.get(c.level); if (!rig) { rig = openRig(img, dumps, c.level, '0', true); rig.tab = rig.sinTable(); const base = Uint8Array.from(readFileSync(`${dumps}/${c.level}.0.bin`)); rig.labels = patchPush(img, base).labels; rig.addrs = Object.entries(rig.labels).filter(([k, v]) => v >= rig.labels._push_out && v < rig.labels._push_out + 0x1000 && !/^(PP_|pp[A-Z][a-z]*[0-9A-Z]*$)/.test('') ).map(([k, v]) => [v, k]).sort((a, b) => a[0] - b[0]); rigs.set(c.level, rig); }
  const S = rig.S, tab = rig.tab; let st = { x: c.x, y: c.y, sector: c.sector };
  const names = [[S._fastMultiplySetup16x8e24, 'multSetup'], [S._fastMultiply16x8e24, 'mult16x8'], [S.log2, 'log2'], [S.exp2, 'exp2'], [S._doEdgeSpecial, 'doEdgeSpecial']];
  const nameOf = pc => { for (const [a, n] of names) if (pc >= a && pc < a + (n === 'doEdgeSpecial' ? 0x78 : n === 'multSetup' ? 20 : n === 'mult16x8' ? 120 : 80)) return n; let best = null; for (const [a, n] of rig.addrs) { if (a <= pc) best = n; else break; } return best; };
  for (let f = 0; f < c.frames; f++) {
    const sv = tab.sin[c.a], cv = tab.cos[c.a];
    const nx = st.x + 4 * sv, ny = st.y + 4 * cv;
    let last = 0, lastPc = -1;
    const r = rig.push({ x: nx, y: ny, ox: st.x, oy: st.y, sector: st.sector }, (cpu) => { if (lastPc >= 0) { const n = nameOf(lastPc); acc.set(n, (acc.get(n) ?? 0) + (cpu.cycles - last)); } last = cpu.cycles; lastPc = cpu.pc; });
    frames++; total += r.cycles; st = { x: r.x, y: r.y, sector: r.sector };
  }
}
const rows = [...acc].sort((a, b) => b[1] - a[1]);
console.log(`${frames} frames, ${(total / frames).toFixed(0)} cycles per frame`);
for (const [n, c] of rows.slice(0, 30)) console.log(String(n).padEnd(16), String((c / frames).toFixed(0)).padStart(7), (100 * c / total).toFixed(1).padStart(6) + '%');
