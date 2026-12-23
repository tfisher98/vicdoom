// scenarios.mjs -- the scripted play-throughs. Keys are poked into the game's own key variables at frame counts (see tools/scenario.mjs).
// key bits (core_system.h): move keys S=01 A=02 D=04 W=08 J=10 L=20 I=40(fire) K=80(use); control keys RETURN=01
const S = 0x01, A = 0x02, W = 0x08, L = 0x20, FIRE = 0x40, USE = 0x80, RETURN = 0x01;
const nav = [60, 140, 220, 300].map(at => ({ at, poke: { ctrlKeys: RETURN } }));          // title menu: new game, episode, skill ...  level 1 starts
const key = (from, to, k) => ({ from, to, poke: { keys: k } });

export const SCENARIOS = {
  // level 1: walk, turn, walk, fire, use, strafe, back
  level1: {
    name: 'level1', hits: 780, events: nav,
    holds: [key(420, 520, W), key(520, 560, L), key(560, 640, W), key(640, 660, FIRE), key(660, 665, USE), key(680, 720, A), key(720, 760, S)],
    checkpoints: [300, 420, 520, 560, 640, 665, 720, 780],
  },
  // levels 2-9 by the game's own next-level path (level, clev, endLevel): each level's data and music are loaded from the DISK; walk forward in each
  levels: (() => {
    const events = [...nav, { at: 301, poke: { _godMode: 1 } }], holds = [], checkpoints = [300];   // god mode: the enemies must not end the walk
    for (let n = 2; n <= 9; n++) {
      const h0 = 400 + (n - 2) * 200;
      events.push({ at: h0, poke: { _level: n, _clev: 1, _endLevel: 1, _health: 100 } });
      holds.push(key(h0 + 50, h0 + 150, W));
      checkpoints.push(h0 + 40, h0 + 190);
    }
    return { name: 'levels', hits: 400 + 7 * 200 + 200, events, holds, checkpoints };
  })(),
};

// level 1 walk with a full 64K memory capture every 10 frames: for colcheck (every drawColumn call must draw the rows its h asks for)
SCENARIOS.colwalk = { ...SCENARIOS.level1, name: 'colwalk', checkpoints: Array.from({ length: 37 }, (_, i) => 420 + 10 * i), extraMem: [[0, 0x10000]] };


// Every path that calls into the KERNAL ROM, for tools/zpprobe.mjs: the title menu (options, volumes, the controls and credits text screens), new game, level 1, the pause menu,
// the automap, the end-of-level and victory screens, death, a second new game. A CLOSED LOOP: the driver sees the game's own state every frame (which menu, which item, the level,
// the health) and presses the next key when the game is ready for it, so it cannot drift out of step the way fixed frame counts did. A key is pressed for one frame (the game's
// own scan clears it a frame later). The probe answers the text screens' key waits itself (they go through the KERNAL's key count, not through _readInput).
SCENARIOS.rom = (() => {
  const D = 0x04, ESC = 0x80, CTRL = 0x40;
  const sc = { name: 'rom', hits: 3000, maxEarly: 200000, events: [], holds: [], checkpoints: [], phase: 'title menu', stateVars: ['storedKeys', 'storedCtrlKeys', '_menu', '_item', '_stackDepth', '_level', '_endLevel', '_health', '_frame'] };
  sc.driver = function* () {
    let st = yield;
    const RELEASE = { keys: 0, ctrlKeys: 0, storedKeys: 0, storedCtrlKeys: 0 };
    const phase = name => { sc.phase = name; if (process.env.ROMLOG) console.log('  phase', name, JSON.stringify(st)); };
    const idle = function* (n) { for (let i = 0; i < n; i++) st = yield {}; };
    // a key press. _readInput only takes the raw key bits over into the stored ones when the interrupt has run (every third frame), so the press is poked into BOTH for two frames
    // (the game sees it held over two reads), then both are cleared for two frames: the menus' edge detection sees exactly one press whatever the interrupt does
    const tap = function* (poke) {
      if (process.env.ROMLOG) console.log('    tap', JSON.stringify(poke), JSON.stringify(st));
      const both = { ...poke }; if (poke.keys !== undefined) both.storedKeys = poke.keys; if (poke.ctrlKeys !== undefined) both.storedCtrlKeys = poke.ctrlKeys;
      st = yield both; st = yield both; st = yield RELEASE; st = yield RELEASE;
    };
    const until = function* (pred, max) { for (let i = 0; i < max && !pred(st); i++) st = yield {}; return pred(st); };
    const goItem = function* (n) { for (let i = 0; i < 6 && st._item !== n; i++) yield* tap({ keys: S }); };
    const newGame = function* () { yield* until(s => s._menu === 0 && s._stackDepth === 0, 600); yield* goItem(0); yield* tap({ ctrlKeys: RETURN }); yield* tap({ ctrlKeys: RETURN }); yield* tap({ ctrlKeys: RETURN }); };
    phase('title menu'); yield* until(s => s._menu === 0 && s._stackDepth === 0, 600); yield* idle(10);
    phase('options'); yield* goItem(1); yield* tap({ ctrlKeys: RETURN }); yield* until(s => s._menu === 2, 30);
    yield* tap({ keys: D }); yield* tap({ keys: S }); yield* tap({ keys: D }); yield* tap({ keys: A }); yield* goItem(2);
    phase('controls screen'); yield* tap({ ctrlKeys: RETURN }); yield* idle(80);
    phase('options'); yield* tap({ ctrlKeys: ESC }); yield* until(s => s._menu === 0, 30);
    phase('credits screen'); yield* goItem(2); yield* tap({ ctrlKeys: RETURN }); yield* idle(80);
    phase('new game'); yield* newGame();
    // the game loop is running when _frame (counted once per loop) changes; `resume` presses `key` until it does (leaving a menu or the automap)
    const frameMoves = function* (max) { const f0 = st._frame; for (let i = 0; i < max; i++) { st = yield {}; if (st._frame !== f0) return true; } return false; };
    const resume = function* (key) { for (let i = 0; i < 12; i++) { if (yield* frameMoves(12)) return true; yield* tap(key); } return false; };
    phase('play'); yield* until(s => s._health > 0 && s._level >= 1, 900); yield* resume({ ctrlKeys: RETURN }); yield* idle(30);
    phase('pause menu'); yield* tap({ ctrlKeys: ESC }); yield* idle(15); yield* goItem(1); yield* tap({ ctrlKeys: RETURN }); yield* idle(8); yield* tap({ keys: D });
    yield* tap({ ctrlKeys: ESC }); yield* idle(8); yield* resume({ ctrlKeys: ESC }); yield* idle(30);
    phase('automap'); yield* tap({ ctrlKeys: CTRL }); yield* idle(30); yield* resume({ ctrlKeys: CTRL }); yield* idle(20);
    phase('end of level / victory'); yield { _level: 8, _clev: 0, _endLevel: 1, _health: 100 };
    for (let i = 0; i < 150; i++) yield* tap({ ctrlKeys: RETURN });
    phase('new game again'); yield* newGame(); yield* until(s => s._health > 0 && s._level >= 1, 900); yield* resume({ ctrlKeys: RETURN }); yield* idle(30);
    phase('death'); yield { _clev: 0, _health: 0, _endLevel: 1 };
    for (let i = 0; i < 60; i++) yield* tap({ ctrlKeys: RETURN });
    phase('done');
  };
  return sc;
})();
