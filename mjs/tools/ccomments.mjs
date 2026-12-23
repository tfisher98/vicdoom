// ccomments.mjs -- put the C file's COMMENTS back into cc65's assembly output.
//
// `cc65 --add-source` writes each C statement above the code it became (";", "; text", ";") but drops every comment of the C file. This walks the .s
// and the .c together: each emitted statement is matched to the next C line with the same text (comments stripped, whitespace squeezed), and the
// comment lines directly above that C line (above the signature, for a function's "{"), plus a trailing `// ...`, are written into the asm as `;; ...` lines.
// A statement that cannot be found (a macro-expanded one, say) is left as it was; the matched/total counts are printed.
//
//   node mjs/tools/ccomments.mjs <in.c> <in.s> <out.s>
import { readFileSync, writeFileSync } from 'fs';

const stripComments = (line, st) => {           // -> { code, trail, inBlock } ; st.block carries /* */ across lines
  let code = '', trail = '', i = 0, q = null;
  while (i < line.length) {
    const c = line[i];
    if (st.block) { const e = line.indexOf('*/', i); if (e < 0) { trail += line.slice(i); i = line.length; } else { trail += line.slice(i, e); i = e + 2; st.block = false; } continue; }
    if (q) { code += c; if (c === '\\') { code += line[i + 1] ?? ''; i++; } else if (c === q) q = null; i++; continue; }
    if (c === '"' || c === "'") { q = c; code += c; i++; continue; }
    if (c === '/' && line[i + 1] === '/') { trail += line.slice(i + 2); break; }
    if (c === '/' && line[i + 1] === '*') { st.block = true; i += 2; continue; }
    code += c; i++;
  }
  return { code: code.replace(/\s+/g, ' ').trim(), trail: trail.trim() };
};

export function reintegrate(cPath, sPath) {
  const cl = readFileSync(cPath, 'latin1').split(/\r?\n/);
  const st = { block: false };
  const info = cl.map(t => { const wasBlock = st.block; const r = stripComments(t, st); return { ...r, comment: r.code === '' && (r.trail !== '' || wasBlock), blank: r.code === '' && r.trail === '' && !wasBlock }; });
  const above = j => {            // the contiguous comment-only lines above line j (a blank line ends the run)
    const out = [];
    for (let k = j - 1; k >= 0 && info[k].comment; k--) out.unshift(info[k].trail);
    return out;
  };
  const sl = readFileSync(sPath, 'latin1').split(/\r?\n/);
  const out = []; let ptr = 0, matched = 0, total = 0;
  const used = new Set();
  for (let i = 0; i < sl.length; i++) {
    const hd = /^; [A-Za-z_][^;(]* ([A-Za-z_][A-Za-z0-9_]*) \(.*\)$/.exec(sl[i]);
    if (hd && sl[i - 1] && /^; -+$/.test(sl[i - 1])) {                          // `; void __near__ __fastcall__ name (args)` between two dashed lines
      const BS = String.fromCharCode(92), nameRe = new RegExp(BS + 'b' + hd[1] + ' ?' + BS + '(');
      for (let k = 0; k < cl.length; k++) { const c = info[k].code; if (nameRe.test(c) && !c.endsWith(';')) { let n = k + 1; while (n < cl.length && info[n].code === '') n++; if (c.endsWith('{') || info[n]?.code === '{' || info[n]?.code.startsWith('{')) { ptr = k; break; } } }
    }
    const m = /^; (.+)$/.exec(sl[i]);
    if (m && sl[i - 1] === ';' && i + 1 < sl.length && sl[i + 1] === ';') {
      total++;
      const want = m[1].replace(/\s+/g, ' ').trim();
      let j = -1;
      const lim = /^[{}]$|^(else|do)\b/.test(want) ? Math.min(cl.length, ptr + 25) : cl.length;      // a brace may only be a little ahead: a far one is the wrong one
      for (let k = ptr; k < lim; k++) if (info[k].code === want && !used.has(k)) { j = k; break; }
      if (j < 0 && lim === cl.length) for (let k = ptr; k < cl.length; k++) if (info[k].code !== '' && info[k].code.startsWith(want) && !used.has(k)) { j = k; break; }   // a longer statement cc65 split
      if (j >= 0) {
        matched++; used.add(j); ptr = j + 1;
        let first = j;
        if (want === '{') { let k = j - 1; while (k >= 0 && info[k].blank) k--; if (k >= 0 && !info[k].comment) first = k; }   // the signature line: its comments are the function's
        const pre = above(first).filter(t => !used.has('c' + t + first));
        const lines = pre.map(t => `;; ${t}`);
        // a statement's own trailing comment goes on the same triple
        const tr = info[j].trail !== '' && info[j].code !== '' ? info[j].trail : null;
        if (lines.length || tr) {
          // emit before the opening ";" of the triple (already pushed): pop it, add the comments, push it back
          const open = out.pop();
          for (const l of lines) out.push(l);
          out.push(open);
        }
        out.push(sl[i]);
        if (tr) out.push(`;   // ${tr}`);
        continue;
      }
    }
    out.push(sl[i]);
  }
  return { text: out.join('\n'), matched, total };
}

if (process.argv[1]?.endsWith('ccomments.mjs')) {
  const [c, s, o] = process.argv.slice(2);
  const r = reintegrate(c, s); writeFileSync(o, r.text);
  console.log(`${c}: ${r.matched}/${r.total} statements matched`);
}
