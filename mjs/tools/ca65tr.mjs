// ca65tr.mjs -- ca65 / cc65-output assembly  ->  the mjs assembler's dialect (tools/asm.mjs), one asm/<module>.asm per module.
//
// WHAT IT DOES (and nothing cleverer):
//   * keeps every comment and blank line where it was; cc65's three-line C comments (";", "; text", ";") become one "; text" line
//   * instructions: lower-cased, operands passed through (the new assembler reads ca65's expression grammar)
//   * labels become FLAT names: `.proc _f` -> label `_f`, its inner label `L0003` -> `_f_L0003`, `@loop` after label `foo` -> `foo_loop`, the
//     unnamed `:` labels -> `<mod>_u<N>` (references `:-` `:+` `:--` resolved here). A file-scope name that is not exported and that another
//     module defines too gets a `<mod>__` prefix. Exported names are never renamed.
//   * `.macro` definitions are expanded at their call sites; `.if` with a constant (0, 1, .version=N) picks its branch; `.include` is inlined
//   * `.segment "X"` -> `!segment X` (the linker splits the file there); .byte/.word/.res -> !byte/!word/!res; `a := expr` -> `a = expr`
//   * `.import/.export/.importzp/.exportzp/.globalzp/.global` are bookkeeping only (the exports are listed in the header comment)
//   * ignored: .fopt .setcpu .smart .autoimport .case .debuginfo .macpack .feature .forceimport .pc02 .segment-attributes
//
//   node mjs/tools/ca65tr.mjs <outdir> <module>=<file> ...      (a module may list several files: <module>=a.s+b.s is NOT supported; one file each)
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'fs';
import { join, dirname, basename } from 'path';

const IGN = new Set(['.fopt', '.setcpu', '.smart', '.autoimport', '.case', '.debuginfo', '.macpack', '.feature', '.forceimport', '.pc02', '.p02', '.p816', '.listbytes', '.list', '.org']);
const VERSION = 0x2d3;       // ca65 2.13.3: 2*256 + 13*16 + 3 (cc65 2.13.3 is what built the original)

// ---------- physical line -> parts ----------
const splitComment = line => {
  let q = null;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) { if (c === '\\') i++; else if (c === q) q = null; continue; }
    if (c === '"') q = '"';
    else if (c === "'" && /^'(\\.|[^'])'/.test(line.slice(i))) i += line.slice(i).match(/^'(\\.|[^'])'/)[0].length - 1;
    else if (c === ';') return [line.slice(0, i), line.slice(i + 1)];
  }
  return [line, null];
};
const splitArgs = s => {
  const out = []; let d = 0, q = null, cur = '';
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) { cur += c; if (c === '\\') cur += s[++i]; else if (c === q) q = null; continue; }
    if (c === '"') { q = '"'; cur += c; continue; }
    if (c === "'" && /^'(\\.|[^'])'/.test(s.slice(i))) { const lit = s.slice(i).match(/^'(\\.|[^'])'/)[0]; cur += lit; i += lit.length - 1; continue; }
    if (c === '(') d++; if (c === ')') d--;
    if (c === ',' && d === 0) { out.push(cur.trim()); cur = ''; continue; }
    cur += c;
  }
  if (cur.trim() !== '' || out.length) out.push(cur.trim());
  return out;
};

