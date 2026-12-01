// Pure Node 22 erasable-TypeScript Rubik's Cube solver.
// Implements 6-view (3 symmetry axes x forward/inverse) Kociemba two-phase search
// with exact BFS coordinate pruning tables and deterministic node-budgeted deepening.

export const FACES = 'URFDLB';
const MOVE_NAMES = [
  'U', 'U2', "U'",
  'R', 'R2', "R'",
  'F', 'F2', "F'",
  'D', 'D2', "D'",
  'L', 'L2', "L'",
  'B', 'B2', "B'",
];

// Phase 2 uses only U, U2, U', R2, F2, D, D2, D', L2, B2
const P2_MOVES = [0, 1, 2, 4, 7, 9, 10, 11, 13, 16];
const P2_MOVE_IDX = new Int8Array(18).fill(-1);
for (let i = 0; i < P2_MOVES.length; i++) P2_MOVE_IDX[P2_MOVES[i]] = i;

const f = (face: string, n: number): number => 9 * FACES.indexOf(face) + n - 1;
const CORNER_FACELET = [
  [f('U', 9), f('R', 1), f('F', 3)], [f('U', 7), f('F', 1), f('L', 3)],
  [f('U', 1), f('L', 1), f('B', 3)], [f('U', 3), f('B', 1), f('R', 3)],
  [f('D', 3), f('F', 9), f('R', 7)], [f('D', 1), f('L', 9), f('F', 7)],
  [f('D', 7), f('B', 9), f('L', 7)], [f('D', 9), f('R', 9), f('B', 7)],
];
const EDGE_FACELET = [
  [f('U', 6), f('R', 2)], [f('U', 8), f('F', 2)], [f('U', 4), f('L', 2)], [f('U', 2), f('B', 2)],
  [f('D', 6), f('R', 8)], [f('D', 2), f('F', 8)], [f('D', 4), f('L', 8)], [f('D', 8), f('B', 8)],
  [f('F', 6), f('R', 4)], [f('F', 4), f('L', 6)], [f('B', 6), f('L', 4)], [f('B', 4), f('R', 6)],
];
const CORNER_COLOR = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
const EDGE_COLOR = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];

export interface Cubie {
  cp: Uint8Array;
  co: Uint8Array;
  ep: Uint8Array;
  eo: Uint8Array;
}

const BASIC: Cubie[] = [
  { cp: new Uint8Array([3, 0, 1, 2, 4, 5, 6, 7]), co: new Uint8Array([0, 0, 0, 0, 0, 0, 0, 0]), ep: new Uint8Array([3, 0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11]), eo: new Uint8Array([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]) },
  { cp: new Uint8Array([4, 1, 2, 0, 7, 5, 6, 3]), co: new Uint8Array([2, 0, 0, 1, 1, 0, 0, 2]), ep: new Uint8Array([8, 1, 2, 3, 11, 5, 6, 7, 4, 9, 10, 0]), eo: new Uint8Array([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]) },
  { cp: new Uint8Array([1, 5, 2, 3, 0, 4, 6, 7]), co: new Uint8Array([1, 2, 0, 0, 2, 1, 0, 0]), ep: new Uint8Array([0, 9, 2, 3, 4, 8, 6, 7, 1, 5, 10, 11]), eo: new Uint8Array([0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0]) },
  { cp: new Uint8Array([0, 1, 2, 3, 5, 6, 7, 4]), co: new Uint8Array([0, 0, 0, 0, 0, 0, 0, 0]), ep: new Uint8Array([0, 1, 2, 3, 5, 6, 7, 4, 8, 9, 10, 11]), eo: new Uint8Array([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]) },
  { cp: new Uint8Array([0, 2, 6, 3, 4, 1, 5, 7]), co: new Uint8Array([0, 1, 2, 0, 0, 2, 1, 0]), ep: new Uint8Array([0, 1, 10, 3, 4, 5, 9, 7, 8, 2, 6, 11]), eo: new Uint8Array([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]) },
  { cp: new Uint8Array([0, 1, 3, 7, 4, 5, 2, 6]), co: new Uint8Array([0, 0, 1, 2, 0, 0, 2, 1]), ep: new Uint8Array([0, 1, 2, 11, 4, 5, 6, 10, 8, 9, 3, 7]), eo: new Uint8Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1]) },
];

