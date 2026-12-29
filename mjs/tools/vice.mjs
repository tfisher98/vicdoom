// vice.mjs -- launch VICE x128 (the C=128) on a disk and talk to its text monitor. Trimmed from lest-c64's tools/vice.mjs.
//
// THE RULE (the user's, 2026-12-23): never more than three VICE copies at once -- more grinds this PC to a halt. Every launch
// takes a slot in build/tmp/vice-slots/ (one file per live emulator, named by the pid of the tool process that started it);
// a launch waits for a free slot instead of starting a fourth. MAXVICE=1..3 lowers the limit (default 2: one run plus a spare).
// Slots of dead tool processes are swept (checked by pid, nothing is killed). Cleanup kills only the process group THIS
// tool started: never a name match, never anyone else's emulator.
//
// Exports: ROOT, X128, freePort, launch, runToExit, textMonitor, session, LAUNCH_FLAGS
import { fileURLToPath } from 'url';
import { execSync, spawn } from 'child_process';
import { statSync, writeFileSync, mkdtempSync, openSync, existsSync, mkdirSync, readdirSync, unlinkSync, readFileSync } from 'fs';
import net from 'net';
import { tmpdir } from 'os';
import { join } from 'path';

export const ROOT = process.env.VD_ROOT || fileURLToPath(new URL('../..', import.meta.url));
export const X128 = process.env.X128 || 'D:/retro/GTK3VICE-3.9-win64/bin/x128.exe';
const SLOTS = join(ROOT, 'mjs/build/tmp/vice-slots');
const MAXVICE = Math.min(3, Math.max(1, +(process.env.MAXVICE ?? 2)));

export const freePort = () => new Promise((res, rej) => {
  const s = net.createServer(); s.unref(); s.on('error', rej);
  s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => res(port)); });
});

// The drive flags: the game loads its files with the KERNAL (LOAD, device 8), which VICE's virtual device 8 serves, and
// -warp makes a boot test take seconds. NTSC/PAL: -ntsc by default (the C128's machine type); PAL=1 for -pal.
// VICE_EXTRA="-cia2model 0": more flags, space separated (the CIA models: 0 = the old 6526, 1 = the 6526A, which differ by a cycle in when a timer's interrupt is raised)
export const LAUNCH_FLAGS = [process.env.PAL === '1' ? '-pal' : '-ntsc', '+drive8truedrive', '-virtualdev8', '-autostart-warp', '-jamaction', '2', ...(process.env.VICE_EXTRA ? process.env.VICE_EXTRA.split(' ') : [])];     // a JAM (a crashed game) enters the monitor, not a dialog that nobody answers

// ---- slots ----
const alive = pid => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
const sweep = () => {
  mkdirSync(SLOTS, { recursive: true });
  const live = [];
  for (const f of readdirSync(SLOTS)) {
    const pid = +f.split('.')[0];
    if (!alive(pid)) { try { unlinkSync(join(SLOTS, f)); } catch {} } else live.push(f);
  }
  return live;
};
const takeSlot = async () => {
  for (let t = 0; ; t++) {
    const live = sweep();
    if (live.length < MAXVICE) {
      const name = `${process.pid}.${Date.now()}.${t}`;
      writeFileSync(join(SLOTS, name), '');
      return () => { try { unlinkSync(join(SLOTS, name)); } catch {} };
    }
    if (t === 0) console.error(`vice.mjs: ${live.length} VICE already running (limit ${MAXVICE}); waiting for a slot`);
    await new Promise(r => setTimeout(r, 1000));
  }
};

// ---- lifetime: every group this process started is killed on any way out ----
const live = new Set();
const killAll = () => { for (const k of [...live]) k(); };
let hooked = false;
const hookExit = () => {
  if (hooked) return; hooked = true;
  process.on('exit', killAll);
  for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sig, () => { killAll(); process.exit(sig === 'SIGINT' ? 130 : 143); });
  process.on('uncaughtException', e => { killAll(); console.error(e?.stack ?? e); process.exit(1); });
  process.on('unhandledRejection', e => { killAll(); console.error(e?.stack ?? e); process.exit(1); });
};

// ---- Windows: the emulator on a desktop of its own, so it can never take the keyboard focus (lest-c64's deskspawn) ----
let deskExe;
const deskSpawn = () => {
  if (deskExe !== undefined) return deskExe;
  deskExe = null;
  if (process.platform !== 'win32' || process.env.VICESHOW === '1') return deskExe;
  try {
    const src = join(ROOT, 'mjs/tools/deskspawn.cs'), exe = join(ROOT, 'mjs/build/tmp/deskspawn.exe');
    let fresh = false; try { fresh = statSync(exe).mtimeMs >= statSync(src).mtimeMs; } catch {}
    if (!fresh) {
      mkdirSync(join(ROOT, 'mjs/build/tmp'), { recursive: true });
      const fw = join(process.env.WINDIR ?? 'C:\\Windows', 'Microsoft.NET', 'Framework64');
      const v4 = readdirSync(fw).filter(d => /^v4\./.test(d)).sort().pop();
      execSync(`"${join(fw, v4, 'csc.exe')}" /nologo /out:"${exe}" "${src}"`, { stdio: 'pipe' });
    }
    deskExe = exe;
  } catch (e) { console.error(`vice.mjs: no deskspawn (${String(e.message).split('\n')[0]}): VICE will open on this desktop`); }
  return deskExe;
};

