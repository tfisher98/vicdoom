// asm.mjs -- the 6502 assembler of the vicdoom128 port. Grown from lest-c64's asm6502.mjs (same ACME-flavoured statement syntax: `label:`,
// `name = expr`, `* = addr`, `!byte`, `!word`, `!fill`) for the one job that one could not do: reproduce what ca65 emitted, byte for byte.
//
// WHAT IS DIFFERENT FROM asm6502.mjs, and why:
//   * a real expression grammar (precedence, parentheses, * / % << >> & | ^, unary - ~ < >, .lobyte/.hibyte, 'c' characters) because the
//     cc65 output and the hand-written sources use `<(label-1)`, `#>(tab+8)`, `1<<3`.
//     PRECEDENCE IS CA65'S, NOT ACME'S: unary < and > bind like unary minus (`#<label+1` is (<label)+1). Parenthesise to be safe.
//   * ZERO PAGE vs ABSOLUTE the way ca65 decides it: a symbol DEFINED EARLIER IN THE STREAM whose value is < $100 gives the zp form; anything
//     else (a forward reference, an expression with one) gives the absolute form even if it later turns out to be small. The linker puts
//     the zero-page equates first, as ca65's .importzp did.
//   * branches never promote silently: an out-of-range `bxx` is an ERROR. The long forms are the explicit macros `jeq jne jcc jcs jmi jpl jvc jvs`
//     with cc65's longbranch.mac rule (short if the target is defined EARLIER IN THE SAME CHUNK and (pc+2)-target <= 127, else
//     `b!xx *+5 / jmp target`), because the compiler's output relies on exactly that choice.
//   * the illegal opcodes this source uses (lax, axs/sbx, sax, dcp, isc, slo, sre, rla, rra, anc, alr, arr, and the dop/top nops).
//   * `!res n` advances the pc and writes nothing (BSS, or the tail of a table the linker does not store); `!align n`; `!byte "text"`.
//   * `!chunk id` (emitted by the linker at each module-segment chunk) scopes the longbranch rule's "same segment" test.
//   * a `;` inside a string or a 'c' constant is not a comment.
//
// assemble(lines, opts) -> { mem, wrote, lo, hi, labels: Map, listing: [{at, len, src, bytes}], passes }
//   lines : an array of strings, or { text, src } where src names where the line came from (module:line), used in error messages
//   opts  : { origin }
export const OPS = (() => {
  const o = {};
  const add = (m, modes) => { o[m] = modes; };
  const std = (m, imm, zp, zpx, abs, absx, absy, indx, indy) => add(m, { imm, zp, zpx, abs, absx, absy, indx, indy });
  std('ora', 0x09, 0x05, 0x15, 0x0d, 0x1d, 0x19, 0x01, 0x11); std('and', 0x29, 0x25, 0x35, 0x2d, 0x3d, 0x39, 0x21, 0x31);
  std('eor', 0x49, 0x45, 0x55, 0x4d, 0x5d, 0x59, 0x41, 0x51); std('adc', 0x69, 0x65, 0x75, 0x6d, 0x7d, 0x79, 0x61, 0x71);
  std('lda', 0xa9, 0xa5, 0xb5, 0xad, 0xbd, 0xb9, 0xa1, 0xb1); std('cmp', 0xc9, 0xc5, 0xd5, 0xcd, 0xdd, 0xd9, 0xc1, 0xd1);
  std('sbc', 0xe9, 0xe5, 0xf5, 0xed, 0xfd, 0xf9, 0xe1, 0xf1);
  add('sta', { zp: 0x85, zpx: 0x95, abs: 0x8d, absx: 0x9d, absy: 0x99, indx: 0x81, indy: 0x91 });
  add('asl', { acc: 0x0a, zp: 0x06, zpx: 0x16, abs: 0x0e, absx: 0x1e }); add('lsr', { acc: 0x4a, zp: 0x46, zpx: 0x56, abs: 0x4e, absx: 0x5e });
  add('rol', { acc: 0x2a, zp: 0x26, zpx: 0x36, abs: 0x2e, absx: 0x3e }); add('ror', { acc: 0x6a, zp: 0x66, zpx: 0x76, abs: 0x6e, absx: 0x7e });
  add('inc', { zp: 0xe6, zpx: 0xf6, abs: 0xee, absx: 0xfe }); add('dec', { zp: 0xc6, zpx: 0xd6, abs: 0xce, absx: 0xde });
  add('ldx', { imm: 0xa2, zp: 0xa6, zpy: 0xb6, abs: 0xae, absy: 0xbe }); add('ldy', { imm: 0xa0, zp: 0xa4, zpx: 0xb4, abs: 0xac, absx: 0xbc });
  add('stx', { zp: 0x86, zpy: 0x96, abs: 0x8e }); add('sty', { zp: 0x84, zpx: 0x94, abs: 0x8c });
  add('cpx', { imm: 0xe0, zp: 0xe4, abs: 0xec }); add('cpy', { imm: 0xc0, zp: 0xc4, abs: 0xcc });
  add('bit', { zp: 0x24, abs: 0x2c }); add('jmp', { abs: 0x4c, ind: 0x6c }); add('jsr', { abs: 0x20 });
  for (const [m, op] of Object.entries({ bpl: 0x10, bmi: 0x30, bvc: 0x50, bvs: 0x70, bcc: 0x90, bcs: 0xb0, bne: 0xd0, beq: 0xf0 })) add(m, { rel: op });
  for (const [m, op] of Object.entries({ brk: 0x00, php: 0x08, clc: 0x18, plp: 0x28, sec: 0x38, rti: 0x40, pha: 0x48, cli: 0x58, rts: 0x60, pla: 0x68, sei: 0x78,
    dey: 0x88, txa: 0x8a, tya: 0x98, txs: 0x9a, tay: 0xa8, tax: 0xaa, clv: 0xb8, tsx: 0xba, iny: 0xc8, dex: 0xca, cld: 0xd8, inx: 0xe8, nop: 0xea, sed: 0xf8 })) add(m, { imp: op });
  // illegal ("6502X") opcodes
  add('lax', { imm: 0xab, zp: 0xa7, zpy: 0xb7, abs: 0xaf, absy: 0xbf, indx: 0xa3, indy: 0xb3 });
  add('sax', { zp: 0x87, zpy: 0x97, abs: 0x8f, indx: 0x83 });
  add('dcp', { zp: 0xc7, zpx: 0xd7, abs: 0xcf, absx: 0xdf, absy: 0xdb, indx: 0xc3, indy: 0xd3 });
  add('isc', { zp: 0xe7, zpx: 0xf7, abs: 0xef, absx: 0xff, absy: 0xfb, indx: 0xe3, indy: 0xf3 });
  add('slo', { zp: 0x07, zpx: 0x17, abs: 0x0f, absx: 0x1f, absy: 0x1b, indx: 0x03, indy: 0x13 });
  add('sre', { zp: 0x47, zpx: 0x57, abs: 0x4f, absx: 0x5f, absy: 0x5b, indx: 0x43, indy: 0x53 });
  add('rla', { zp: 0x27, zpx: 0x37, abs: 0x2f, absx: 0x3f, absy: 0x3b, indx: 0x23, indy: 0x33 });
  add('rra', { zp: 0x67, zpx: 0x77, abs: 0x6f, absx: 0x7f, absy: 0x7b, indx: 0x63, indy: 0x73 });
  add('anc', { imm: 0x0b }); add('alr', { imm: 0x4b }); add('arr', { imm: 0x6b }); add('axs', { imm: 0xcb }); add('sbx', { imm: 0xcb });
  add('dop', { imm: 0x80, zp: 0x04, zpx: 0x14 }); add('top', { abs: 0x0c, absx: 0x1c });
  return o;
})();
const BRANCH = new Set(['bpl', 'bmi', 'bvc', 'bvs', 'bcc', 'bcs', 'bne', 'beq']);
const INV = { bpl: 'bmi', bmi: 'bpl', bvc: 'bvs', bvs: 'bvc', bcc: 'bcs', bcs: 'bcc', bne: 'beq', beq: 'bne' };
const LONG = { jpl: 'bpl', jmi: 'bmi', jvc: 'bvc', jvs: 'bvs', jcc: 'bcc', jcs: 'bcs', jne: 'bne', jeq: 'beq' };
const SIZE = { imp: 1, acc: 1, imm: 2, zp: 2, zpx: 2, zpy: 2, indx: 2, indy: 2, rel: 2, abs: 3, absx: 3, absy: 3, ind: 3 };