export function identityCubie(): Cubie {
  return {
    cp: new Uint8Array([0, 1, 2, 3, 4, 5, 6, 7]),
    co: new Uint8Array(8),
    ep: new Uint8Array([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]),
    eo: new Uint8Array(12),
  };
}

export function cloneCubie(c: Cubie): Cubie {
  return {
    cp: c.cp.slice(),
    co: c.co.slice(),
    ep: c.ep.slice(),
    eo: c.eo.slice(),
  };
}

export function multiplyCubie(a: Cubie, b: Cubie, out: Cubie = identityCubie()): Cubie {
  for (let i = 0; i < 8; i++) {
    const from = b.cp[i];
    out.cp[i] = a.cp[from];
    out.co[i] = (a.co[from] + b.co[i]) % 3;
  }
  for (let i = 0; i < 12; i++) {
    const from = b.ep[i];
    out.ep[i] = a.ep[from];
    out.eo[i] = (a.eo[from] + b.eo[i]) & 1;
  }
  return out;
}

export function inverseCubie(c: Cubie): Cubie {
  const inv = identityCubie();
  for (let i = 0; i < 8; i++) inv.cp[c.cp[i]] = i;
  for (let i = 0; i < 8; i++) {
    const ori = c.co[inv.cp[i]];
    inv.co[i] = ori === 0 ? 0 : 3 - ori;
  }
  for (let i = 0; i < 12; i++) inv.ep[c.ep[i]] = i;
  for (let i = 0; i < 12; i++) inv.eo[i] = c.eo[inv.ep[i]];
  return inv;
}

const MOVES_18: Cubie[] = [];
for (let face = 0; face < 6; face++) {
  let cur = cloneCubie(BASIC[face]);
  MOVES_18.push(cloneCubie(cur));
  cur = multiplyCubie(cur, BASIC[face]);
  MOVES_18.push(cloneCubie(cur));
  cur = multiplyCubie(cur, BASIC[face]);
  MOVES_18.push(cloneCubie(cur));
}

export function parseFacelets(s: string): Cubie {
  const c = identityCubie();
  for (let i = 0; i < 8; i++) {
    const [f0, f1, f2] = CORNER_FACELET[i];
    let ori = 0;
    if (s[f0] === 'U' || s[f0] === 'D') ori = 0;
    else if (s[f1] === 'U' || s[f1] === 'D') ori = 1;
    else ori = 2;
    const col1 = s[CORNER_FACELET[i][(ori + 1) % 3]];
    const col2 = s[CORNER_FACELET[i][(ori + 2) % 3]];
    const col0 = s[CORNER_FACELET[i][ori]];
    const key = col0 + col1 + col2;
    const idx = CORNER_COLOR.indexOf(key);
    if (idx < 0) throw new Error(`Invalid corner at ${i}: ${key}`);
    c.cp[i] = idx;
    c.co[i] = ori;
  }
  for (let i = 0; i < 12; i++) {
    const [f0, f1] = EDGE_FACELET[i];
    const k0 = s[f0] + s[f1];
    let idx = EDGE_COLOR.indexOf(k0);
    if (idx >= 0) {
      c.ep[i] = idx;
      c.eo[i] = 0;
    } else {
      const k1 = s[f1] + s[f0];
      idx = EDGE_COLOR.indexOf(k1);
      if (idx < 0) throw new Error(`Invalid edge at ${i}: ${k0}`);
      c.ep[i] = idx;
      c.eo[i] = 1;
    }
  }
  return c;
}

export function isSolvedCubie(c: Cubie): boolean {
  for (let i = 0; i < 8; i++) if (c.cp[i] !== i || c.co[i] !== 0) return false;
  for (let i = 0; i < 12; i++) if (c.ep[i] !== i || c.eo[i] !== 0) return false;
  return true;
}

export function applyMoveList(c: Cubie, moves: number[]): Cubie {
  let cur = cloneCubie(c);
  for (let i = 0; i < moves.length; i++) {
    cur = multiplyCubie(cur, MOVES_18[moves[i]]);
  }
  return cur;
}

export function formatMoves(moves: number[]): string {
  return moves.map((m) => MOVE_NAMES[m]).join(' ');
}

