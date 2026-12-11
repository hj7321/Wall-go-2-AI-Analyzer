// =========================================================
// 2. Wall Go II (7x7) Game Engine
// =========================================================
const N = 7;
const RED = 1;
const BLUE = 2;
const SQUARE = 'S';
const CIRCLE = 'C';
const COLS = ['A', 'B', 'C', 'D', 'E', 'F', 'G'];

function coordLabel(r, c) {
  return `${COLS[c]}${N - r}`;
}

function wallDirLabel(dir) {
  return dir === 'T' ? '위' : dir === 'R' ? '오른쪽' : dir === 'B' ? '아래' : '왼쪽';
}

function createInitialState() {
  // Balanced 4-stone-per-player layout (2 Square + 2 Circle each)
  const pieces = [
    { id: 0, player: RED, type: SQUARE, r: 1, c: 1 },
    { id: 1, player: RED, type: CIRCLE, r: 1, c: 5 },
    { id: 2, player: RED, type: CIRCLE, r: 5, c: 1 },
    { id: 3, player: RED, type: SQUARE, r: 5, c: 5 },
    { id: 4, player: BLUE, type: SQUARE, r: 2, c: 3 },
    { id: 5, player: BLUE, type: CIRCLE, r: 3, c: 2 },
    { id: 6, player: BLUE, type: CIRCLE, r: 3, c: 4 },
    { id: 7, player: BLUE, type: SQUARE, r: 4, c: 3 },
  ];
  // hWalls[r][c] = wall between (r, c) and (r+1, c), size 6x7 (r:0..5, c:0..6)
  // vWalls[r][c] = wall between (r, c) and (r, c+1), size 7x6 (r:0..6, c:0..5)
  const hWalls = Array.from({ length: N - 1 }, () => new Uint8Array(N));
  const vWalls = Array.from({ length: N }, () => new Uint8Array(N - 1));
  return {
    turn: RED,
    pieces,
    hWalls,
    vWalls,
    moveCount: 0,
  };
}

function cloneState(st) {
  return {
    turn: st.turn,
    pieces: st.pieces.map(p => ({ ...p })),
    hWalls: st.hWalls.map(row => new Uint8Array(row)),
    vWalls: st.vWalls.map(row => new Uint8Array(row)),
    moveCount: st.moveCount,
  };
}

function hasWallBetween(st, r1, c1, r2, c2) {
  if (r2 < 0 || r2 >= N || c2 < 0 || c2 >= N) return true;
  if (r1 === r2) {
    const minC = Math.min(c1, c2);
    return st.vWalls[r1][minC] !== 0;
  }
  if (c1 === c2) {
    const minR = Math.min(r1, r2);
    return st.hWalls[minR][c1] !== 0;
  }
  return true;
}

function pieceAt(st, r, c, ignorePieceId = -1) {
  for (let i = 0; i < st.pieces.length; i++) {
    const p = st.pieces[i];
    if (p.id !== ignorePieceId && p.r === r && p.c === c) return p;
  }
  return null;
}

function getValidDestinations(st, piece) {
  const dests = [];
  const seen = new Set();
  const dirs = [[-1, 0], [1, 0], [0, -1], [0, 1]];

  if (piece.type === SQUARE) {
    // Straight 1 or 2 orthogonal steps
    for (const [dr, dc] of dirs) {
      let cr = piece.r;
      let cc = piece.c;
      for (let step = 1; step <= 2; step++) {
        const nr = cr + dr;
        const nc = cc + dc;
        if (hasWallBetween(st, cr, cc, nr, nc)) break;
        if (pieceAt(st, nr, nc)) break;
        const key = nr * N + nc;
        if (!seen.has(key)) {
          seen.add(key);
          dests.push({ r: nr, c: nc });
        }
        cr = nr;
        cc = nc;
      }
    }
  } else {
    // CIRCLE: 1 orthogonal step, then turn 90 deg and 1 orthogonal step
    for (let d1 = 0; d1 < 4; d1++) {
      const [dr1, dc1] = dirs[d1];
      const mr = piece.r + dr1;
      const mc = piece.c + dc1;
      if (hasWallBetween(st, piece.r, piece.c, mr, mc)) continue;
      if (pieceAt(st, mr, mc)) continue;
      const perpDirs = d1 < 2 ? [[0, -1], [0, 1]] : [[-1, 0], [1, 0]];
      for (const [dr2, dc2] of perpDirs) {
        const nr = mr + dr2;
        const nc = mc + dc2;
        if (hasWallBetween(st, mr, mc, nr, nc)) continue;
        if (pieceAt(st, nr, nc)) continue;
        const key = nr * N + nc;
        if (!seen.has(key)) {
          seen.add(key);
          dests.push({ r: nr, c: nc });
        }
      }
    }
  }

  // Fallback: if completely trapped with 0 valid moves, allow staying in place to still place a wall
  if (dests.length === 0) {
    dests.push({ r: piece.r, c: piece.c });
  }
  return dests;
}