class Undef extends Error { constructor(n) { super(`undefined symbol: ${n}`); this.sym = n; } }

// ---- expressions ----
// returns { v, fwd } : fwd = some symbol in it was not defined earlier in the stream (so a zero-page form is not allowed for it)
const tokenize = s => {
  const t = []; let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (c === ' ' || c === '\t') { i++; continue; }
    let m;
    if ((m = /^\$[0-9a-fA-F]+/.exec(s.slice(i)))) { t.push({ k: 'n', v: parseInt(m[0].slice(1), 16) }); i += m[0].length; continue; }
    if ((m = /^%[01]+/.exec(s.slice(i)))) { t.push({ k: 'n', v: parseInt(m[0].slice(1), 2) }); i += m[0].length; continue; }
    if ((m = /^[0-9]+/.exec(s.slice(i)))) { t.push({ k: 'n', v: parseInt(m[0], 10) }); i += m[0].length; continue; }
    if (c === "'") { const m2 = /^'(\\.|[^'])'/.exec(s.slice(i)); if (!m2) throw new Error(`bad character constant in ${s}`); t.push({ k: 'n', v: m2[1].length === 2 ? { n: 10, r: 13, t: 9, 0: 0 }[m2[1][1]] ?? PET(m2[1].charCodeAt(1)) : PET(m2[1].charCodeAt(0)) }); i += m2[0].length; continue; }
    if ((m = /^\.?[A-Za-z_@][A-Za-z0-9_@]*/.exec(s.slice(i)))) { t.push({ k: 'i', v: m[0] }); i += m[0].length; continue; }
    if (s.startsWith('<<', i) || s.startsWith('>>', i)) { t.push({ k: 'o', v: s.slice(i, i + 2) }); i += 2; continue; }
    if ('+-*/%&|^~<>()'.includes(c)) { t.push({ k: 'o', v: c }); i++; continue; }
    throw new Error(`bad character '${c}' in expression "${s}"`);
  }
  return t;
};
const cache = new Map();
const parseExpr = s => {
  let n = cache.get(s); if (n) return n;
  const t = tokenize(s); let p = 0;
  const peek = () => t[p], next = () => t[p++];
  const isOp = v => t[p]?.k === 'o' && t[p].v === v;
  const unary = () => {
    const x = peek();
    if (!x) throw new Error(`unexpected end of expression "${s}"`);
    if (x.k === 'o' && (x.v === '-' || x.v === '+' || x.v === '~' || x.v === '<' || x.v === '>' || x.v === '^')) { next(); return { op: 'u' + x.v, a: unary() }; }
    if (x.k === 'o' && x.v === '(') { next(); const e = add(); if (!isOp(')')) throw new Error(`missing ) in "${s}"`); next(); return e; }
    if (x.k === 'o' && x.v === '*') { next(); return { op: 'pc' }; }
    if (x.k === 'n') { next(); return { op: 'n', v: x.v }; }
    if (x.k === 'i') {
      next();
      if (/^\.(lobyte|hibyte|bankbyte)$/i.test(x.v) && isOp('(')) { next(); const e = add(); next(); return { op: x.v.toLowerCase() === '.lobyte' ? 'u<' : x.v.toLowerCase() === '.hibyte' ? 'u>' : 'u^', a: e }; }
      return { op: 's', v: x.v };
    }
    throw new Error(`unexpected '${x.v}' in expression "${s}"`);
  };
  const LV = { '|': 1, '+': 1, '-': 1, '*': 2, '/': 2, '%': 2, '&': 2, '^': 2, '<<': 2, '>>': 2 };
  // two binary levels: additive (| + -) over multiplicative (* / % & ^ << >>) over unary
  const mul = () => { let a = unary(); for (;;) { const x = peek(); if (x?.k === 'o' && LV[x.v] === 2) { next(); a = { op: x.v, a, b: unary() }; } else return a; } };
  const add = () => { let a = mul(); for (;;) { const x = peek(); if (x?.k === 'o' && LV[x.v] === 1) { next(); a = { op: x.v, a, b: mul() }; } else return a; } };
  const e = add(); if (p < t.length) throw new Error(`junk after expression "${s}"`);
  cache.set(s, e); return e;
};
const evalNode = (n, env) => {
  switch (n.op) {
    case 'n': return n.v;
    case 'pc': return env.pc;
    case 's': return env.sym(n.v);
    case 'u-': return -evalNode(n.a, env);
    case 'u+': return evalNode(n.a, env);
    case 'u~': return ~evalNode(n.a, env) & 0xffff;
    case 'u<': return evalNode(n.a, env) & 0xff;
    case 'u>': return (evalNode(n.a, env) >> 8) & 0xff;
    case 'u^': return (evalNode(n.a, env) >> 16) & 0xff;
  }
  const a = evalNode(n.a, env), b = evalNode(n.b, env);
  switch (n.op) {
    case '+': return a + b; case '-': return a - b; case '*': return a * b; case '/': return Math.trunc(a / b); case '%': return a % b;
    case '&': return a & b; case '|': return a | b; case '^': return a ^ b; case '<<': return a << b; case '>>': return a >> b;
  }
  throw new Error(`bad operator ${n.op}`);
};
export const evalExpr = (s, env) => evalNode(parseExpr(s), env);