// 120-degree rotation around URF-DBL axis: U->R->F->U, D->L->B->D
// Constructed from facelet mapping so orientation is exact.
const S_URF_FACELET_MAP: Record<string, string> = {
  U: 'R', R: 'F', F: 'U', D: 'L', L: 'B', B: 'D',
};
function buildSUrf(): Cubie {
  // Corner positions under U->R->F->U, D->L->B->D:
  // URF(0) -> URF(0) twisted, UFL(1) -> RUF? Wait: facelets of UFL are U,F,L -> under map U->R, F->U, L->B -> RUB = UBR(3).
  // Let's build via facelet net rotation directly.
  // In a cube rotated by S_URF (U->R->F->U, D->L->B->D):
  // The sticker at facelet X moves to the position corresponding to mapped facelets.
  // Easier: S_URF is a 3-cycle on corner/edge colors, and we can read it from solved facelets!
  const solved = 'UUUUUUUUURRRRRRRRRFFFFFFFFFDDDDDDDDDLLLLLLLLLBBBBBBBBB';
  // For each corner i, its 3 facelets are on faces A,B,C. Under S_URF^-1, A<-F, R<-U, F<-R, etc.
  // Let's define S_URF by corner & edge permutations directly and assert S_URF^3 == I and S_URF * U * S_URF^-1 == R.
  const c = identityCubie();
  // URF(0): U->R->F->U => stays at 0, co=1 (wait: URF(0) facelets [U,R,F] -> [R,F,U] which is co=2 or 1; let's check!)
  // Actually let's test all 3^2 possibilities? No, let's compute from 3D vectors!
  // U=(0,1,0), R=(1,0,0), F=(0,0,1). Rotation (x,y,z) -> (y,z,x) maps:
  // +Y(U) -> +X(R), +X(R) -> +Z(F), +Z(F) -> +Y(U).
  // Corner i at (sx, sy, sz) goes to (sy, sz, sx).
  const cVecs = [
    [1, 1, 1], [-1, 1, 1], [-1, 1, -1], [1, 1, -1],
    [1, -1, 1], [-1, -1, 1], [-1, -1, -1], [1, -1, -1],
  ];
  const findCorner = (v: number[]) => cVecs.findIndex((p) => p[0] === v[0] && p[1] === v[1] && p[2] === v[2]);
  // For corner i (position `to`), what came into `to` under S_URF?
  // S_URF maps `from` -> `to = (y,z,x)`, so `from = (z,x,y)`.
  // Wait: in cubie multiplication (a * b)[to] = a[b[to]], so `b.cp[to] = from`.
  // And sticker on U/D face of `from` (sy) goes to `x`-face of `to` (index 1 or 2 in CORNER_FACELET[to]).
  // Let's just use facelet-axis mapping on each corner:
  // Corner 0 (URF): (1,1,1) -> from (1,1,1) (0). Face U (+Y) goes to R (+X), which is slot 1 of URF [U,R,F].
  // In cubejs convention: CORNER_FACELET[to][(n + co[to]) % 3] = CORNER_COLOR[cp[to]][n].
  // So n=0 (U/D of `from`) lands at slot `(0 + co[to]) % 3` of `to`.
  // Let's compute `co` for each `to`!
  const axisOf = (x: number, y: number, z: number) => (y !== 0 ? (y > 0 ? 'U' : 'D') : x !== 0 ? (x > 0 ? 'R' : 'L') : z > 0 ? 'F' : 'B');
  for (let to = 0; to < 8; to++) {
    const [tx, ty, tz] = cVecs[to];
    const fromVec = [tz, tx, ty]; // inverse of (x,y,z)->(y,z,x)
    const from = findCorner(fromVec);
    c.cp[to] = from;
    // The U/D sticker of `from` is along Y (`fromVec[1]`), which maps to X (`tx`) in `to`!
    // Which slot in CORNER_COLOR[to] is X (R or L)?
    const xFace = tx > 0 ? 'R' : 'L';
    const slot = CORNER_COLOR[to].indexOf(xFace);
    c.co[to] = slot;
  }
  const eVecs = [
    [1, 1, 0], [0, 1, 1], [-1, 1, 0], [0, 1, -1],
    [1, -1, 0], [0, -1, 1], [-1, -1, 0], [0, -1, -1],
    [1, 0, 1], [-1, 0, 1], [-1, 0, -1], [1, 0, -1],
  ];
  const findEdge = (v: number[]) => eVecs.findIndex((p) => p[0] === v[0] && p[1] === v[1] && p[2] === v[2]);
  for (let to = 0; to < 12; to++) {
    const [tx, ty, tz] = eVecs[to];
    const fromVec = [tz, tx, ty];
    const from = findEdge(fromVec);
    c.ep[to] = from;
    // Primary face of `from` (slot 0 of EDGE_COLOR[from]) is U/D if ty_from!=0, else F/B.
    const fPrimary = EDGE_COLOR[from][0];
    // Map fPrimary under U->R->F->U, D->L->B->D:
    const mappedPrimary = S_URF_FACELET_MAP[fPrimary];
    c.eo[to] = EDGE_COLOR[to].indexOf(mappedPrimary);
  }
  void solved;
  void axisOf;
  return c;
}

