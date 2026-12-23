// overlay.mjs -- overlay the static frames of functions that are never active at the same time.
//
// cc65 -Cl makes a function's locals static (`_<fn>_L<hex>` in BSS). Every function is a PROCEDURE (tools/survey.mjs: no recursion, nothing reachable from an interrupt), so two
// functions neither of which can reach the other in the call graph are never active together, and their locals may share bytes. Frames are laid out like a stack: the base of F is
// the highest end of the frames of the functions that reach F; the variables of F follow each other from there.
//
//   overlayFrames(mods, graph) -> { extra, overlaid: [{ name, size, off, fn }], top, saved }
//     mods   the link's modules ({ name, chunks: Map(segment -> [{ text, src }]) }); their BSS chunks are rewritten: `name:` + `!fill n` becomes `name = _ovl + off`
//     graph  Map(function name -> { calls: [names], kind: 'C' | 'asm' })
//     extra  a module holding the shared area (`_ovl`, in BSS)
//
// Not overlaid: argument cells (`_<fn>_args`: written by the CALLER before the callee runs, so they live in the caller's time), and the locals of a function when anything outside that
// function refers to one of them. The C never relies on a local keeping its value between calls (no `static` in the sources), so no initial value is assumed.
const LOCAL = /^(.+)_L([0-9A-F]{4})$/;

export function overlayFrames(mods, graph, opts = {}) {
  // 1. the candidate variables: BSS label + !fill/!res, named like a local of a C function
  const cfn = new Set([...graph].filter(([, g]) => g.kind === 'C').map(([n]) => n));
  const vars = new Map();                                           // name -> { name, size, fn, mod, at (line index of the label), chunk }
  for (const m of mods) {
    const ls = m.chunks.get('BSS'); if (!ls) continue;
    for (let i = 0; i < ls.length; i++) {
      const lm = /^([A-Za-z_][A-Za-z0-9_]*):\s*(;.*)?$/.exec(ls[i].text); if (!lm) continue;
      const am = LOCAL.exec(lm[1]); if (!am || !cfn.has(am[1])) continue;
      let j = i + 1; while (j < ls.length && ls[j].text.replace(/;.*$/, '').trim() === '') j++;
      const sm = /^\s*!(?:fill|res)\s+(\d+)/.exec(ls[j]?.text ?? ''); if (!sm) continue;
      vars.set(lm[1], { name: lm[1], size: +sm[1], fn: am[1], mod: m, at: i, end: j });
    }
  }
  // 2. references from outside the owning function disqualify the function
  const bad = new Set();
  const ident = /[A-Za-z_][A-Za-z0-9_]*/g;
  for (const m of mods) for (const [seg, ls] of m.chunks) {
    let cur = null;
    for (const l of ls) {
      const t = l.text.replace(/;.*$/, '');
      const pm = /^([A-Za-z_][A-Za-z0-9_]*):.*; \.proc/.exec(l.text);
      if (pm) cur = pm[1]; else if (/; \.endproc/.test(l.text)) cur = null;
      if (seg === 'BSS' && /^\s*[A-Za-z_][A-Za-z0-9_]*:\s*$/.test(t)) continue;      // the definition itself
      for (const id of t.match(ident) ?? []) { const v = vars.get(id); if (v && v.fn !== cur) bad.add(v.fn); }
    }
  }
  const size = new Map(), members = new Map();
  for (const v of vars.values()) if (!bad.has(v.fn)) { size.set(v.fn, (size.get(v.fn) ?? 0) + v.size); (members.get(v.fn) ?? members.set(v.fn, []).get(v.fn)).push(v); }
  // 3. bases, callers first
  const order = [], seen = new Set();
  const visit = n => { if (seen.has(n)) return; seen.add(n); for (const c of graph.get(n)?.calls ?? []) if (graph.has(c)) visit(c); order.push(n); };
  for (const n of graph.keys()) visit(n);
  order.reverse();
  const base = new Map(order.map(n => [n, 0]));
  for (const n of order) for (const c of graph.get(n).calls) if (graph.has(c)) base.set(c, Math.max(base.get(c), base.get(n) + (size.get(n) ?? 0)));
  let top = 0, framed = 0;
  const overlaid = [];
  for (const [fn, vs] of members) {
    let off = base.get(fn); for (const v of vs) { overlaid.push({ name: v.name, size: v.size, off, fn }); off += v.size; framed += v.size; top = Math.max(top, off); }
  }
  // 4. rewrite the BSS chunks
  const byName = new Map(overlaid.map(o => [o.name, o]));
  for (const m of mods) {
    const ls = m.chunks.get('BSS'); if (!ls) continue;
    const out = [];
    for (let i = 0; i < ls.length; i++) {
      const lm = /^([A-Za-z_][A-Za-z0-9_]*):\s*(;.*)?$/.exec(ls[i].text); const o = lm && byName.get(lm[1]);
      if (!o) { out.push(ls[i]); continue; }
      const v = vars.get(o.name);
      out.push({ text: `${o.name} = _ovl + ${o.off}\t; overlay: ${o.size} byte(s) of the frame of ${o.fn}`, src: ls[i].src });
      i = v.end;                                                   // skip the label's !fill line (and any blank/comment lines between)
    }
    m.chunks.set('BSS', out);
  }
  const extra = { name: 'overlay_gen', path: null, order: ['BSS'], chunks: new Map([['BSS', [
    { text: `; the shared area of the overlaid frames (tools/overlay.mjs): ${top} byte(s) in place of ${framed}`, src: 'overlay' },
    { text: '_ovl:', src: 'overlay' }, { text: `\t!fill ${top}, $00`, src: 'overlay' }]]]) };
  const report = [`overlay: ${members.size} function frames (${framed} bytes) share ${top} bytes: saves ${framed - top}` + (bad.size ? `; not overlaid because something else refers to their locals: ${[...bad].join(' ')}` : '')];
  return { extra, overlaid, top, saved: framed - top, report };
}
