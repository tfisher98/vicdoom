// sprmodel.mjs -- the bit flow of the sprite plot kernel (the loop of 4 columns x 2 rows, 8 pixels) against a plain packer.
//   A texture byte holds a vertical pair of 2-bit texels: top pixel p, bottom pixel q. A multicolour sprite byte is 4 pixels left to right, 2 bits each (bits 7-6 the leftmost).
//   FORMAT 'user' = the sketch as written ("0 t0 0 t1 0 b0 0 b1", one copy, asl on a and c): the top byte's c/d half is the raw masked A3 -> its bits are NOT adjacent pixel bits: it fails.
//   FORMAT 'two' = two copies of the texture, E (columns 0 and 2 of the byte) = p1 p0 0 0 q1 q0 0 0 and O (columns 1 and 3) = 0 0 p1 p0 0 0 q1 q0, no asl:
//     A3 = E[col0] | O[col1] = [p0 p1 | q0 q1]; A2 = E[col2] | O[col3] = [p2 p3 | q2 q3]
//     top byte = (A3 & $F0) | xlate1[A2] with xlate1[v] = v >> 4;  bottom byte = xlate2[A3] | xlate3[A2], xlate2[v] = (v & 15) << 4, xlate3[v] = v & 15
//   (xlate1 and xlate3 are indexed by A2 through the self-modified operand low byte, xlate2 by Y = A3.)
const rnd = () => Math.floor(Math.random() * 4);
const plain = (p, q) => ({ top: (p[0] << 6) | (p[1] << 4) | (p[2] << 2) | p[3], bot: (q[0] << 6) | (q[1] << 4) | (q[2] << 2) | q[3] });   // the reference: pixels 0..3 left to right
const x1 = Array.from({ length: 256 }, (_, v) => v >> 4), x2 = Array.from({ length: 256 }, (_, v) => (v & 15) << 4), x3 = Array.from({ length: 256 }, (_, v) => v & 15);
const E = (p, q) => (p << 6) | (q << 2), O = (p, q) => (p << 4) | q;
const two = (p, q) => {
  const A3 = E(p[0], q[0]) | O(p[1], q[1]), A2 = E(p[2], q[2]) | O(p[3], q[3]);
  return { top: (A3 & 0xf0) | x1[A2], bot: x2[A3] | x3[A2], cycles: 73 };
};
// the sketch: one copy in the format 0 t0 0 t1 0 b0 0 b1 (t0 = high bit of the top pixel, t1 = low), a and c shifted by asl, the top byte from the raw bits of A3
const U = (p, q) => ((p >> 1) << 6) | ((p & 1) << 4) | ((q >> 1) << 2) | (q & 1);
const user = (p, q) => {
  const A3 = (U(p[0], q[0]) << 1 & 255) | U(p[1], q[1]), A2 = (U(p[2], q[2]) << 1 & 255) | U(p[3], q[3]);
  return { top: (A3 & 0xf0) | (A2 >> 4), bot: ((A3 & 15) << 4) | (A2 & 15) };       // the best that the sketch's 3 tables can do with the raw A3 half
};
let bad = { two: 0, user: 0 }; const N = 20000;
for (let i = 0; i < N; i++) {
  const p = [rnd(), rnd(), rnd(), rnd()], q = [rnd(), rnd(), rnd(), rnd()], w = plain(p, q), t = two(p, q), u = user(p, q);
  if (t.top !== w.top || t.bot !== w.bot) bad.two++;
  if (u.top !== w.top || u.bot !== w.bot) bad.user++;
}
console.log(`random columns: ${N}; 'two copies' wrong: ${bad.two}; the sketch's format wrong: ${bad.user}`);
