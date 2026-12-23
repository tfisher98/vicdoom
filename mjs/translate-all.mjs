// translate-all.mjs: (re)generate mjs/asm/*.asm from the original sources. Run once per port step; after a module is hand-edited, drop it from this list.
//   hand-written .s files are translated as they are; the C modules go through cc65 once (gen-cc65.sh -> mjs/gen/<mod>.s) and then ccomments.mjs
//   (-> mjs/gen-c/<mod>.s) puts the C file's comments back before ca65tr.mjs translates the result.
import './tools/porting-guard.mjs';
import { translate } from './tools/ca65tr.mjs';
import { writeFileSync, mkdirSync } from 'fs';
const S = 'src/', G = 'mjs/gen-c/';
const C = n => ({ name: n, file: G + n + '.s', desc: `compiled from src/${n}.c by cc65 2.13.3 -O -Cl --add-source, the C comments put back by ccomments.mjs, translated by ca65tr.mjs` });
const A = (n, f) => ({ name: n, file: S + f });
const MODS = [
  A('zeropage', 'zeropage.s'), A('core_system', 'core_system.s'), C('core_system_c'), A('core_math', 'core_math.s'),
  A('display_screen', 'display_screen.s'), C('display_screen_c'), C('display_geometry'),
  C('vicdoom'), C('menu'), C('automap'), C('p_enemy'), C('summary'),
  A('cheatsAsm', 'cheatsAsm.s'), A('utilAsm_c128', 'utilAsm_c128.s'), A('enemy', 'enemy.s'), A('m_random', 'm_random.s'),
  A('doomlogo', 'doomlogo.s'), A('drawLine', 'drawLine.s'), A('doomfont', 'doomfont.s'), A('textures', 'textures/textures.s'),
  A('dpsounds', 'dpsounds.s'), A('playSound_c128', 'playsound_c128.s'), A('drawColumnAsm_c128', 'drawColumnAsm_c128.s'), A('mapAsm', 'mapAsm.s'),
];
const only = process.argv.slice(2);
const outs = translate(MODS, { inc: ['src', 'src/textures', 'src/levels', '.'] });
mkdirSync('mjs/asm', { recursive: true });
import { readFileSync, existsSync } from 'fs';
const handEdited = f => existsSync(f) && /^; HAND-EDITED/.test(readFileSync(f, 'latin1'));
for (const o of outs) if ((!only.length || only.includes(o.name)) && handEdited(`mjs/asm/${o.name}.asm`)) console.log(`${o.name.padEnd(20)} HAND-EDITED: left alone`);
for (const o of outs) if ((!only.length || only.includes(o.name)) && !handEdited(`mjs/asm/${o.name}.asm`)) { writeFileSync(`mjs/asm/${o.name}.asm`, o.text); console.log(`${o.name.padEnd(20)} ${String(o.text.split('\n').length).padStart(6)} lines`); }
