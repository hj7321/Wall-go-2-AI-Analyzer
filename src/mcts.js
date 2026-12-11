// 3. MCTS Engine with Heuristic Playouts
// =========================================================
function rolloutHeuristicScore(st) {
  const ev = evaluateBoard(st);
  if (ev.separated) {
    if (ev.winner === RED) return 1.0;
    if (ev.winner === BLUE) return 0.0;
    return 0.5;
  }
  // Territorial + reachability heuristic if depth cap hit
  const areaDiff = (ev.redArea - ev.blueArea) * 1.4 + (ev.redReach - ev.blueReach) * 0.25;
  return 1 / (1 + Math.exp(-areaDiff * 0.18));
}

function fastPlayout(simState, maxPlies = 34) {
  let plies = 0;
  while (plies < maxPlies) {
    const ev = evaluateBoard(simState);
    if (ev.separated) {
      return ev.winner === RED ? 1.0 : ev.winner === BLUE ? 0.0 : 0.5;
    }
    const moves = getAllLegalMoves(simState);
    if (moves.length === 0) break;

    // Lightweight semi-smart rollout: sample up to 6 moves and prefer center/walling near opponent
    const sampleCount = Math.min(6, moves.length);
    let bestMove = moves[0];
    let bestScore = -1e9;
    for (let s = 0; s < sampleCount; s++) {
      const m = moves[Math.floor(Math.random() * moves.length)];
      let sc = Math.random() * 1.5;
      // Encourage moves toward center and away from edges
      const distCenter = Math.abs(m.toR - 3) + Math.abs(m.toC - 3);
      sc -= distCenter * 0.25;
      // Encourage placing walls near opponent pieces
      for (let i = 0; i < simState.pieces.length; i++) {
        const op = simState.pieces[i];
        if (op.player !== simState.turn) {
          const dOp = Math.abs(op.r - m.toR) + Math.abs(op.c - m.toC);
          if (dOp <= 2) sc += (3 - dOp) * 0.6;
        }
      }
      if (sc > bestScore) {
        bestScore = sc;
        bestMove = m;
      }
    }
    applyMoveInPlace(simState, bestMove);
    plies++;
  }
  return rolloutHeuristicScore(simState);
}

function createMCTSNode(state, move = null, parent = null) {
  return {
    state,
    move,
    parent,
    children: [],
    untriedMoves: null,
    visits: 0,
    redWins: 0,
    terminalWinner: 0,
  };
}

function runMCTSChunked(rootState, totalSimulations, onProgress, onDone, cancelToken) {
  const evRoot = evaluateBoard(rootState);
  if (evRoot.separated) {
    const winPct = evRoot.winner === RED ? 100 : evRoot.winner === BLUE ? 0 : 50;
    onDone({
      redWinRate: winPct,
      topMoves: [],
      simulations: 0,
      evalInfo: evRoot,
    });
    return;
  }

  const root = createMCTSNode(cloneState(rootState));
  root.untriedMoves = getAllLegalMoves(root.state);
  // Shuffle untried moves
  for (let i = root.untriedMoves.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [root.untriedMoves[i], root.untriedMoves[j]] = [root.untriedMoves[j], root.untriedMoves[i]];
  }

  let doneSims = 0;
  const CHUNK = 45;
  const C = 1.25;

  function step() {
    if (cancelToken.cancelled) return;
    const limit = Math.min(doneSims + CHUNK, totalSimulations);

    for (; doneSims < limit; doneSims++) {
      let node = root;

      // 1. Selection
      while (node.untriedMoves && node.untriedMoves.length === 0 && node.children.length > 0) {
        let bestChild = null;
        let bestUCB = -1e9;
        const logN = Math.log(node.visits + 1);
        const isRedTurn = node.state.turn === RED;

        for (let i = 0; i < node.children.length; i++) {
          const ch = node.children[i];
          const mean = ch.redWins / ch.visits;
          const exploit = isRedTurn ? mean : (1 - mean);
          const explore = C * Math.sqrt(logN / ch.visits);
          const ucb = exploit + explore;
          if (ucb > bestUCB) {
            bestUCB = ucb;
            bestChild = ch;
          }
        }
        node = bestChild;
      }

      // 2. Expansion
      if (node.untriedMoves && node.untriedMoves.length > 0) {
        const m = node.untriedMoves.pop();
        const nextState = cloneState(node.state);
        applyMoveInPlace(nextState, m);
        const child = createMCTSNode(nextState, m, node);
        const ev = evaluateBoard(nextState);
        if (ev.separated) {
          child.terminalWinner = ev.winner;
          child.untriedMoves = [];
        } else {
          child.untriedMoves = getAllLegalMoves(nextState);
          // Cap expansion fan-out slightly on early root children for deeper search
          if (child.untriedMoves.length > 28) {
            for (let i = child.untriedMoves.length - 1; i > 0; i--) {
              const j = Math.floor(Math.random() * (i + 1));
              [child.untriedMoves[i], child.untriedMoves[j]] = [child.untriedMoves[j], child.untriedMoves[i]];
            }
            child.untriedMoves.length = 28;
          }
        }
        node.children.push(child);
        node = child;
      }

      // 3. Simulation
      let resultRed = 0.5;
      if (node.terminalWinner !== 0) {
        resultRed = node.terminalWinner === RED ? 1.0 : node.terminalWinner === BLUE ? 0.0 : 0.5;
      } else {
        resultRed = fastPlayout(cloneState(node.state));
      }

      // 4. Backpropagation
      while (node !== null) {
        node.visits += 1;
        node.redWins += resultRed;
        node = node.parent;
      }
    }

    if (onProgress) onProgress(doneSims, totalSimulations);

    if (doneSims < totalSimulations) {
      setTimeout(step, 0);
    } else {
      // Compute final stats
      const isRedTurn = root.state.turn === RED;
      const sorted = [...root.children].sort((a, b) => {
        if (b.visits !== a.visits) return b.visits - a.visits;
        const wa = isRedTurn ? a.redWins / a.visits : 1 - a.redWins / a.visits;
        const wb = isRedTurn ? b.redWins / b.visits : 1 - b.redWins / b.visits;
        return wb - wa;
      });

      const topMoves = sorted.slice(0, 3).map(ch => {
        const redRate = (ch.redWins / ch.visits) * 100;
        const playerRate = isRedTurn ? redRate : 100 - redRate;
        return {
          move: ch.move,
          visits: ch.visits,
          redWinRate: redRate,
          playerWinRate: playerRate,
        };
      });

      const rootRedWinRate = root.visits > 0 ? (root.redWins / root.visits) * 100 : 50;
      onDone({
        redWinRate: rootRedWinRate,
        topMoves,
        simulations: root.visits,
        evalInfo: evRoot,
      });
    }
  }

  setTimeout(step, 0);
}

