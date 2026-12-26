// cqverify.mjs <64k.bin> <imgDir> -- the CHARQUAD screen of a memory dump (tools/cqshot.mjs) against the model (tools/cqcheck.mjs)
import { readFileSync } from 'fs';
import { verifyDump } from './cqcheck.mjs';
const [bin, img] = process.argv.slice(2);
const r = await verifyDump(readFileSync(bin), JSON.parse(readFileSync(`${img}/syms.json`, 'utf8')), img);
console.log(`screen $${r.screen.toString(16)}: ${r.bad} of 960 cells differ from the model${r.bad ? ` (rows ${r.rows}; pairs ${r.pairs})` : ''}`);
console.log(`heights: ${r.heights.join(' ')}`);
process.exit(r.bad ? 1 : 0);
