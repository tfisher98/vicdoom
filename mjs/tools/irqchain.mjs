// irqchain.mjs <imgDir> -- the IRQ chain's handlers (asm/charhalf.asm) each set only the LOW byte of cqJmp's operand: all the entries must be in the page cqInit puts there (the one of cqIrq47)
import { readFileSync } from 'fs';
const S = JSON.parse(readFileSync(`${process.argv[2] ?? 'mjs/build/img'}/syms.json`, 'utf8'));
const names = ['cqIrq47', 'cqIrq51', 'cqIrq210', 'cqIrq215', 'cqIrq219', 'cqIrq223', 'cqIrq227', 'cqIrq251'];
const bad = names.filter(n => S[n] === undefined || S[n] >> 8 !== S.cqIrq47 >> 8);
console.log(names.map(n => `${n} $${(S[n] ?? 0).toString(16)}`).join(' '));
console.log(bad.length ? `FAIL not in the page of cqIrq47: ${bad.join(' ')}` : 'PASS the 8 entries are in one page');
process.exit(bad.length ? 1 : 0);