// opts: { log, hardCapMs, label }. Resolves to { pid, proc, kill } once a slot is free. A PRIVATE config (a bare version header)
// so the user's vicerc cannot change the run; -config MUST be the first argument.
export const launch = async (args, opts = {}) => {
  hookExit();
  const release = await takeSlot();
  const cfg = join(mkdtempSync(join(tmpdir(), 'vice128-')), 'vice.cfg');
  writeFileSync(cfg, '[Version]\nConfigVersion=3.9\n');
  const out = opts.log ? openSync(opts.log, 'w') : 'ignore';
  const desk = deskSpawn();
  const argv = ['-config', cfg, ...args];
  const proc = desk ? spawn(desk, ['vd128', X128, ...argv], { stdio: ['ignore', out, out], detached: true })
    : spawn(X128, argv, { stdio: ['ignore', out, out], detached: true });
  let dead = false, cap = null;
  const kill = () => {
    if (dead) return; dead = true; live.delete(kill); release();
    if (cap) clearTimeout(cap);
    if (process.platform === 'win32') { try { execSync(`taskkill /PID ${proc.pid} /T /F`, { stdio: 'ignore' }); } catch {} }
    else try { process.kill(-proc.pid, 'SIGKILL'); } catch {}
  };
  live.add(kill);
  if (opts.hardCapMs) {
    cap = setTimeout(() => { console.error(`HARD CAP${opts.label ? ' (' + opts.label + ')' : ''}: killed after ${opts.hardCapMs / 1000}s`); kill(); process.exit(3); }, opts.hardCapMs);
    cap.unref?.();
  }
  return { pid: proc.pid, proc, kill };
};

// For -limitcycles / -exitscreenshot runs that end themselves.
export const runToExit = async (args, capMs, opts = {}) => {
  const v = await launch(args, { ...opts, hardCapMs: 0 });
  return new Promise(res => {
    const t = setTimeout(() => { v.kill(); res(false); }, capMs);
    v.proc.on('exit', () => { clearTimeout(t); v.kill(); res(true); });
  });
};

// ---- the text monitor (-remotemonitor): one socket, every command waits for the closing prompt ----
const PR = /\((?:C|\d+):\$([0-9a-f]{4})\) $/;
export const textMonitor = async (port, { connectTries = 240, replyMs = 60000 } = {}) => {
  let sock;
  for (let k = 0; ; k++) {
    try { await new Promise((res, rej) => { sock = net.connect(port, '127.0.0.1', res); sock.on('error', rej); }); break; }
    catch { if (k >= connectTries) throw new Error(`no text monitor on port ${port}`); await new Promise(r => setTimeout(r, 250)); }
  }
  let buf = '', waiter = null;
  sock.on('data', d => { buf += d.toString(); waiter?.(); });
  const until = (ms = replyMs) => new Promise((res, rej) => {
    const t = setTimeout(() => rej(new Error('monitor reply timeout')), ms);
    waiter = () => { const m = PR.exec(buf); if (m) { clearTimeout(t); const o = buf; buf = ''; waiter = null; res(o); } };
    waiter();
  });
  const cmd = async (c, ms) => { buf = ''; sock.write(c + '\n'); return until(ms); };
  // m a b -> bytes; lines look like ">C:e000  20 20 ...   ascii"
  const mem = async (a, n) => {
    const o = await cmd(`m ${a.toString(16)} ${(a + n - 1).toString(16)}`), b = [];
    for (const l of o.split('\n')) {
      const m = /^>(?:C|\d+):[0-9a-f]{4}\s+((?:[0-9a-f]{2}\s+){1,16})/i.exec(l);
      if (m) b.push(...m[1].trim().split(/\s+/).map(h => parseInt(h, 16)));
    }
    return b.slice(0, n);
  };
  const pcOf = reply => parseInt((PR.exec(reply) ?? [0, 'ffff'])[1], 16);
  // SYNC. A connection can leave a prompt of its own in flight, and then every reply lags one command behind (a `break` answered with the
  // previous prompt, its own "BREAK: 1" message arriving as the answer to the next command). So: let the connection settle, then ask for the
  // registers until a reply actually contains them; from there on replies and commands pair up.
  await new Promise(r => setTimeout(r, 200));
  buf = ''; sock.write('r\n');
  for (let k = 0; k < 8; k++) { const o = await until(); if (/ADDR/.test(o)) break; }
  const resume = () => { try { sock.write('x\n'); } catch {} setTimeout(() => { try { sock.destroy(); } catch {} }, 50); };
  return { cmd, mem, pcOf, resume, close: () => { try { sock.destroy(); } catch {} } };
};

// One-shot: boot a disk with autostart, let it run `settleMs` of wall clock (warp), connect (stops the CPU), run `fn(mon)`, kill.
// Returns fn's result. The C128 starts in C128 mode and autostart LOADs the first PRG; RUN follows by itself.
export const session = async (d64, fn, { settleMs = 6000, extra = [], label = 'session', hardCapMs = 180000, log } = {}) => {
  const port = await freePort();
  const v = await launch([...LAUNCH_FLAGS, '-warp', '-remotemonitor', '-remotemonitoraddress', `ip4://127.0.0.1:${port}`, ...extra, '-autostart', d64],
    { hardCapMs, label, log });
  try {
    // A connection stops the CPU, so: connect once to let the machine go (x), wait the settle time, connect AGAIN (stops it
    // where it is), and hand that monitor to fn.
    const first = await textMonitor(port);
    await first.cmd('r');
    first.resume();
    await new Promise(r => setTimeout(r, settleMs));
    const mon = await textMonitor(port);
    await mon.cmd('r');
    return await fn(mon);
  } finally { v.kill(); }
};
