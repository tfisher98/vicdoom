// cqlib.mjs -- helpers shared by the CHARQUAD test tools: a module's asm lines with `!gen` expanded and `!segment` dropped (what link.mjs's readModule does, minus the segments)
import { readFileSync } from 'fs';
import { generate } from '../generators/index.mjs';
export const moduleLines = file => {
  const out = [];
  for (const text of readFileSync(file, 'latin1').split(/\r?\n/)) {
    const t = text.trim(), gm = /^!gen\s+(\w+)/.exec(t);
    if (gm) out.push(...generate(gm[1])); else if (!/^!segment\b/.test(t)) out.push(text);
  }
  return out;
};
