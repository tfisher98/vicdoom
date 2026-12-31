// mklbl.mjs <out.lbl> -- the VICE monitor label file of the build (load it with `load_labels` or -moncommands): the linker's address symbols (build/img/syms.json, those named in addrs.json) and the labels of the object routines
// that live in bank 1 (generators/charhalf.mjs hrObjImage). The mirrored block ($2400-$2fff) is in both banks at the same addresses, so one label serves both.
import { readFileSync, writeFileSync } from 'fs';
import { hrObjImage } from '../generators/charhalf.mjs';
const out = process.argv[2] ?? 'doom128.lbl';
const S = JSON.parse(readFileSync('mjs/build/img/syms.json', 'utf8'));
const AD = new Set(JSON.parse(readFileSync('mjs/build/img/addrs.json', 'utf8')));      // the names that are addresses: not the constants (BV_W, MMU_CFG_RAM0 ...), which VICE would read as addresses too
const lines = [];
for (const [n, a] of Object.entries(S)) if (AD.has(n) && a < 0x10000 && a >= 0 && !/^__/.test(n) && !/_L[0-9A-F]{4}$/.test(n)) lines.push(`al C:${a.toString(16).padStart(4, '0')} .${n}`);
for (const [n, v] of hrObjImage().labels) if (/^cq(ob|ot|of)\d+$/.test(n)) lines.push(`al C:${(typeof v === 'object' ? v.v : v).toString(16).padStart(4, '0')} .${n}`);
writeFileSync(out, lines.join('\n') + '\n'); console.log(lines.length, 'labels ->', out);