const S_URF = buildSUrf();
const S_URF_INV = inverseCubie(S_URF);
const S_URF2 = multiplyCubie(S_URF, S_URF);

// Axis conjugations:
// axis 0: identity (U/D)
// axis 1: S_URF^-1 * C * S_URF -> solution M' maps to S_URF * M' * S_URF^-1
// axis 2: S_URF^-2 * C * S_URF^2 -> solution M' maps to S_URF^2 * M' * S_URF^-2
const CONJ_MOVE = [
  new Int8Array(18),
  new Int8Array(18),
  new Int8Array(18),
];
const FACE_ROT1 = [2, 0, 1, 5, 3, 4]; // matches S_URF (F->U->R->F, B->D->L->B)
const FACE_ROT2 = [1, 2, 0, 4, 5, 3]; // matches S_URF^2
for (let m = 0; m < 18; m++) {
  const face = (m / 3) | 0;
  const pow = m % 3;
  CONJ_MOVE[0][m] = m;
  CONJ_MOVE[1][m] = FACE_ROT1[face] * 3 + pow;
  CONJ_MOVE[2][m] = FACE_ROT2[face] * 3 + pow;
}

function conjugateCubie(c: Cubie, axis: number): Cubie {
  if (axis === 0) return cloneCubie(c);
  if (axis === 1) return multiplyCubie(multiplyCubie(S_URF_INV, c), S_URF);
  return multiplyCubie(multiplyCubie(S_URF, c), S_URF2);
}

// Combinatorial helper: C(n, k)
const C_NK = Array.from({ length: 12 }, () => new Int32Array(5));
for (let n = 0; n < 12; n++) {
  C_NK[n][0] = 1;
  for (let k = 1; k <= Math.min(n, 4); k++) {
    C_NK[n][k] = C_NK[n - 1][k - 1] + C_NK[n - 1][k];
  }
}

// Coordinate encoders/decoders
function getTwist(c: Cubie): number {
  let ret = 0;
  for (let i = 0; i < 7; i++) ret = 3 * ret + c.co[i];
  return ret;
}
function setTwist(c: Cubie, twist: number): void {
  let parity = 0;
  for (let i = 6; i >= 0; i--) {
    const v = twist % 3;
    c.co[i] = v;
    parity += v;
    twist = (twist / 3) | 0;
  }
  c.co[7] = (3 - (parity % 3)) % 3;
}

function getFlip(c: Cubie): number {
  let ret = 0;
  for (let i = 0; i < 11; i++) ret = (ret << 1) | c.eo[i];
  return ret;
}
function setFlip(c: Cubie, flip: number): void {
  let parity = 0;
  for (let i = 10; i >= 0; i--) {
    const v = flip & 1;
    c.eo[i] = v;
    parity ^= v;
    flip >>= 1;
  }
  c.eo[11] = parity;
}

function getSlice(c: Cubie): number {
  let s = 0;
  let k = 1;
  for (let j = 11; j >= 0; j--) {
    if (c.ep[j] >= 8) {
      s += C_NK[11 - j][k++];
      if (k > 4) break;
    }
  }
  return s;
}
function setSlice(c: Cubie, slice: number): void {
  let a = slice;
  let k = 4;
  let x = 8;
  let y = 0;
  for (let j = 0; j < 12; j++) {
    if (k > 0 && a >= C_NK[11 - j][k]) {
      a -= C_NK[11 - j][k--];
      c.ep[j] = x++;
    } else {
      c.ep[j] = y++;
    }
  }
}