// the comment-stripper: a ; inside "..." or '...' is data
const strip = line => {
  let q = null;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) { if (c === '\\') i++; else if (c === q) q = null; continue; }
    if (c === '"') q = '"';
    else if (c === "'" && /^'(\\.|[^'])'/.test(line.slice(i))) { i += line.slice(i).match(/^'(\\.|[^'])'/)[0].length - 1; }
    else if (c === ';') return line.slice(0, i).trim();
  }
  return line.trim();
};
// split on top-level commas (not inside quotes or parentheses)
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
// ca65 -t c128's default charmap (target.c CBMSystem): a-z -> $41-$5a, A-Z -> $c1-$da, and a few punctuation marks; characters and strings pass through it
const PET = c => (c >= 0x61 && c <= 0x7a) ? c - 0x20 : (c >= 0x41 && c <= 0x5a) ? c + 0x80 : ({ 0x5f: 0xa4, 0x7b: 0xb3, 0x7c: 0xdd, 0x7d: 0xab, 0x7e: 0xb1 })[c] ?? c;
const strBytes = lit => { const b = []; for (let i = 1; i < lit.length - 1; i++) { let c = lit[i]; if (c === '\\') { c = lit[++i]; b.push({ n: 10, r: 13, t: 9, 0: 0 }[c] ?? PET(c.charCodeAt(0))); } else b.push(PET(c.charCodeAt(0))); } return b; };

