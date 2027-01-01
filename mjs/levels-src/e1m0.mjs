// e1m0 -- the test level for the half-wall windows (mjs/tools/mklevel.mjs turns this into asm/levels/e1m0.asm; TESTLEVEL=1 starts the game on it).
//
// Two rectangular rooms joined by one wall, a third of it regular wall, a third a window, a third regular wall. The window is a half wall (see the README, "windows"): the face edge belongs to the room
// (sector) in front of it, and behind it is a narrow windowsill sector whose far edge belongs to the room beyond.
//
//        y=12   +----------------------------+   +--------------------------------+
//               |  A (sector 0)        wall  |   | wall         B (sector 1)      |
//        y= 4   |                       - - -+   +- - -                           |
//               |                       face |S  | far edge                       |
//        y=-4   |                       - - -+   +- - -                           |
//               |                      wall  |   | wall                           |
//        y=-12  +----------------------------+   +--------------------------------+
//               x=-20                        x=0 x=2                            x=22
//
// The sectors are clockwise (the game's convention), an edge starts at its slot's vertex; the window's edge is a NORMAL-type edge with the property bits (EDGE_PROP_MASK, $38) = 1.
export const WINDOW = 0x08, WALL = 1;
const v = (x, y) => [x, y];
export default {
  name: 'e1m0',
  verts: [v(-20, -12), v(-20, 12), v(0, 12), v(0, 4), v(0, -4), v(0, -12), v(2, -12), v(2, -4), v(2, 4), v(2, 12), v(22, 12), v(22, -12)],
  // sectors: the vertex of each slot; the global edge of each slot (edge i starts at vertex i)
  sectors: [
    { verts: [0, 1, 2, 3, 4, 5], edges: [0, 1, 2, 3, 4, 5] },      // A: west wall, north wall, east wall (upper third), the window's face, east wall (lower third), south wall
    { verts: [6, 7, 8, 9, 10, 11], edges: [6, 7, 8, 9, 10, 11] },     // B: west wall (lower third), the window's far edge, west wall (upper third), north, east, south
    { verts: [4, 3, 8, 7], edges: [3, 12, 7, 13] },                   // S: the windowsill: the face (backwards), its north side, the far edge (backwards), its south side
  ],
  edges: [
    { s: [-1, -1], tex: WALL }, { s: [-1, -1], tex: WALL }, { s: [-1, -1], tex: WALL },        // 0-2: A's west, north, upper east
    { s: [0, 2], tex: WALL | WINDOW },                                                        // 3: the face
    { s: [-1, -1], tex: WALL }, { s: [-1, -1], tex: WALL },                                   // 4-5: A's lower east, south
    { s: [-1, -1], tex: WALL },                                                               // 6: B's lower west
    { s: [1, 2], tex: WALL | WINDOW },                                                        // 7: the far edge
    { s: [-1, -1], tex: WALL }, { s: [-1, -1], tex: WALL }, { s: [-1, -1], tex: WALL }, { s: [-1, -1], tex: WALL },   // 8-11: B's upper west, north, east, south
    { s: [-1, -1], tex: WALL }, { s: [-1, -1], tex: WALL },                                   // 12-13: the sill's sides
  ],
  // every room: an imp (transparent, it acts), a tech column (opaque), a health box and an armor
  objects: [
    { type: 1, x: -8, y: -6, sec: 0 }, { type: 13, x: -6, y: 5, sec: 0 }, { type: 8, x: -14, y: 8, sec: 0 }, { type: 5, x: -12, y: -9, sec: 0 },
    { type: 1, x: 12, y: 3, sec: 1 }, { type: 13, x: 7, y: -3, sec: 1 }, { type: 8, x: 16, y: -8, sec: 1 }, { type: 5, x: 18, y: 8, sec: 1 },
  ],
  spawn: { x: -15, y: 0, angle: 16, sec: 0 },       // facing east (the forward vector is (sin a, cos a): angle 16 of 64)
  parTime: 60,
};
