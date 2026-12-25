// cqexpand-test.mjs <textures> -- run asm/cqexpand.asm in the flat 6502 emulator on the game's textures and compare every byte with the model's column-stride data (generators/charquad.mjs).
import { readFileSync } from 'fs';
import { assemble } from './asm.mjs';
import { CPU } from './emu.mjs';
import { moduleLines } from './cqlib.mjs';
import { cqColumn } from '../generators/charquad.mjs';
const raw = readFileSync(process.argv[2]), NTEX = raw.length / 128;
const pre = ['CQ_TEXSRC = $a000', 'CQ_COLDST = $4000', `CQ_NTEX = ${NTEX}`, 'CQ_CFG_B1 = $7e', 'cqSRC = $20', 'cqDST = $22', 'cqCOLN = $24', 'cqTEXN = $25', 'cqPGN = $26', 'cqR = $27', 'cqBASE = $28', 'cqSH = $29',
  'cqPIX = $0900', 'cqTUA = $0920', 'cqTLA = $0940', 'cqBUA = $0960', 'cqBLA = $0980', 'cqOUT = $09a0', '* = $1c00', ...moduleLines(new URL('../asm/cqexpand.asm', import.meta.url).pathname.replace(/^\/(\w:)/, '$1'))];
const r = assemble(pre, { origin: 0x1c00 });
const mem = r.mem; mem.set(raw, 0xa000);
const cpu = new CPU(mem); cpu.sp = 0xee; cpu.push(0x02); cpu.push(0xff); cpu.pc = r.labels.get('_cq_expand').v ?? r.labels.get('_cq_expand');
cpu.run([0x0300], 4e8);
let bad = 0, n = 0;
for (let t = 0; t < NTEX; t++) for (let c = 0; c < 16; c++) {
  const col = Array.from({ length: 32 }, (_, rr) => (raw[t * 128 + (c >> 2) * 32 + rr] >> (6 - 2 * (c & 3))) & 3), want = cqColumn(col), i = t * 16 + c, a = 0x4000 + 256 * Math.floor(i / 5) + 51 * (i % 5);
  for (let k = 0; k < 51; k++) { n++; if (mem[a + k] !== want[k]) bad++; }
}
console.log(`expander: code ${r.hi - 0x1c00 + 1} B (with its 16 B of tables); ${cpu.cycles} cycles for ${NTEX * 16} columns (${(cpu.cycles / (NTEX * 16)).toFixed(0)} per column); bytes differing from the model: ${bad} of ${n}`);
process.exit(bad ? 1 : 0);
