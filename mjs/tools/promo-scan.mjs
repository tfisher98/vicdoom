// promo-scan.mjs -- where does cc65 widen bytes to 16 bits for no reason? Counts the idioms in the compiled modules (mjs/asm of the C modules), per function.
//   sext   sign extension of a signed char:   lda x / bpl L / dex / L:    (X = $ff or $00)
//   zext   zero extension:                    ldx #$00 right after a byte load into A (a char used as an int)
//   cmp16  a 16-bit compare of two widened values:  cpx ptr1+1 / bne / cmp ptr1       (equal when both high bytes are equal, i.e. 8 bits would do for ==, !=)
//   tosop  the 16-bit stack-operand helpers:  jsr tosaddax / tossubax / tosandax / tosorax / tosxorax / tosicmp / tosaslax / tosasrax ...
//   ldx0st a byte stored after widening where X is never read again:   ldx #$00 ... sta byte   (the widening was dead)
// This is a SURVEY (patterns, not proof); removing a widening needs X to be dead afterwards, which the peephole pass checks.
import { readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
const MJS = join(dirname(fileURLToPath(import.meta.url)), '..');
const C_MODULES = ['vicdoom', 'p_enemy', 'display_geometry', 'menu', 'automap', 'summary', 'display_screen_c', 'core_system_c'];
const tot = { sext: 0, zext: 0, cmp16: 0, tosop: 0 }; const per = [];
for (const mod of C_MODULES) {
  const lines = readFileSync(join(MJS, 'asm', mod + '.asm'), 'latin1').split(/\r?\n/);
  let fn = '?'; const rec = new Map();
  const bump = (k, n = 1) => { const r = rec.get(fn) ?? rec.set(fn, { sext: 0, zext: 0, cmp16: 0, tosop: 0 }).get(fn); r[k] += n; tot[k] += n; };
  const ins = lines.map(l => l.replace(/;.*$/, '').trim());
  for (let i = 0; i < lines.length; i++) {
    const pm = /^([A-Za-z_][A-Za-z0-9_]*):\t; \.proc/.exec(lines[i]); if (pm) fn = pm[1];
    const t = ins[i];
    if (/^jsr tos(add|sub|and|or|xor|icmp|asl|asr|shl|shr|mul|div|mod)[a-z]*ax$/.test(t)) bump('tosop');
    if (t === 'bpl ' + (/^bpl (\S+)/.exec(t)?.[1] ?? '') && ins[i + 1] === 'dex') bump('sext');
    if (/^ldx #\$00$/.test(t) && /^(lda|and|ora|eor|lsr|asl)\b/.test(ins[i + 1] ?? '') && !/^(lda|ldx) .*\(sp\),y/.test(ins[i - 1] ?? '')) bump('zext');
    if (t === 'cpx ptr1+1' && /^bne /.test(ins[i + 1] ?? '') && /^cmp ptr1$/.test(ins[i + 2] ?? '')) bump('cmp16');
  }
  for (const [f, r] of rec) per.push({ mod, fn: f, ...r, score: r.sext * 2 + r.cmp16 * 3 + r.tosop * 2 + r.zext });
}
console.log(`idioms in the ${C_MODULES.length} compiled modules: sign extensions ${tot.sext}, zero extensions ${tot.zext}, 16-bit compares of widened values ${tot.cmp16}, 16-bit stack-operand ops ${tot.tosop}`);
console.log('\nfunction                          module             sext  zext  cmp16  tosop');
for (const r of per.sort((a, b) => b.score - a.score).slice(0, 14)) console.log(r.fn.padEnd(33), r.mod.padEnd(18), String(r.sext).padStart(4), String(r.zext).padStart(5), String(r.cmp16).padStart(6), String(r.tosop).padStart(6));
