// translate-all.mjs: (re)generate mjs/asm/*.asm from the original sources. Run once per port step; after a module is hand-edited, drop it from this list.
//   cc65 -S output comes first: mjs/gen/<mod>.s (see gen-cc65.sh)
import { translate } from './tools/ca65tr.mjs';
import { writeFileSync, mkdirSync } from 'fs';
const S = 'src/', G = 'mjs/gen/';
const MODS = [
  ['zeropage', S + 'zeropage.s'], ['core_system', S + 'core_system.s'], ['core_system_c', G + 'core_system_c.s'], ['core_math', S + 'core_math.s'],
  ['display_screen', S + 'display_screen.s'], ['display_screen_c', G + 'display_screen_c.s'], ['display_geometry', G + 'display_geometry.s'],
  ['vicdoom', G + 'vicdoom.s'], ['menu', G + 'menu.s'], ['automap', G + 'automap.s'], ['p_enemy', G + 'p_enemy.s'], ['summary', G + 'summary.s'],
  ['cheatsAsm', S + 'cheatsAsm.s'], ['utilAsm_c128', S + 'utilAsm_c128.s'], ['enemy', S + 'enemy.s'], ['m_random', S + 'm_random.s'],
  ['doomlogo', S + 'doomlogo.s'], ['drawLine', S + 'drawLine.s'], ['doomfont', S + 'doomfont.s'], ['textures', S + 'textures/textures.s'],
  ['dpsounds', S + 'dpsounds.s'], ['playSound_c128', S + 'playsound_c128.s'], ['drawColumnAsm_c128', S + 'drawColumnAsm_c128.s'], ['mapAsm', S + 'mapAsm.s'],
];
const only = process.argv.slice(2);
const outs = translate(MODS.map(([name, file]) => ({ name, file })), { inc: ['src', 'src/textures', 'src/levels', '.'] });
mkdirSync('mjs/asm', { recursive: true });
for (const o of outs) if (!only.length || only.includes(o.name)) { writeFileSync(`mjs/asm/${o.name}.asm`, o.text); console.log(`${o.name.padEnd(20)} ${String(o.text.split('\n').length).padStart(6)} lines`); }
