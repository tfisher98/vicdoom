// binmon.mjs -- a minimal client for VICE's BINARY monitor (-binarymonitor, default ip4://127.0.0.1:6502): attach to a RUNNING emulator, read memory and registers.
// Unlike the text monitor (one connection ever), this one can be connected to repeatedly, and reading does not stop the machine.
//   import { connect } from './binmon.mjs';  const m = await connect(6502);
//   await m.regs()  -> { PC, A, X, Y, SP, ... } by name     await m.banks() -> [{ id, name }]     await m.mem(start, end, bankId=0) -> Buffer     m.close()
// Protocol: command  STX 02 | api 02 | body length u32 | request id u32 | command u8 | body ;  response  STX 02 | api 02 | length u32 | type u8 | error u8 | request id u32 | body
// (events -- stopped/resumed/registers -- arrive with request id 0xffffffff and are skipped here).
import net from 'net';

export function connect(port = 6502, host = '127.0.0.1') {
  return new Promise((res, rej) => {
    const s = net.connect({ port, host });
    let buf = Buffer.alloc(0), id = 1; const wait = new Map(); const events = [];
    s.on('error', rej);
    s.on('data', d => {
      buf = Buffer.concat([buf, d]);
      for (;;) {
        if (buf.length < 12) return;
        const len = buf.readUInt32LE(2), total = 12 + len; if (buf.length < total) return;
        const type = buf[6], err = buf[7], rid = buf.readUInt32LE(8), body = buf.subarray(12, total);
        buf = buf.subarray(total);
        if (rid === 0xffffffff) { events.push({ type, body }); continue; }
        wait.get(rid)?.({ type, err, body }); wait.delete(rid);
      }
    });
    const cmd = (c, body = Buffer.alloc(0), ms = 8000) => new Promise((ok, no) => {
      const rid = id++; const h = Buffer.alloc(11); h[0] = 2; h[1] = 2; h.writeUInt32LE(body.length, 2); h.writeUInt32LE(rid, 6); h[10] = c;
      const t = setTimeout(() => { wait.delete(rid); no(new Error(`binary monitor: no reply to command $${c.toString(16)}`)); }, ms);
      wait.set(rid, r => { clearTimeout(t); r.err ? no(new Error(`binary monitor error ${r.err} for command $${c.toString(16)}`)) : ok(r); });
      s.write(Buffer.concat([h, body]));
    });
    s.on('connect', () => res({
      cmd, events, close: () => s.destroy(),
      async banks() { const r = await cmd(0x82, Buffer.from([0])); const n = r.body.readUInt16LE(0), out = []; let o = 2; for (let i = 0; i < n; i++) { const il = r.body[o]; const bid = r.body.readUInt16LE(o + 1); const nl = r.body[o + 3]; out.push({ id: bid, name: r.body.subarray(o + 4, o + 4 + nl).toString() }); o += 4 + nl; } return out; },
      async regNames() { const r = await cmd(0x83, Buffer.from([0])); const n = r.body.readUInt16LE(0), out = {}; let o = 2; for (let i = 0; i < n; i++) { const il = r.body[o], rid = r.body[o + 1], bits = r.body[o + 2], nl = r.body[o + 3]; out[rid] = { name: r.body.subarray(o + 4, o + 4 + nl).toString(), bits }; o += 1 + il; } return out; },
      async regs() { const names = await this.regNames(); const r = await cmd(0x31, Buffer.from([0])); const n = r.body.readUInt16LE(0), out = {}; let o = 2; for (let i = 0; i < n; i++) { const il = r.body[o], rid = r.body[o + 1], v = r.body.readUInt16LE(o + 2); out[names[rid]?.name ?? rid] = v; o += 1 + il; } return out; },
      // memory get: side effects 0, start, end (inclusive), memory space 0 (main CPU), bank id
      async mem(start, end, bank = 0) { const b = Buffer.alloc(8); b[0] = 0; b.writeUInt16LE(start, 1); b.writeUInt16LE(end, 3); b[5] = 0; b.writeUInt16LE(bank, 6); const r = await cmd(0x01, b); const n = r.body.readUInt16LE(0); return r.body.subarray(2, 2 + n); },
    }));
  });
}
