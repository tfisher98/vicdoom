// porting-guard.mjs -- imported first by the one-time porting tools (translate-all, translate-data, rtgen). They regenerate mjs/asm/*.asm from the ORIGINAL cc65-era sources, which
// would silently throw away every edit made since: the asm is the source now. Set PORTING=1 to run them on purpose (into a scratch copy of the tree).
if (process.env.PORTING !== '1') {
  console.error('This is a one-time porting tool: it OVERWRITES mjs/asm/*.asm, which are the source of the game now (edited by hand since the port).\nSet PORTING=1 to run it anyway.');
  process.exit(2);
}