// ---------- stage 1: logical lines (includes, conditionals, macros expanded) ----------
// item: { k: 'blank'|'comment'|'label'|'unnamed'|'equ'|'dir'|'insn'|'proc'|'endproc'|'segment', ... , c: trailing comment }
function readItems(file, ctx, out = []) {
  const lines = readFileSync(file, 'latin1').split(/\r?\n/);
  const cond = [];          // stack of { active, taken, parent }
  const active = () => cond.every(c => c.active);
  const macros = ctx.macros;
  let defining = null;
  const evalCond = e => {
    e = e.trim();
    let m;
    if (/^[01]$/.test(e)) return e === '1';
    if ((m = /^\.version\s*=\s*(\d+)$/i.exec(e))) return VERSION === +m[1];
    if ((m = /^\.defined\s*\(\s*(\w+)\s*\)$/i.exec(e))) return ctx.defined.has(m[1]);
    throw new Error(`${file}: cannot evaluate .if ${e}`);
  };
  const handle = (raw, where) => {
    let [code, comment] = splitComment(raw);
    const trimmed = code.trim();
    if (defining) {
      if (/^\.endmacro\b/i.test(trimmed)) { macros.set(defining.name, defining); defining = null; return; }
      defining.body.push(raw); return;
    }
    // conditionals first: they apply to everything, even unreadable lines
    let m;
    if ((m = /^\.(if|ifdef|ifndef|ifnblank)\b\s*(.*)$/i.exec(trimmed))) {
      const parent = active(); let v = false;
      if (parent) { const k = m[1].toLowerCase(); v = k === 'if' ? evalCond(m[2]) : k === 'ifdef' ? ctx.defined.has(m[2].trim()) : k === 'ifndef' ? !ctx.defined.has(m[2].trim()) : m[2].trim() !== ''; }
      cond.push({ active: parent && v, taken: v, parent }); return;
    }
    if (/^\.else\b/i.test(trimmed)) { const c = cond.at(-1); c.active = c.parent && !c.taken; c.taken = true; return; }
    if (/^\.endif\b/i.test(trimmed)) { cond.pop(); return; }
    if (!active()) return;
    if ((m = /^\.macro\s+(\w+)\s*(.*)$/i.exec(trimmed))) { defining = { name: m[1], params: splitArgs(m[2]).filter(Boolean), body: [] }; return; }
    if ((m = /^\.include\s+"([^"]+)"/i.exec(trimmed))) {
      const want = m[1], cands = [join(dirname(file), want), join(dirname(file), want.toLowerCase()), ...ctx.inc.map(d => join(d, want)), ...ctx.inc.map(d => join(d, want.toLowerCase())), want];
      const found = cands.find(existsSync); if (!found) throw new Error(`${file}: cannot find include "${want}"`);
      out.push({ k: 'include', file: found, c: comment });
      readItems(found, ctx, out); out.push({ k: 'endinclude' }); return;
    }
    if (trimmed === '') { out.push(comment === null ? { k: 'blank' } : { k: 'comment', c: comment }); return; }
    // labels (any number) at the start
    let rest = trimmed, lab;
    for (;;) {
      if ((lab = /^(@?[A-Za-z_][A-Za-z0-9_]*):(?!=)\s*(.*)$/.exec(rest))) { out.push({ k: 'label', name: lab[1] }); rest = lab[2]; if (rest === '') { if (comment !== null) out.push({ k: 'comment', c: comment, same: true }); return; } continue; }
      if ((lab = /^:(?![=\-+])\s*(.*)$/.exec(rest))) { out.push({ k: 'unnamed' }); rest = lab[1]; if (rest === '') { if (comment !== null) out.push({ k: 'comment', c: comment, same: true }); return; } continue; }
      break;
    }
    const first = /^(\.?[A-Za-z_][A-Za-z0-9_]*)\s*(.*)$/.exec(rest);
    if (!first) throw new Error(`${where}: cannot parse "${rest}"`);
    let word = first[1], args = first[2];
    // equates: name := expr / name = expr   (also after .exportzp / .export / .globalzp)
    let ex;
    if ((ex = /^(?:\.(?:exportzp|export|globalzp|global)\s+)?([A-Za-z_@][A-Za-z0-9_@]*)\s*:?=\s*(.+)$/.exec(rest)) && !/^\.(?:byte|word|res)\b/i.test(word)) {
      const exported = /^\.(exportzp|export|globalzp|global)\b/i.test(rest);
      out.push({ k: 'equ', name: ex[1], expr: ex[2].trim(), exported, c: comment }); return;
    }
    const lw = word.toLowerCase();
    if (lw[0] === '.') {
      if (IGN.has(lw)) return;
      if (lw === '.proc') { const pm = /^([A-Za-z_@][A-Za-z0-9_@]*)\s*(?::\s*\w+)?\s*$/.exec(args); if (!pm) throw new Error(`${where}: bad .proc ${args}`); out.push({ k: 'proc', name: pm[1], c: comment }); return; }
      if (lw === '.endproc') { out.push({ k: 'endproc', c: comment }); return; }
      if (lw === '.segment') { out.push({ k: 'segment', name: /"([^"]+)"/.exec(args)[1], c: comment }); return; }
      if (['.import', '.importzp', '.export', '.exportzp', '.global', '.globalzp'].includes(lw)) { out.push({ k: 'sym', dir: lw, names: splitArgs(args), c: comment }); return; }
      if (['.byte', '.word', '.addr', '.res', '.dbyt', '.align'].includes(lw)) { out.push({ k: 'dir', dir: lw, args, c: comment }); return; }
      throw new Error(`${where}: unsupported directive ${word} ${args}`);
    }
    if (macros.has(word)) {
      const mac = macros.get(word), actual = splitArgs(args);
      for (const bl of mac.body) {
        let t = bl;
        mac.params.forEach((p, i) => { t = t.replace(new RegExp(`(?<![A-Za-z0-9_@.])${p}(?![A-Za-z0-9_@])`, 'g'), () => actual[i] ?? ''); });
        handle(t, `${where} (macro ${word})`);
      }
      return;
    }
    out.push({ k: 'insn', mn: lw, op: args.trim(), c: comment });
  };
  lines.forEach((l, i) => handle(l, `${basename(file)}:${i + 1}`));
  if (cond.length) throw new Error(`${file}: unterminated .if`);
  return out;
}