function getValidWallsAt(st, r, c) {
  const walls = [];
  if (r > 0 && st.hWalls[r - 1][c] === 0) walls.push('T');
  if (c < N - 1 && st.vWalls[r][c] === 0) walls.push('R');
  if (r < N - 1 && st.hWalls[r][c] === 0) walls.push('B');
  if (c > 0 && st.vWalls[r][c - 1] === 0) walls.push('L');
  return walls;
}

function getAllLegalMoves(st) {
  const moves = [];
  for (let i = 0; i < st.pieces.length; i++) {
    const p = st.pieces[i];
    if (p.player !== st.turn) continue;
    const dests = getValidDestinations(st, p);
    for (let j = 0; j < dests.length; j++) {
      const d = dests[j];
      const walls = getValidWallsAt(st, d.r, d.c);
      for (let k = 0; k < walls.length; k++) {
        moves.push({
          pieceId: p.id,
          pieceType: p.type,
          fromR: p.r,
          fromC: p.c,
          toR: d.r,
          toC: d.c,
          wallDir: walls[k],
        });
      }
    }
  }
  return moves;
}

function applyMoveInPlace(st, m) {
  const p = st.pieces[m.pieceId];
  p.r = m.toR;
  p.c = m.toC;
  if (m.wallDir === 'T') st.hWalls[m.toR - 1][m.toC] = st.turn;
  else if (m.wallDir === 'R') st.vWalls[m.toR][m.toC] = st.turn;
  else if (m.wallDir === 'B') st.hWalls[m.toR][m.toC] = st.turn;
  else if (m.wallDir === 'L') st.vWalls[m.toR][m.toC - 1] = st.turn;
  st.turn = st.turn === RED ? BLUE : RED;
  st.moveCount += 1;
}

// Evaluate connected components and territory ownership
function evaluateBoard(st) {
  const compId = new Int8Array(N * N).fill(-1);
  const cellOwner = new Uint8Array(N * N); // 0=open/empty, 1=RED, 2=BLUE
  let redArea = 0;
  let blueArea = 0;
  let maxRedComp = 0;
  let maxBlueComp = 0;
  let redReach = 0;
  let blueReach = 0;
  let separated = true;

  const pieceGrid = new Uint8Array(N * N);
  for (let i = 0; i < st.pieces.length; i++) {
    const p = st.pieces[i];
    pieceGrid[p.r * N + p.c] = p.player;
  }

  const queue = new Int8Array(N * N);
  let cid = 0;

  for (let sr = 0; sr < N; sr++) {
    for (let sc = 0; sc < N; sc++) {
      const sIdx = sr * N + sc;
      if (compId[sIdx] !== -1) continue;

      let head = 0, tail = 0;
      queue[tail++] = sIdx;
      compId[sIdx] = cid;
      let hasRed = false;
      let hasBlue = false;
      const cells = [];

      while (head < tail) {
        const cur = queue[head++];
        cells.push(cur);
        if (pieceGrid[cur] === RED) hasRed = true;
        else if (pieceGrid[cur] === BLUE) hasBlue = true;

        const r = Math.floor(cur / N);
        const c = cur % N;
        if (r > 0 && st.hWalls[r - 1][c] === 0) {
          const nxt = cur - N;
          if (compId[nxt] === -1) { compId[nxt] = cid; queue[tail++] = nxt; }
        }
        if (r < N - 1 && st.hWalls[r][c] === 0) {
          const nxt = cur + N;
          if (compId[nxt] === -1) { compId[nxt] = cid; queue[tail++] = nxt; }
        }
        if (c > 0 && st.vWalls[r][c - 1] === 0) {
          const nxt = cur - 1;
          if (compId[nxt] === -1) { compId[nxt] = cid; queue[tail++] = nxt; }
        }
        if (c < N - 1 && st.vWalls[r][c] === 0) {
          const nxt = cur + 1;
          if (compId[nxt] === -1) { compId[nxt] = cid; queue[tail++] = nxt; }
        }
      }

      if (hasRed && hasBlue) {
        separated = false;
        redReach += cells.length;
        blueReach += cells.length;
      } else if (hasRed) {
        redArea += cells.length;
        redReach += cells.length;
        if (cells.length > maxRedComp) maxRedComp = cells.length;
        for (let i = 0; i < cells.length; i++) cellOwner[cells[i]] = RED;
      } else if (hasBlue) {
        blueArea += cells.length;
        blueReach += cells.length;
        if (cells.length > maxBlueComp) maxBlueComp = cells.length;
        for (let i = 0; i < cells.length; i++) cellOwner[cells[i]] = BLUE;
      }
      cid++;
    }
  }

  let winner = 0; // 0 = ongoing, 1 = RED, 2 = BLUE, 3 = DRAW
  if (separated) {
    if (redArea > blueArea) winner = RED;
    else if (blueArea > redArea) winner = BLUE;
    else if (maxRedComp > maxBlueComp) winner = RED;
    else if (maxBlueComp > maxRedComp) winner = BLUE;
    else winner = 3;
  }

  return {
    separated,
    winner,
    redArea,
    blueArea,
    maxRedComp,
    maxBlueComp,
    redReach,
    blueReach,
    cellOwner,
  };
}

