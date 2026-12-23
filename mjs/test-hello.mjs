// test-hello.mjs: boot build/hello.d64 on x128, read the marker and the screen through the monitor
import { session } from './tools/vice.mjs';
const D = new URL('./build/hello.d64', import.meta.url).pathname.replace(/^\//, '');
const r = await session(D, async mon => {
  const mark = await mon.mem(0x1300, 2), scr = await mon.mem(0x0400, 40);
  return { mark, scr };
}, { settleMs: 8000, label: 'hello', log: 'build/hello.vice.log' });
const txt = r.scr.map(c => c === 0 ? ' ' : String.fromCharCode(c < 32 ? c + 64 : c)).join('');
console.log('marker', r.mark.map(x => x.toString(16)).join(' '), ' screen row 0: [' + txt + ']');
if (r.mark[0] !== 0xa5) { console.error('FAIL: the program did not run'); process.exit(1); }
console.log('hello: OK');
process.exit(0);