// operand -> { mode, expr }
const parseOperand = (mn, op) => {
  const ops = OPS[mn];
  if (op === '') return { mode: ops.imp !== undefined ? 'imp' : 'acc' };
  if (/^a$/i.test(op) && ops.acc !== undefined) return { mode: 'acc' };
  if (op[0] === '#') return { mode: 'imm', expr: op.slice(1).trim() };
  let m;
  if ((m = /^\(\s*(.+?)\s*,\s*x\s*\)$/i.exec(op))) return { mode: 'indx', expr: m[1] };
  if ((m = /^\(\s*(.+)\s*\)\s*,\s*y$/i.exec(op)) && balanced(m[1])) return { mode: 'indy', expr: m[1] };
  if ((m = /^\(\s*(.+)\s*\)$/.exec(op)) && balanced(m[1]) && ops.ind !== undefined) return { mode: 'ind', expr: m[1] };
  if ((m = /^(.+?)\s*,\s*x$/i.exec(op))) return { mode: 'x', expr: m[1] };
  if ((m = /^(.+?)\s*,\s*y$/i.exec(op))) return { mode: 'y', expr: m[1] };
  return { mode: ops.rel !== undefined ? 'rel' : 'mem', expr: op };
};
const balanced = s => { let d = 0; for (const c of s) { if (c === '(') d++; if (c === ')') d--; if (d < 0) return false; } return d === 0; };