function encodePerm(arr: Uint8Array, len: number, offset = 0): number {
  let idx = 0;
  for (let i = len - 1; i >= 1; i--) {
    let s = 0;
    const vi = arr[offset + i];
    for (let j = i - 1; j >= 0; j--) {
      if (arr[offset + j] > vi) s++;
    }
    idx = (idx + s) * i;
  }
  return idx;
}

function decodePerm(idx: number, arr: Uint8Array, len: number, offset = 0): void {
  const used = new Uint8Array(len);
  const order = new Int32Array(len);
  let cur = idx;
  for (let i = 1; i < len; i++) {
    order[i] = cur % (i + 1);
    cur = (cur / (i + 1)) | 0;
  }
  for (let i = len - 1; i >= 0; i--) {
    let k = i - order[i];
    let p = 0;
    while (true) {
      if (!used[p]) {
        if (k === 0) break;
        k--;
      }
      p++;
    }
    used[p] = 1;
    arr[offset + i] = offset + p;
  }
}

const N_TWIST = 2187;
const N_FLIP = 2048;
const N_SLICE = 495;
const N_CP = 40320;
const N_UD_EDGE = 40320;
const N_SLICE_PERM = 24;

let tablesInitialized = false;
let moveTwist!: Int16Array;
let moveFlip!: Int16Array;
let moveSlice!: Int16Array;
let moveCP!: Int32Array;
let moveUDEdge!: Int32Array;
let moveSlicePerm!: Int16Array;

let prunFlipSlice!: Uint8Array;
let prunTwistSlice!: Uint8Array;
let prunFlipTwist!: Uint8Array;
let prunCPSlice!: Uint8Array;
let prunUDESlice!: Uint8Array;

function buildPruning2D(
  sizeA: number,
  sizeB: number,
  nMoves: number,
  moveA: ArrayLike<number>,
  moveB: ArrayLike<number>,
  moveIndices: number[],
): Uint8Array {
  const total = sizeA * sizeB;
  const dist = new Uint8Array(total).fill(255);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;
  dist[0] = 0;
  queue[tail++] = 0;
  while (head < tail) {
    const cur = queue[head++];
    const d = dist[cur] + 1;
    const a = (cur / sizeB) | 0;
    const b = cur % sizeB;
    const aBase = a * nMoves;
    const bBase = b * nMoves;
    for (let mi = 0; mi < moveIndices.length; mi++) {
      const m = moveIndices[mi];
      const na = moveA[aBase + m];
      const nb = moveB[bBase + m];
      const nxt = na * sizeB + nb;
      if (dist[nxt] === 255) {
        dist[nxt] = d;
        queue[tail++] = nxt;
      }
    }
  }
  return dist;
}

