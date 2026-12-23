// fixbranch.mjs -- link; for every "branch out of range" the assembler reports, turn that short branch into the long-branch macro (beq -> jeq ...). Repeats until the link passes.
//   PORTING=1 node mjs/tools/fixbranch.mjs
import { execFileSync } from 'child_process';
import { readFileSync, writeFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
if (process.env.PORTING !== '1') { console.error('rewrites mjs/asm/*.asm: set PORTING=1'); process.exit(2); }
const MJS = join(dirname(fileURLToPath(import.meta.url)), '..');
const LONG = { beq: 'jeq', bne: 'jne', bcc: 'jcc', bcs: 'jcs', bmi: 'jmi', bpl: 'jpl', bvc: 'jvc', bvs: 'jvs' };
let fixed = 0;
for (let round = 0; round < 80; round++) {
  try { execFileSync(process.execPath, [join(MJS, 'link.mjs')], { stdio: 'pipe', env: { ...process.env, LINK_QUIET: '1' } }); console.log(`link passes; ${fixed} branch(es) made long`); process.exit(0); }
  catch (e) {
    const text = String(e.stderr ?? '') + String(e.stdout ?? '');
    const m = /Error: (\w+):(\d+): branch out of range/.exec(text);
    if (!m) { console.error(text.split('\n').slice(0, 12).join('\n')); process.exit(1); }
    const file = join(MJS, 'asm', m[1] + '.asm'); const lines = readFileSync(file, 'latin1').split('\n'); const i = +m[2] - 1;
    const mm = /^(\s+)(b[a-z]{2})(\s.*)$/.exec(lines[i]);
    if (!mm || !LONG[mm[2]]) { console.error(`cannot fix ${m[1]}:${m[2]}: ${lines[i]}`); process.exit(1); }
    lines[i] = mm[1] + LONG[mm[2]] + mm[3]; writeFileSync(file, lines.join('\n'), 'latin1'); fixed++;
  }
}
console.error('too many rounds'); process.exit(1);
