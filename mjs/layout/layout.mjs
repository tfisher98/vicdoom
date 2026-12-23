// layout.mjs -- the layout engine, pass 1: ZERO-PAGE PROMOTION.
//
// It works on the modules' source lines BEFORE they are assembled (the same method as lest's compact.mjs: rewrite the source, let the assembler resolve every label).
//   input   mods            the modules as link.mjs read them: { name, chunks: Map(segment -> [{ text, src }]), order }
//           rows            classify.mjs's table for the unmodified build: per variable refs, zpsave (instructions that shrink in zero page), indexed, lo/hi, verdict
//           zp              layout/zp.json: { pool: [free zero-page bytes] } (zpmap.mjs; conservative: see there)
//           opts            { maxSize (largest variable considered, default 8), include/exclude name lists }
//   method  A BSS variable is a group of label lines followed by one `!res N`. A group is promoted when it is MOVE (no page assumption), no one takes its address
//           (#<name / #>name), it has at least one instruction that gets shorter, and it fits. Candidates are ranked by sites saved per byte of zero page and packed
//           into the pool's contiguous runs. The group's lines leave the BSS chunk; `name = $xx` equates go to a generated ZEROPAGE chunk (the zero-page region comes
//           first in the link, so the assembler knows they are zero page and picks the short forms); a generated `zpinit` clears the promoted bytes (the BSS is
//           cleared by zerobss, which no longer covers them) and zerobss's final `rts ;@zpinit` becomes `jmp zpinit`.
//   output  { extra: the generated module, promoted: [...], report: [...lines] }
//
// What is NOT touched, and why: DATA (initialised: it would need load-time values in zero page), anything with an address taken or an unbalanced half (code builds a
// pointer or assumes a page), the pool's bytes beyond what the ranking can use.
const hx2 = a => '$' + a.toString(16).padStart(2, '0');

// the BSS chunk of a module as variable groups: [{ names, size, from, to }] (line index range, inclusive), the lines in between (comments) kept with the group
const groupsOf = lines => {
  const gs = []; let names = [], from = -1;
  lines.forEach((l, i) => {
    const t = l.text.replace(/;.*$/, '').trim();
    const lm = /^([A-Za-z_][A-Za-z0-9_]*):$/.exec(t);
    if (lm) { if (!names.length) from = i; names.push(lm[1]); return; }
    const rm = /^!(?:res|fill)\s+([0-9]+)(?:\s*,\s*(?:\$00|0))?\s*$/.exec(t);   // cc65 writes a BSS variable as .res n,$00 (-> !fill n, 0), the library as .res n
    if (rm && names.length) { gs.push({ names, size: +rm[1], from, to: i }); names = []; return; }
    if (t !== '') names = [];                       // anything else ends a group that never got its !res
  });
  return gs;
};

export function applyLayout(mods, rows, zp, opts = {}) {
  const maxSize = opts.maxSize ?? 8, exclude = new Set(opts.exclude ?? []), report = [];
  const byName = new Map(rows.map(r => [r.name, r]));
  const cands = [];
  for (const m of mods) {
    const bss = m.chunks.get('BSS'); if (!bss) continue;
    for (const g of groupsOf(bss)) {
      const rs = g.names.map(n => byName.get(n));
      if (rs.some(r => !r)) continue;
      const refs = Math.max(...rs.map(r => r.refs));
      if (g.size < 1 || g.size > maxSize) continue;
      if (g.names.some(n => exclude.has(n))) continue;
      if (rs.some(r => r.verdict !== 'MOVE' || r.lo || r.hi)) continue;               // a page assumption, or an address taken
      const saves = Math.max(...rs.map(r => r.zpsave));
      if (saves < 1) continue;
      cands.push({ mod: m.name, chunk: bss, names: g.names, size: g.size, from: g.from, to: g.to, saves, refs, density: saves / g.size });
    }
  }
  cands.sort((a, b) => b.density - a.density || b.saves - a.saves || (a.names[0] < b.names[0] ? -1 : 1));
  // the pool's contiguous runs
  const runs = []; for (const a of [...zp.pool].sort((x, y) => x - y)) { const r = runs.at(-1); if (r && r.end === a) r.end = a + 1; else runs.push({ start: a, end: a + 1, next: a }); }
  const promoted = [];
  for (const c of cands) {
    const run = runs.filter(r => r.end - r.next >= c.size).sort((a, b) => (a.end - a.next) - (b.end - b.next))[0];   // best fit: the smallest run that holds it
    if (!run) continue;
    c.addr = run.next; run.next += c.size; promoted.push(c);
  }
  report.push(`zero page: ${zp.pool.length} pool bytes in ${runs.length} runs; ${promoted.length} variables promoted (${promoted.reduce((s, c) => s + c.size, 0)} bytes), of ${cands.length} candidates`);
  report.push(`  instructions shortened: ${promoted.reduce((s, c) => s + c.saves, 0)} (one byte and one cycle each)`);
  for (const c of promoted) report.push(`  ${hx2(c.addr)}  ${c.names.join('/').padEnd(30)} ${String(c.size).padStart(2)} B  ${String(c.saves).padStart(3)} sites`);
  // remove the groups from their chunks (back to front, so the indices stay valid), leaving a comment
  const byChunk = new Map();
  for (const c of promoted) (byChunk.get(c.chunk) ?? byChunk.set(c.chunk, []).get(c.chunk)).push(c);
  for (const [chunk, cs] of byChunk) for (const c of cs.sort((a, b) => b.from - a.from)) chunk.splice(c.from, c.to - c.from + 1, { text: `; ${c.names.join(', ')}: ${c.size} byte(s) moved to zero page ${hx2(c.addr)} by layout.mjs`, src: 'layout' });
  // the generated module
  const L = [];
  const put = t => L.push({ text: t, src: 'layout_gen' });
  put('; layout_gen -- generated by layout.mjs: the BSS variables it moved to zero page, and the code that clears them');
  put('!segment ZEROPAGE');
  for (const c of promoted) for (const n of c.names) put(`${n} = ${hx2(c.addr)}\t; ${c.size} byte(s), ${c.saves} instruction(s) shortened`);
  put('!segment INIT');
  put('zpinit:\t\t\t; zerobss no longer covers these: clear the promoted zero-page bytes');
  const used = runs.filter(r => r.next > r.start);
  if (used.length) {
    put('\tlda #$00');
    used.forEach((r, i) => { const n = r.next - r.start; put(`\tldx #${n}`); put(`zpinit_${i}:`); put(`\tsta ${hx2(r.start - 1)},x`); put('\tdex'); put(`\tbne zpinit_${i}`); });
  }
  put('\trts');
  const extra = { name: 'layout_gen', path: '(generated)', chunks: new Map([['ZEROPAGE', []], ['INIT', []]]), order: ['ZEROPAGE', 'INIT'] };
  let seg = null; for (const l of L) { const m = /^!segment (\S+)/.exec(l.text); if (m) seg = m[1]; else extra.chunks.get(seg ?? 'ZEROPAGE').push(l); }
  // the hook in zerobss
  if (promoted.length) {
    const zb = mods.find(m => m.name === 'zerobss'); let hooked = false;
    for (const l of zb?.chunks.get('INIT') ?? []) if (/;@zpinit/.test(l.text)) { l.text = '\tjmp zpinit\t;@zpinit'; hooked = true; }
    if (!hooked) throw new Error('layout: zerobss has no ;@zpinit hook');
  }
  return { extra, promoted, report };
}
