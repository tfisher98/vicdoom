// build-hello.mjs: assemble stage0/hello.asm into build/hello.d64 (one PRG, "HELLO")
import { readFileSync, writeFileSync } from 'fs';
import { assemble } from './vendor/lest/src/asm6502.mjs';
await import('./vendor/lest/src/d64lib.js');
const r = assemble(readFileSync(new URL('./stage0/hello.asm', import.meta.url), 'utf8'), { origin: 0x1c01 });
console.log(`hello: $${r.org.toString(16)}-$${(r.end - 1).toString(16)} ${r.bytes.length} bytes, start=$${r.labels.start.toString(16)}`);
const d = D64.createEmpty();
d.writeFile('HELLO', r.prg, D64.FILE_TYPE_PRG);
writeFileSync(new URL('./build/hello.d64', import.meta.url), Buffer.from(d.toBlob ? new Uint8Array(await d.toBlob().arrayBuffer()) : d.data));