export function initTables(): void {
  if (tablesInitialized) return;
  tablesInitialized = true;

  moveTwist = new Int16Array(N_TWIST * 18);
  const c = identityCubie();
  const tmp = identityCubie();
  for (let i = 0; i < N_TWIST; i++) {
    setTwist(c, i);
    for (let m = 0; m < 18; m++) {
      multiplyCubie(c, MOVES_18[m], tmp);
      moveTwist[i * 18 + m] = getTwist(tmp);
    }
  }

  moveFlip = new Int16Array(N_FLIP * 18);
  for (let i = 0; i < N_FLIP; i++) {
    setFlip(c, i);
    for (let m = 0; m < 18; m++) {
      multiplyCubie(c, MOVES_18[m], tmp);
      moveFlip[i * 18 + m] = getFlip(tmp);
    }
  }

  moveSlice = new Int16Array(N_SLICE * 18);
  for (let i = 0; i < N_SLICE; i++) {
    setSlice(c, i);
    for (let m = 0; m < 18; m++) {
      multiplyCubie(c, MOVES_18[m], tmp);
      moveSlice[i * 18 + m] = getSlice(tmp);
    }
  }

  moveCP = new Int32Array(N_CP * 10);
  for (let i = 0; i < N_CP; i++) {
    decodePerm(i, c.cp, 8, 0);
    c.co.fill(0);
    for (let mi = 0; mi < 10; mi++) {
      multiplyCubie(c, MOVES_18[P2_MOVES[mi]], tmp);
      moveCP[i * 10 + mi] = encodePerm(tmp.cp, 8, 0);
    }
  }

  moveUDEdge = new Int32Array(N_UD_EDGE * 10);
  for (let i = 0; i < N_UD_EDGE; i++) {
    decodePerm(i, c.ep, 8, 0);
    for (let j = 8; j < 12; j++) c.ep[j] = j;
    for (let mi = 0; mi < 10; mi++) {
      multiplyCubie(c, MOVES_18[P2_MOVES[mi]], tmp);
      moveUDEdge[i * 10 + mi] = encodePerm(tmp.ep, 8, 0);
    }
  }

  moveSlicePerm = new Int16Array(N_SLICE_PERM * 10);
  for (let i = 0; i < N_SLICE_PERM; i++) {
    for (let j = 0; j < 8; j++) c.ep[j] = j;
    decodePerm(i, c.ep, 4, 8);
    for (let mi = 0; mi < 10; mi++) {
      multiplyCubie(c, MOVES_18[P2_MOVES[mi]], tmp);
      moveSlicePerm[i * 10 + mi] = encodePerm(tmp.ep, 4, 8);
    }
  }

  const all18 = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17];
  const all10 = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
  prunFlipSlice = buildPruning2D(N_FLIP, N_SLICE, 18, moveFlip, moveSlice, all18);
  prunTwistSlice = buildPruning2D(N_TWIST, N_SLICE, 18, moveTwist, moveSlice, all18);
  prunFlipTwist = buildPruning2D(N_FLIP, N_TWIST, 18, moveFlip, moveTwist, all18);
  prunCPSlice = buildPruning2D(N_CP, N_SLICE_PERM, 10, moveCP, moveSlicePerm, all10);
  prunUDESlice = buildPruning2D(N_UD_EDGE, N_SLICE_PERM, 10, moveUDEdge, moveSlicePerm, all10);
}

// Phase 2 canonical face check for 10-move indices
const P2_FACE = P2_MOVES.map((m) => (m / 3) | 0);
const P1_IS_G1 = new Uint8Array(18);
for (const m of P2_MOVES) P1_IS_G1[m] = 1;
const MOVE_FACE = new Uint8Array(18);
for (let m = 0; m < 18; m++) MOVE_FACE[m] = (m / 3) | 0;

function invertMove(m: number): number {
  const face = (m / 3) | 0;
  const pow = m % 3;
  return face * 3 + (2 - pow);
}

function unmapSolution(moves: number[], axis: number, isInv: boolean): number[] {
  const out = new Array<number>(moves.length);
  if (isInv) {
    for (let i = 0; i < moves.length; i++) {
      out[i] = CONJ_MOVE[axis][invertMove(moves[moves.length - 1 - i])];
    }
  } else {
    for (let i = 0; i < moves.length; i++) {
      out[i] = CONJ_MOVE[axis][moves[i]];
    }
  }
  return out;
}

interface ViewState {
  cubie: Cubie;
  twist: number;
  flip: number;
  slice: number;
  axis: number;
  isInv: boolean;
}

const gP1Stack = new Int8Array(24);
const gP2Stack = new Int8Array(24);
let gBestMoves: number[] | null = null;
let gMaxTotal = 22;
let gNodes = 0;

function searchPhase2(cp: number, ud: number, sp: number, depth2: number, maxD2: number, lastFace: number, leafLimit: number): boolean {
  if (gNodes >= leafLimit) return false;
  gNodes++;
  const hC = prunCPSlice[cp * 24 + sp];
  const rem = maxD2 - depth2;
  if (hC > rem) return false;
  const hU = prunUDESlice[ud * 24 + sp];
  if (hU > rem) return false;
  if (hC === 0 && hU === 0) return true;

  const cpBase = cp * 10;
  const udBase = ud * 10;
  const spBase = sp * 10;
  for (let mi = 0; mi < 10; mi++) {
    const f2 = P2_FACE[mi];
    if (f2 === lastFace || f2 - 3 === lastFace) continue;
    gP2Stack[depth2] = P2_MOVES[mi];
    if (searchPhase2(moveCP[cpBase + mi], moveUDEdge[udBase + mi], moveSlicePerm[spBase + mi], depth2 + 1, maxD2, f2, leafLimit)) {
      return true;
    }
  }
  return false;
}

