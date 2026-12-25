// cqlib.mjs -- helpers shared by the CHARQUAD test tools: a module's asm lines with `!gen` expanded, `!segment` dropped and `!ifopt` evaluated for CHARQUAD=1
// (what link.mjs's readModule does, minus the segments)
import { readFileSync } from 'fs';
import { generate } from '../generators/index.mjs';
export const moduleLines = file => {
  const out = [], stack = [];
  for (const text of readFileSync(file, 'latin1').split(/\r?\n/)) {
    const t = text.trim();
    let om;
    if ((om = /^!ifopt\s+(\w+)=(\S+)/.exec(t))) { stack.push({ on: ({ CHARQUAD: '1' })[om[1]] === om[2] }); continue; }
    if (/^!else\b/.test(t)) { stack.at(-1).on = !stack.at(-1).on; continue; }
    if (/^!endif\b/.test(t)) { stack.pop(); continue; }
    if (!stack.every(x => x.on)) continue;
    const gm = /^!gen\s+(\w+)/.exec(t);
    if (gm) out.push(...generate(gm[1])); else if (!/^!segment\b/.test(t)) out.push(text);
  }
  return out;
};