export function assemble(input, opts = {}) {
  const stmts = [];                       // parsed once
  input.forEach((l, i) => {
    const text = typeof l === 'string' ? l : l.text, src = typeof l === 'string' ? `line ${i + 1}` : l.src;
    let t = strip(text);
    while (t !== '') {
      const m = /^([A-Za-z_@][A-Za-z0-9_@]*)\s*:(?!=)\s*(.*)$/.exec(t);
      if (!m) break;
      stmts.push({ kind: 'label', name: m[1], src }); t = m[2].trim();
    }
    if (t === '') return;
    let m;
    if ((m = /^!chunk\s+(\S+)$/.exec(t))) { stmts.push({ kind: 'chunk', id: m[1], src }); return; }
    if ((m = /^\*\s*=\s*(.+)$/.exec(t))) { stmts.push({ kind: 'org', expr: m[1], src }); return; }
    if ((m = /^([A-Za-z_@][A-Za-z0-9_@]*)\s*:?=\s*(.+)$/.exec(t))) { stmts.push({ kind: 'equ', name: m[1], expr: m[2], src }); return; }
    if (t[0] === '!') {
      const d = /^!([a-z]+)\s*(.*)$/.exec(t); if (!d) throw new Error(`${src}: bad directive "${t}"`);
      stmts.push({ kind: 'dir', dir: d[1], args: d[2], src }); return;
    }
    const sp = /^([A-Za-z]+)\s*(.*)$/.exec(t); if (!sp) throw new Error(`${src}: cannot parse "${t}"`);
    stmts.push({ kind: 'insn', mn: sp[1].toLowerCase(), op: sp[2].trim(), src, text: t });
  });

  let labels = new Map();                 // name -> { v, chunk }
  let prev = new Map();
  const mem = new Uint8Array(65536), wrote = new Uint8Array(65536), listing = [];
  let lo = 0x10000, hi = 0, passes = 0, chunks = [];
  const put = (a, v, src) => {
    if (a < 0 || a > 0xffff) throw new Error(`${src}: address $${a.toString(16)} outside 64K`);
    if (wrote[a]) { if (process.env.ASM_ALLOW_OVERLAP === "1") { globalThis.__overlap = (globalThis.__overlap ?? 0) + 1; return; }   // the layout engine's analysis link (LINK_BASE) may overflow: only its labels are used
      throw new Error(`${src}: OVERLAPPING OUTPUT at $${a.toString(16)}`); }
    mem[a] = v & 255; wrote[a] = 1; if (a < lo) lo = a; if (a >= hi) hi = a + 1;
  };

  // The passes: sizing passes until every label's value is unchanged, then one emitting pass.
  let final = false;
  for (let guard = 0; guard < 12; guard++) {
    passes = guard + 1;
    const cur = new Map(); let pc = opts.origin ?? 0, chunk = '', changed = false;
    const sizes = new Map();
    if (final) { mem.fill(0); wrote.fill(0); listing.length = 0; chunks = []; lo = 0x10000; hi = 0; }
    for (const s of stmts) {
      const symEnv = (known) => ({
        pc,
        sym: n => {
          const l = cur.get(n); if (l) return l.v;
          known.fwd = true;
          const p = prev.get(n); if (p) return p.v;
          if (final) throw new Undef(n);
          return 0;
        },
      });
      if (final && chunks.length && s.kind !== 'org' && s.kind !== 'chunk') chunks.at(-1).fresh = false;
      try {
        switch (s.kind) {
          case 'chunk': if (final) { if (chunks.length) chunks.at(-1).end = pc; chunks.push({ id: s.id, start: pc, end: pc, fresh: true }); } chunk = s.id; break;
          case 'label': {
            if (cur.has(s.name)) throw new Error(`duplicate label ${s.name} (also at $${cur.get(s.name).v.toString(16)})`);
            cur.set(s.name, { v: pc, chunk }); break;
          }
          case 'equ': {
            if (cur.has(s.name)) throw new Error(`duplicate symbol ${s.name}`);
            const k = {}; const v = evalExpr(s.expr, symEnv(k));
            cur.set(s.name, { v, chunk: null, equ: true }); break;
          }
          case 'org': { const k = {}; pc = evalExpr(s.expr, symEnv(k)); if (final && chunks.length && chunks.at(-1).fresh) { chunks.at(-1).start = chunks.at(-1).end = pc; } break; }
          case 'dir': {
            const args = splitArgs(s.args); const k = {}; const env = symEnv(k);
            const start = pc, out = [];
            if (s.dir === 'byte') for (const a of args) { if (a[0] === '"') out.push(...strBytes(a)); else out.push(evalExpr(a, env) & 255); }
            else if (s.dir === 'word') for (const a of args) { const v = evalExpr(a, env); out.push(v & 255, (v >> 8) & 255); }
            else if (s.dir === 'fill') { const n = evalExpr(args[0], env), v = args.length > 1 ? evalExpr(args[1], env) : 0; for (let i = 0; i < n; i++) out.push(v & 255); }
            else if (s.dir === 'res') { pc += evalExpr(args[0], env); break; }
            else if (s.dir === 'align') { const n = evalExpr(args[0], env); pc = Math.ceil(pc / n) * n; break; }
            else throw new Error(`unknown directive !${s.dir}`);
            if (final) out.forEach((b, i) => put(start + i, b, s.src));
            if (final) listing.push({ at: start, len: out.length, src: `!${s.dir} ${s.args}`.slice(0, 60), bytes: out });
            pc += out.length; break;
          }
          case 'insn': {
            let mn = s.mn, longTarget = null;
            if (LONG[mn]) {                // cc65 longbranch.mac: short iff the target is defined earlier in this chunk and (pc+2)-target <= 127
              const k = {}; const t = cur.get(s.op); let short = false;
              if (t && t.chunk === chunk && t.chunk !== null) short = (pc + 2) - t.v <= 127;
              if (short) mn = LONG[mn];
              else longTarget = s.op;
            }
            if (longTarget !== null) {      // b!xx *+5 ; jmp target
              const k = {}; const tv = evalExpr(longTarget, symEnv(k));
              if (final) { put(pc, OPS[INV[LONG[mn]]].rel, s.src); put(pc + 1, 3, s.src); put(pc + 2, 0x4c, s.src); put(pc + 3, tv & 255, s.src); put(pc + 4, tv >> 8, s.src);
                listing.push({ at: pc, len: 5, src: s.text + ' ;long', bytes: [OPS[INV[LONG[mn]]].rel, 3, 0x4c, tv & 255, tv >> 8] }); }
              pc += 5; break;
            }
            const ops = OPS[mn]; if (!ops) throw new Error(`unknown mnemonic ${mn}`);
            const po = parseOperand(mn, s.op); let mode = po.mode;
            const k = {}; let v = 0;
            if (po.expr !== undefined) v = evalExpr(po.expr, symEnv(k));
            const fwd = !!k.fwd;
            if (mode === 'mem' || mode === 'x' || mode === 'y') {
              const base = mode === 'mem' ? '' : mode;
              const zpName = mode === 'mem' ? 'zp' : 'zp' + mode, abName = mode === 'mem' ? 'abs' : 'abs' + mode;
              mode = (ops[zpName] !== undefined && !fwd && v >= 0 && v < 256) ? zpName : abName;
              if (ops[mode] === undefined) { // e.g. lda 5,y has no zp,y form: use abs,y; a form with no abs (stx ..,y) uses zp,y
                const alt = mode === zpName ? abName : zpName; if (ops[alt] !== undefined) mode = alt; else throw new Error(`${mn} has no ${mode} form`);
              }
            }
            if (ops[mode] === undefined) throw new Error(`${mn} has no ${mode} addressing mode`);
            const b = [ops[mode]];
            if (mode === 'rel') { const off = v - (pc + 2); if (final && (off < -128 || off > 127)) throw new Error(`branch out of range (${off}) to ${po.expr}`); b.push(off & 255); }
            else if (SIZE[mode] === 2 && mode !== 'rel') b.push(v & 255);
            else if (SIZE[mode] === 3) b.push(v & 255, (v >> 8) & 255);
            if (mode === 'imm' && (v < -128 || v > 255) && final) throw new Error(`immediate out of range: ${v}`);
            if (final) { b.forEach((x, i) => put(pc + i, x, s.src)); listing.push({ at: pc, len: b.length, src: s.text, where: s.src, bytes: b }); }
            pc += b.length; break;
          }
        }
      } catch (e) { if (!e.message.startsWith(s.src)) e.message = `${s.src}: ${e.message}`; throw e; }
    }
    if (final) { if (chunks.length) chunks.at(-1).end = pc; labels = cur; break; }
    for (const [n, l] of cur) if (prev.get(n)?.v !== l.v) changed = true;
    prev = cur;
    if (!changed && guard > 0) final = true;
    else if (guard === 11) throw new Error('assembler: symbol values did not settle in 12 passes');
  }
  return { mem, wrote, lo, hi, labels: new Map([...labels].map(([n, l]) => [n, l.v])), listing, passes, chunks };
}