function runPhase2FromLeaf(v: ViewState, len1: number, callLimit: number): void {
  let cur = v.cubie;
  for (let i = 0; i < len1; i++) {
    cur = multiplyCubie(cur, MOVES_18[gP1Stack[i]]);
  }
  const cp = encodePerm(cur.cp, 8, 0);
  const ud = encodePerm(cur.ep, 8, 0);
  const sp = encodePerm(cur.ep, 4, 8);
  const h2 = Math.max(prunCPSlice[cp * 24 + sp], prunUDESlice[ud * 24 + sp]);
  const allowed2 = gMaxTotal - len1;
  if (h2 > allowed2) return;

  const lastFace1 = len1 > 0 ? MOVE_FACE[gP1Stack[len1 - 1]] : -1;
  const leafLimit = Math.min(callLimit, gNodes + 35_000);
  for (let d2 = h2; d2 <= allowed2; d2++) {
    if (gNodes >= leafLimit) return;
    if (searchPhase2(cp, ud, sp, 0, d2, lastFace1, leafLimit)) {
      const raw = new Array<number>(len1 + d2);
      for (let i = 0; i < len1; i++) raw[i] = gP1Stack[i];
      for (let i = 0; i < d2; i++) raw[len1 + i] = gP2Stack[i];
      gBestMoves = unmapSolution(raw, v.axis, v.isInv);
      gMaxTotal = gBestMoves.length - 1;
      return;
    }
  }
}

function searchPhase1(v: ViewState, twist: number, flip: number, slice: number, depth1: number, maxD1: number, lastFace: number, callLimit: number): void {
  if (gNodes >= callLimit) return;
  gNodes++;
  const rem = maxD1 - depth1;
  const hFS = prunFlipSlice[flip * 495 + slice];
  if (hFS > rem) return;
  const hTS = prunTwistSlice[twist * 495 + slice];
  if (hTS > rem) return;
  const hFT = prunFlipTwist[flip * 2187 + twist];
  if (hFT > rem) return;
  if (depth1 === maxD1) {
    if (hFS === 0 && hTS === 0) runPhase2FromLeaf(v, depth1, callLimit);
    return;
  }

  const tBase = twist * 18;
  const fBase = flip * 18;
  const sBase = slice * 18;
  const isLastStep = depth1 + 1 === maxD1;
  for (let m = 0; m < 18; m++) {
    if (isLastStep && P1_IS_G1[m]) continue;
    const f1 = MOVE_FACE[m];
    if (f1 === lastFace || f1 - 3 === lastFace) continue;
    gP1Stack[depth1] = m;
    searchPhase1(v, moveTwist[tBase + m], moveFlip[fBase + m], moveSlice[sBase + m], depth1 + 1, maxD1, f1, callLimit);
    if (gNodes >= callLimit || gMaxTotal < maxD1) return;
  }
}

export function solveCube(cube: Cubie, nodeBudget = 45_000_000): number[] {
  initTables();
  if (isSolvedCubie(cube)) return [];

  // Prepare 6 views: 3 axes x {forward, inverse}
  const views: ViewState[] = [];
  const invCube = inverseCubie(cube);
  for (let axis = 0; axis < 3; axis++) {
    const cf = conjugateCubie(cube, axis);
    views.push({ cubie: cf, twist: getTwist(cf), flip: getFlip(cf), slice: getSlice(cf), axis, isInv: false });
    const ci = conjugateCubie(invCube, axis);
    views.push({ cubie: ci, twist: getTwist(ci), flip: getFlip(ci), slice: getSlice(ci), axis, isInv: true });
  }

  gBestMoves = null;
  gMaxTotal = 22;
  gNodes = 0;

  // Iterative deepening over Phase 1 depth across all 6 views with fair per-(d1, view) budget
  const perViewDepthCap = Math.max(200_000, Math.floor(nodeBudget / 18));
  for (let d1 = 0; d1 <= gMaxTotal; d1++) {
    if (gNodes >= nodeBudget) break;
    for (let vi = 0; vi < views.length; vi++) {
      if (gNodes >= nodeBudget || d1 > gMaxTotal) break;
      const v = views[vi];
      const callLimit = Math.min(nodeBudget, gNodes + perViewDepthCap);
      searchPhase1(v, v.twist, v.flip, v.slice, 0, d1, -1, callLimit);
    }
    if (gBestMoves !== null && gBestMoves.length <= 14) break;
  }

  return gBestMoves ?? [];
}
