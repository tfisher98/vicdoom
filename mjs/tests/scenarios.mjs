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

// the glitched frame a user dumped from x128 (2026-12-23): level 1, sector 7, camera $0e70,$1bf0, angle $2e. Stand there and let several frames render; the view buffer
// (bitmap, $2200, 512 bytes) is captured. Used by test-glitch.mjs.
SCENARIOS.glitch = {
  name: 'glitch', hits: 470, events: [...nav, { at: 400, poke: { cameraX: [0x70, 0x0e], cameraY: [0xf0, 0x1b], angle: 0x2e, _playerSector: 7, _curSector: 6 } }],
  holds: [], checkpoints: [440, 460], extraMem: [[0x2200, 512]],
};

// level 1 walk with a full 64K memory capture every 10 frames: for colcheck (every drawColumn call must draw the rows its h asks for)
SCENARIOS.colwalk = { ...SCENARIOS.level1, name: 'colwalk', checkpoints: Array.from({ length: 37 }, (_, i) => 420 + 10 * i), extraMem: [[0, 0x10000]] };