// ---------- stage 2: scopes and flat names ----------
// Pass over items: scope path, definitions. Returns defs: Map<scopeKey, Map<name, flat>>, with items annotated (item.scope = key).
const ID = /(?<![A-Za-z0-9_@.$%'"])(::)?(@?[A-Za-z_][A-Za-z0-9_]*)((?:::[A-Za-z_][A-Za-z0-9_]*)*)/g;

function resolveModule(mod, items, global) {
  const defs = new Map([['', new Map()]]);          // scope key ('' = file, 'a/b' nested) -> name -> flat
  const flatOfScope = new Map([['', '']]);
  let path = [], lastGlobal = '', unnamed = 0, cheapOwner = '';
  const key = p => p.join('/');
  const def = (name, scopeKey) => {
    const m = defs.get(scopeKey) ?? defs.set(scopeKey, new Map()).get(scopeKey);
    return m;
  };
  const flatName = (scopeKey, name) => scopeKey === '' ? name : `${flatOfScope.get(scopeKey)}_${name.replace(/^@/, '')}`;
  // pass 1: definitions
  for (const it of items) {
    it.scope = key(path);
    if (it.k === 'proc') {
      const m = def(it.name, key(path)); const fl = flatName(key(path), it.name);
      m.set(it.name, fl); path.push(it.name); flatOfScope.set(key(path), fl); lastGlobal = ''; it.flat = fl; it.scopeAfter = key(path);
    } else if (it.k === 'endproc') { path.pop(); lastGlobal = ''; it.scope = key(path); }
    else if (it.k === 'label') {
      if (it.name[0] === '@') { it.flat = `${flatOfScope.get(key(path)) || mod}_${lastGlobal || 'top'}_${it.name.slice(1)}`; def(it.name, key(path)).set(it.name + '#' + (it.cheapId = `${lastGlobal}`), it.flat); }
      else { lastGlobal = it.name; const fl = flatName(key(path), it.name); def(it.name, key(path)).set(it.name, fl); it.flat = fl; }
    } else if (it.k === 'equ') { const fl = flatName(key(path), it.name); def(it.name, key(path)).set(it.name, fl); it.flat = fl; }
    else if (it.k === 'unnamed') { it.n = ++unnamed; it.flat = `${mod}_u${it.n}`; }
  }
  return { defs, flatOfScope };
}

// ---------- everything: translate a set of modules ----------
export function translate(modules, { inc = [], defined = [] } = {}) {
  const ctxFor = () => ({ macros: new Map(), inc, defined: new Set(defined) });
  const mods = modules.map(({ name, file, desc }) => ({ name, file, desc, items: readItems(file, ctxFor()) }));
  // exported names and file-scope definitions, to find clashes
  const exported = new Set(), rootDefs = new Map();      // flat root name -> [module names]
  for (const m of mods) {
    m.exp = new Set();      // this module's own exports: a name another module also defines is prefixed only in the modules that do NOT export it
    for (const it of m.items) if (it.k === 'sym' && /export|global/.test(it.dir)) it.names.forEach(n => m.exp.add(n.replace(/\s*:?=.*$/, '')));
    for (const it of m.items) if (it.k === 'equ' && it.exported) m.exp.add(it.name);
    for (const n of m.exp) exported.add(n);
  }
  for (const m of mods) {
    m.res = resolveModule(m.name, m.items, null);
    const cur = new Set();
    let depth = 0;
    for (const it of m.items) {
      if (it.k === 'proc') depth++; else if (it.k === 'endproc') depth--;
      const rootLevel = depth === 0 && (it.k === 'label' || it.k === 'equ' || it.k === 'proc') && !(it.k === 'label' && it.name[0] === '@');
      const n = it.k === 'proc' ? it.name : it.name;
      if (rootLevel && !cur.has(n)) { cur.add(n); (rootDefs.get(n) ?? rootDefs.set(n, []).get(n)).push(m.name); }
    }
  }
  const clash = new Set([...rootDefs].filter(([n, ms]) => ms.length > 1).map(([n]) => n));
  const outputs = [];
  for (const m of mods) {
    const { defs, flatOfScope } = m.res;
    const prefixed = n => clash.has(n) && !m.exp.has(n);
    // apply the clash prefix to root-level flat names (and so, since inner names build on the scope's flat name, to everything inside a prefixed proc)
    for (const [sk, mp] of defs) for (const [n, fl] of mp) if (sk === '' && prefixed(n)) mp.set(n, `${m.name}__${n}`);
    for (const [sk, fl] of flatOfScope) if (sk !== '') { const top = sk.split('/')[0]; if (prefixed(top) && fl.startsWith(top)) flatOfScope.set(sk, `${m.name}__${fl}`); }
    // recompute inner flat names from the (possibly prefixed) scope names
    const fix = new Map();
    let path = [], lastGlobal = '', unnamedSeq = [];
    const rootFlat = n => defs.get('').get(n) ?? n;
    // simplest consistent way: re-derive every definition's flat name in order
    const flat = new Map();     // scopeKey|name -> flat
    const reg = (sk, n, fl) => flat.set(sk + '|' + n, fl);
    path = []; lastGlobal = ''; const unnamedList = [];
    for (const it of m.items) {
      const sk = path.join('/');
      const scopeFlat = sk === '' ? '' : flat.get(path.slice(0, -1).join('/') + '|' + path.at(-1));
      if (it.k === 'proc') { const fl = sk === '' ? (prefixed(it.name) ? `${m.name}__${it.name}` : it.name) : `${scopeFlat}_${it.name}`; reg(sk, it.name, fl); it.flat = fl; path.push(it.name); lastGlobal = ''; }
      else if (it.k === 'endproc') { path.pop(); lastGlobal = ''; }
      else if (it.k === 'label') {
        if (it.name[0] === '@') { const fl = `${sk === '' ? m.name : scopeFlat}_${lastGlobal || 'top'}_${it.name.slice(1)}`; reg(sk, it.name + '#' + lastGlobal, fl); it.flat = fl; }
        else { lastGlobal = it.name; const fl = sk === '' ? (prefixed(it.name) ? `${m.name}__${it.name}` : it.name) : `${scopeFlat}_${it.name}`; reg(sk, it.name, fl); it.flat = fl; }
      } else if (it.k === 'equ') { const fl = sk === '' ? (prefixed(it.name) ? `${m.name}__${it.name}` : it.name) : `${scopeFlat}_${it.name}`; reg(sk, it.name, fl); it.flat = fl; }
      else if (it.k === 'unnamed') { it.flat = `${m.name}_u${it.n}`; unnamedList.push(it); }
    }
    // reference resolution
    const lookup = (sk, id, lastG) => {
      if (id[0] === '@') { for (let p = sk.split('/'); ; p.pop()) { const f = flat.get(p.join('/') + '|' + id + '#' + lastG); if (f) return f; if (!p.length) break; } return null; }
      for (let p = sk === '' ? [] : sk.split('/'); ; p.pop()) { const f = flat.get(p.join('/') + '|' + id); if (f) return f; if (!p.length) break; }
      return null;
    };
    const lookupPath = (sk, first, rest, absolute) => {
      // first::a::b
      let base = absolute ? '' : null;
      const segs = [first, ...rest];
      if (!absolute) {
        // find the scope in which `first` is defined, searching outward
        for (let p = sk === '' ? [] : sk.split('/'); ; p.pop()) { if (flat.has(p.join('/') + '|' + first)) { base = p.join('/'); break; } if (!p.length) break; }
        if (base === null) return null;
      }
      let scope = base;
      for (let i = 0; i < segs.length - 1; i++) scope = scope === '' ? segs[i] : `${scope}/${segs[i]}`;
      return flat.get(scope + '|' + segs.at(-1)) ?? null;
    };
    const isUnnamedRef = s => /^:[-+]+$/.test(s);
    const translateOperand = (op, it, lastG) => {
      if (op === '') return op;
      // unnamed references
      op = op.replace(/(?<![A-Za-z0-9_])(:[-+]+)/g, (_, ref) => {
        const n = ref.length - 1, dir = ref[1];
        const idx = m.items.indexOf(it);
        // find nth unnamed label before/after this item
        if (dir === '-') { let c = 0; for (let i = idx; i >= 0; i--) if (m.items[i].k === 'unnamed' && i !== idx) { if (++c === n) return m.items[i].flat; } }
        else { let c = 0; for (let i = idx; i < m.items.length; i++) if (m.items[i].k === 'unnamed' && i !== idx) { if (++c === n) return m.items[i].flat; } }
        throw new Error(`${m.name}: unresolved unnamed label reference ${ref}`);
      });
      return op.replace(ID, (all, abs, id, tail) => {
        if (/^(a|x|y)$/i.test(id) && !tail) return all;
        if (id.startsWith('.')) return all;
        if (tail) { const rest = tail.split('::').filter(Boolean); const f = lookupPath(it.scope, id, rest, !!abs); return f ?? all; }
        const f = lookup(it.scope, id, lastG);
        return f ?? (abs ? id : all);
      });
    };
    // render
    const outl = [];
    const cm = c => (c === null || c === undefined ? '' : `\t;${c}`);
    const hdr = [`; ${m.name}  (${m.desc ?? `translated from ${basename(m.file)} by ca65tr.mjs`})`];
    let lastG = '', first = true, pendingSeg = null;
    // cc65 comment compaction: ";" , "; text" , ";"  ->  "; text"
    for (const it of m.items) {
      if (it.k === 'proc') lastG = '';
      if (it.k === 'label' && it.name[0] !== '@') lastG = it.name;
      if (it.k === 'endproc') lastG = '';
      switch (it.k) {
        case 'blank': outl.push(''); break;
        case 'comment': if (it.same && outl.length && !outl.at(-1).includes(';')) outl[outl.length - 1] += `\t;${it.c}`; else outl.push(`;${it.c}`); break;
        case 'include': outl.push(`; ---- begin include ${basename(it.file)}`); break;
        case 'endinclude': outl.push(`; ---- end include`); break;
        case 'segment': outl.push(`!segment ${it.name}${cm(it.c)}`); break;
        case 'proc': outl.push(`${it.flat}:${cm(it.c)}\t; .proc ${it.name}`); break;
        case 'endproc': outl.push(`\t\t\t; .endproc${cm(it.c)}`); break;
        case 'label': outl.push(`${it.flat}:`); break;
        case 'unnamed': outl.push(`${it.flat}:`); break;
        case 'equ': outl.push(`${it.flat} = ${translateOperand(it.expr, it, lastG)}${cm(it.c)}`); break;
        case 'sym': break;
        case 'dir': {
          const args = it.args.trim();
          if (it.dir === '.byte') outl.push(`\t!byte ${splitArgs(args).map(a => translateOperand(a, it, lastG)).join(', ')}${cm(it.c)}`);
          else if (it.dir === '.word' || it.dir === '.addr') outl.push(`\t!word ${splitArgs(args).map(a => translateOperand(a, it, lastG)).join(', ')}${cm(it.c)}`);
          else if (it.dir === '.res') { const ra = splitArgs(args); outl.push(ra.length > 1 ? `\t!fill ${ra[0]}, ${translateOperand(ra[1], it, lastG)}${cm(it.c)}` : `\t!res ${args}${cm(it.c)}`); }
          else if (it.dir === '.align') outl.push(`\t!align ${args}${cm(it.c)}`);
          else throw new Error(`${m.name}: ${it.dir}`);
          break;
        }
        case 'insn': outl.push(`\t${it.mn}${it.op === '' ? '' : ' ' + translateOperand(it.op, it, lastG)}${cm(it.c)}`); break;
      }
    }
    // the cc65 C-comment compaction
    const compact = [];
    for (let i = 0; i < outl.length; i++) {
      if (outl[i] === ';' && /^; ?\S/.test(outl[i + 1] ?? '') && outl[i + 2] === ';') { compact.push(outl[i + 1]); i += 2; continue; }
      compact.push(outl[i]);
    }
    const exp = [...new Set(m.items.filter(i => i.k === 'sym' && /export|global/.test(i.dir)).flatMap(i => i.names))];
    const imp = [...new Set(m.items.filter(i => i.k === 'sym' && /import/.test(i.dir)).flatMap(i => i.names))];
    outputs.push({ name: m.name, text: [...hdr, `; exports: ${exp.join(' ') || '(none)'}`, `; imports: ${imp.join(' ') || '(none)'}`, '', ...compact].join('\n') + '\n', exports: exp, imports: imp });
  }
  return outputs;
}

if (process.argv[1]?.endsWith('ca65tr.mjs')) {
  const [outdir, ...specs] = process.argv.slice(2);
  mkdirSync(outdir, { recursive: true });
  const outs = translate(specs.map(s => { const [name, file] = s.split('='); return { name, file }; }), { inc: ['src', 'src/textures', 'src/levels', '.'] });
  for (const o of outs) { writeFileSync(join(outdir, o.name + '.asm'), o.text); console.log(`${o.name}: ${o.text.split('\n').length} lines`); }
}
