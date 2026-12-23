// opcodes.mjs: opcode byte -> { mn, mode } for the disassembler, from asm.mjs's table (legal opcodes win over their illegal aliases)
import { OPS } from './asm.mjs';
export const OPS_BY_CODE = [];
for (const legalPass of [true, false]) for (const [mn, modes] of Object.entries(OPS)) {
  const legal = !['lax', 'sax', 'dcp', 'isc', 'slo', 'sre', 'rla', 'rra', 'anc', 'alr', 'arr', 'axs', 'sbx', 'dop', 'top'].includes(mn);
  if (legal !== legalPass) continue;
  for (const [mode, op] of Object.entries(modes)) if (!OPS_BY_CODE[op]) OPS_BY_CODE[op] = { mn, mode };
}
