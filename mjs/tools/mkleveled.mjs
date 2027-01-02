// mkleveled.mjs -- builds tools/leveled.html, the level editor: one standalone page (no server, no network) with the level library (tools/leveled/level.cjs), the UI (tools/leveled/leveled.template.tpl) and the nine levels
// as they are in asm/levels/*.asm and, for level 1, in the block of asm/mapAsm.asm between "; ---- begin include e1m1.s" and "; ---- end include". Open the page in a browser; "Open .asm..." loads any other level file.
//   node mjs/tools/mkleveled.mjs
import { readFileSync, writeFileSync, readdirSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
const HERE = dirname(fileURLToPath(import.meta.url)), MJS = join(HERE, '..');
const lf = s => s.split('\r').join('');
export const levels = [];
{ const m = lf(readFileSync(join(MJS, 'asm/mapAsm.asm'), 'utf8')), i = m.indexOf('!segment MAPDATA'), j = m.indexOf('; ---- end include'); if (i < 0 || j < i) throw new Error('level 1 block not found in mapAsm.asm'); levels.push({ key: 'e1m1', title: 'Level 1 (the block in asm/mapAsm.asm)', text: m.slice(i, j) }); }
for (const f of readdirSync(join(MJS, 'asm/levels')).filter(x => /^e1m\d\.asm$/.test(x)).sort()) { const n = f.slice(3, 4); levels.push({ key: f.slice(0, -4), title: n === '0' ? 'Test level: windows (e1m0)' : `Level ${n} (${f})`, text: lf(readFileSync(join(MJS, 'asm/levels', f), 'utf8')) }); }
levels.sort((a, b) => a.key.localeCompare(b.key));
// (text inside a script element: no closing tag, and the two line separators JSON leaves alone)
const safe = s => s.split('</script').join('<\\/script').split('\u2028').join('\\u2028').split('\u2029').join('\\u2029');
let html = readFileSync(join(HERE, 'leveled/leveled.template.tpl'), 'utf8');
html = html.replace('/*__LEVELLIB__*/', () => safe(readFileSync(join(HERE, 'leveled/level.cjs'), 'utf8'))).replace('/*__EMBEDDED__*/[]', () => safe(JSON.stringify(levels)));
writeFileSync(join(HERE, 'leveled.html'), html);
console.log(`tools/leveled.html: ${levels.length} levels, ${(html.length / 1024).toFixed(0)} KB`);
