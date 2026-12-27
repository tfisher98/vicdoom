// scenecmp.mjs <a.json> <b.json> -- compare two scenereplay records: per scene which parts differ (cycles of the replayed render are reported, not compared)
import { readFileSync } from 'fs';
const [a, b] = process.argv.slice(2).map(f => JSON.parse(readFileSync(f, 'utf8')));
let bad = 0, tot = 0, ca = 0, cb = 0, skipped = 0;
for (const n of Object.keys(a)) {
  if (!b[n]) { console.log(n, 'missing in b'); bad++; continue; }
  if (a[n].state !== b[n].state) { skipped++; console.log(n, 'state differs between the runs (pose', a[n].pose.join(','), '/', b[n].pose.join(','), '): not compared'); continue; }
  tot++; ca += a[n].cycles; cb += b[n].cycles;
  const d = [];
  for (const k of ['cqH', 'cqPLO', 'cqPHI', 'filled', 'type', 'item', 'seen']) if (JSON.stringify(a[n][k]) !== JSON.stringify(b[n][k])) d.push(k);
  let cells = 0; for (let j = 0; j < 40; j++) for (let i = 0; i < 40; i++) if (a[n].cells[j][i] !== b[n].cells[j][i]) cells++;
  if (cells) d.push(`${cells} cells`);
  if (d.length) { bad++; console.log(n, 'DIFFERS:', d.join(', ')); }
}
console.log(`${tot} scenes compared (${skipped} not: the game state differed between the runs), ${bad} differ; replayed render cycles: a ${Math.round(ca / tot)} b ${Math.round(cb / tot)} per frame (${(100 * (cb - ca) / ca).toFixed(1)}%)`);
process.exit(bad ? 1 : 0);
