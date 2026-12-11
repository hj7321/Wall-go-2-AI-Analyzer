// 4. Application State & UI Controller
// =========================================================
let state = createInitialState();
let history = []; // snapshots { state, moveDesc, redWinRate }
let redoStack = [];
let winHistory = [{ moveNum: 0, label: '초기', redWin: 51.4 }];

let selectedPieceId = null;
let validDestinations = [];
let pendingDest = null; // { r, c } after choosing destination, before choosing wall
let validWallDirs = [];
let previewMove = null; // hovered/selected AI top move preview
let currentEval = evaluateBoard(state);
let currentAnalysisToken = { cancelled: false };
let isAnalyzing = false;
let aiThinkingTimer = null;

// DOM Elements
const boardCanvas = document.getElementById('boardCanvas');
const ctx = boardCanvas.getContext('2d');
const modeSelect = document.getElementById('modeSelect');
const simSelect = document.getElementById('simSelect');
const soundToggleBtn = document.getElementById('soundToggleBtn');
const soundIcon = document.getElementById('soundIcon');
const resetBtn = document.getElementById('resetBtn');
const undoBtn = document.getElementById('undoBtn');
const redoBtn = document.getElementById('redoBtn');
const cancelSelectBtn = document.getElementById('cancelSelectBtn');
const analyzeNowBtn = document.getElementById('analyzeNowBtn');
const rulesBtn = document.getElementById('rulesBtn');
const rulesModal = document.getElementById('rulesModal');
const closeRulesBtn = document.getElementById('closeRulesBtn');
const confirmRulesBtn = document.getElementById('confirmRulesBtn');
const gameOverModal = document.getElementById('gameOverModal');
const gameOverTitle = document.getElementById('gameOverTitle');
const gameOverDesc = document.getElementById('gameOverDesc');
const closeGameOverBtn = document.getElementById('closeGameOverBtn');
const playAgainBtn = document.getElementById('playAgainBtn');

const turnBadge = document.getElementById('turnBadge');
const redScoreEl = document.getElementById('redScore');
const blueScoreEl = document.getElementById('blueScore');
const stepHintEl = document.getElementById('stepHint');
const moveCountBadge = document.getElementById('moveCountBadge');
const aiStatusText = document.getElementById('aiStatusText');
const redWinText = document.getElementById('redWinText');
const blueWinText = document.getElementById('blueWinText');
const redWinBar = document.getElementById('redWinBar');
const confirmedDiffText = document.getElementById('confirmedDiffText');
const reachText = document.getElementById('reachText');
const simCountText = document.getElementById('simCountText');
const topMovesList = document.getElementById('topMovesList');
const moveLogList = document.getElementById('moveLogList');

// Chart.js Initialization
const chartCtx = document.getElementById('winChart').getContext('2d');
const winChart = new Chart(chartCtx, {
  type: 'line',
  data: {
    labels: ['초기'],
    datasets: [
      {
        label: '선공(빨강) 승률 %',
        data: [51.4],
        borderColor: '#f43f5e',
        backgroundColor: 'rgba(244, 63, 94, 0.14)',
        borderWidth: 2.5,
        pointRadius: 3.5,
        pointHoverRadius: 5,
        pointBackgroundColor: '#fb7185',
        fill: true,
        tension: 0.25,
      },
    ],
  },
  options: {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: { display: false },
      tooltip: {
        callbacks: {
          label: (ctx) => `선공 승률: ${ctx.parsed.y.toFixed(1)}% (후공 ${(100 - ctx.parsed.y).toFixed(1)}%)`,
        },
      },
    },
    scales: {
      y: {
        min: 0,
        max: 100,
        grid: { color: 'rgba(148, 163, 184, 0.12)' },
        ticks: {
          color: '#94a3b8',
          callback: (v) => v + '%',
          font: { size: 11 },
        },
      },
      x: {
        grid: { display: false },
        ticks: { color: '#94a3b8', font: { size: 11 } },
      },
    },
  },
});

function updateChart() {
  winChart.data.labels = winHistory.map(w => w.label);
  winChart.data.datasets[0].data = winHistory.map(w => Number(w.redWin.toFixed(1)));
  winChart.update('none');
}

// Canvas Sizing & Drawing
let boardPx = 420;
let pad = 26;
let cellPx = 52;

function resizeBoard() {
  const rect = boardCanvas.parentElement.getBoundingClientRect();
  const size = Math.max(260, Math.floor(rect.width));
  const dpr = window.devicePixelRatio || 1;
  boardCanvas.width = size * dpr;
  boardCanvas.height = size * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  boardPx = size;
  pad = Math.round(size * 0.065);
  cellPx = (size - pad * 2) / N;
  drawBoard();
}

function drawBoard() {
  ctx.clearRect(0, 0, boardPx, boardPx);

  // Coordinates labels
  ctx.fillStyle = '#64748b';
  ctx.font = `600 ${Math.max(10, Math.round(cellPx * 0.24))}px Inter, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let i = 0; i < N; i++) {
    ctx.fillText(COLS[i], pad + i * cellPx + cellPx / 2, pad * 0.45);
    ctx.fillText(String(N - i), pad * 0.45, pad + i * cellPx + cellPx / 2);
  }

  // Draw cells & territory ownership
  for (let r = 0; r < N; r++) {
    for (let c = 0; c < N; c++) {
      const x = pad + c * cellPx;
      const y = pad + r * cellPx;
      const owner = currentEval.cellOwner[r * N + c];
      if (owner === RED) {
        ctx.fillStyle = 'rgba(244, 63, 94, 0.22)';
      } else if (owner === BLUE) {
        ctx.fillStyle = 'rgba(59, 130, 246, 0.22)';
      } else {
        ctx.fillStyle = (r + c) % 2 === 0 ? '#111827' : '#0f172a';
      }
      ctx.fillRect(x, y, cellPx, cellPx);

      // Subtle grid lines
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
      ctx.lineWidth = 1;
      ctx.strokeRect(x, y, cellPx, cellPx);
    }
  }

  // Highlight valid destinations when a piece is selected
  if (selectedPieceId !== null && !pendingDest) {
    for (const d of validDestinations) {
      const x = pad + d.c * cellPx;
      const y = pad + d.r * cellPx;
      ctx.fillStyle = 'rgba(245, 158, 11, 0.22)';
      ctx.fillRect(x + 2, y + 2, cellPx - 4, cellPx - 4);
      ctx.beginPath();
      ctx.arc(x + cellPx / 2, y + cellPx / 2, cellPx * 0.14, 0, Math.PI * 2);
      ctx.fillStyle = '#fbbf24';
      ctx.fill();
    }
  }

  // Highlight pending destination & valid wall edges
  if (pendingDest) {
    const px = pad + pendingDest.c * cellPx;
    const py = pad + pendingDest.r * cellPx;
    ctx.fillStyle = 'rgba(245, 158, 11, 0.26)';
    ctx.fillRect(px + 2, py + 2, cellPx - 4, cellPx - 4);

    const wallThickness = Math.max(6, cellPx * 0.14);
    ctx.fillStyle = 'rgba(251, 191, 36, 0.85)';
    for (const dir of validWallDirs) {
      if (dir === 'T') ctx.fillRect(px + 3, py - wallThickness / 2, cellPx - 6, wallThickness);
      if (dir === 'B') ctx.fillRect(px + 3, py + cellPx - wallThickness / 2, cellPx - 6, wallThickness);
      if (dir === 'L') ctx.fillRect(px - wallThickness / 2, py + 3, wallThickness, cellPx - 6);
      if (dir === 'R') ctx.fillRect(px + cellPx - wallThickness / 2, py + 3, wallThickness, cellPx - 6);
    }
  }

  // Preview AI Recommended Move
  if (previewMove) {
    const fx = pad + previewMove.fromC * cellPx + cellPx / 2;
    const fy = pad + previewMove.fromR * cellPx + cellPx / 2;
    const tx = pad + previewMove.toC * cellPx + cellPx / 2;
    const ty = pad + previewMove.toR * cellPx + cellPx / 2;

    ctx.save();
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 3;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.moveTo(fx, fy);
    ctx.lineTo(tx, ty);
    ctx.stroke();
    ctx.restore();

    // Preview wall
    const wpx = pad + previewMove.toC * cellPx;
    const wpy = pad + previewMove.toR * cellPx;
    const wt = Math.max(6, cellPx * 0.15);
    ctx.fillStyle = '#fbbf24';
    if (previewMove.wallDir === 'T') ctx.fillRect(wpx + 2, wpy - wt / 2, cellPx - 4, wt);
    if (previewMove.wallDir === 'B') ctx.fillRect(wpx + 2, wpy + cellPx - wt / 2, cellPx - 4, wt);
    if (previewMove.wallDir === 'L') ctx.fillRect(wpx - wt / 2, wpy + 2, wt, cellPx - 4);
    if (previewMove.wallDir === 'R') ctx.fillRect(wpx + cellPx - wt / 2, wpy + 2, wt, cellPx - 4);
  }

  // Outer border
  ctx.strokeStyle = '#475569';
  ctx.lineWidth = 2.5;
  ctx.strokeRect(pad, pad, cellPx * N, cellPx * N);

  // Draw placed walls
  const wt = Math.max(5, cellPx * 0.13);
  for (let r = 0; r < N - 1; r++) {
    for (let c = 0; c < N; c++) {
      const w = state.hWalls[r][c];
      if (w !== 0) {
        ctx.fillStyle = w === RED ? '#f43f5e' : '#3b82f6';
        const wx = pad + c * cellPx;
        const wy = pad + (r + 1) * cellPx - wt / 2;
        ctx.beginPath();
        ctx.roundRect(wx + 1, wy, cellPx - 2, wt, 3);
        ctx.fill();
      }
    }
  }
  for (let r = 0; r < N; r++) {
    for (let c = 0; c < N - 1; c++) {
      const w = state.vWalls[r][c];
      if (w !== 0) {
        ctx.fillStyle = w === RED ? '#f43f5e' : '#3b82f6';
        const wx = pad + (c + 1) * cellPx - wt / 2;
        const wy = pad + r * cellPx;
        ctx.beginPath();
        ctx.roundRect(wx, wy + 1, wt, cellPx - 2, 3);
        ctx.fill();
      }
    }
  }

  // Draw pieces
  for (let i = 0; i < state.pieces.length; i++) {
    const p = state.pieces[i];
    const isSelected = p.id === selectedPieceId;
    const drawR = isSelected && pendingDest ? pendingDest.r : p.r;
    const drawC = isSelected && pendingDest ? pendingDest.c : p.c;
    const cx = pad + drawC * cellPx + cellPx / 2;
    const cy = pad + drawR * cellPx + cellPx / 2;
    const rad = cellPx * 0.31;

    ctx.save();
    if (isSelected) {
      ctx.shadowColor = '#fbbf24';
      ctx.shadowBlur = 12;
    }
    ctx.fillStyle = p.player === RED ? '#e11d48' : '#2563eb';
    ctx.strokeStyle = isSelected ? '#fde047' : '#f8fafc';
    ctx.lineWidth = isSelected ? 3 : 2;

    if (p.type === SQUARE) {
      const side = rad * 1.75;
      ctx.beginPath();
      ctx.roundRect(cx - side / 2, cy - side / 2, side, side, 5);
      ctx.fill();
      ctx.stroke();
      // Inner symbol
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.font = `700 ${Math.max(9, Math.round(cellPx * 0.21))}px Inter, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('직', cx, cy + 0.5);
    } else {
      ctx.beginPath();
      ctx.arc(cx, cy, rad, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.font = `700 ${Math.max(9, Math.round(cellPx * 0.21))}px Inter, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('꺾', cx, cy + 0.5);
    }
    ctx.restore();
  }
}

function isHumanTurn() {
  if (currentEval.separated) return false;
  const mode = modeSelect.value;
  if (mode === 'review') return true;
  if (mode === 'ai-ai') return false;
  if (mode === 'human-ai') return state.turn === RED;
  if (mode === 'ai-human') return state.turn === BLUE;
  return true;
}

function updateUIStatus() {
  currentEval = evaluateBoard(state);
  redScoreEl.textContent = currentEval.redArea;
  blueScoreEl.textContent = currentEval.blueArea;
  confirmedDiffText.textContent = `${currentEval.redArea} vs ${currentEval.blueArea}`;
  reachText.textContent = `${currentEval.redReach} vs ${currentEval.blueReach}`;
  moveCountBadge.textContent = `${state.moveCount}수`;

  undoBtn.disabled = history.length === 0;
  redoBtn.disabled = redoStack.length === 0;
  cancelSelectBtn.classList.toggle('hidden', selectedPieceId === null);

  if (currentEval.separated) {
    turnBadge.className = 'inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-300 text-xs sm:text-sm font-semibold';
    turnBadge.innerHTML = `<span class="w-2.5 h-2.5 rounded-full bg-amber-400"></span><span>대국 종료</span>`;
    stepHintEl.querySelector('span').textContent = '모든 말이 벽으로 분리되어 게임이 종료되었습니다.';
  } else if (state.turn === RED) {
    turnBadge.className = 'inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs sm:text-sm font-semibold';
    turnBadge.innerHTML = `<span class="w-2.5 h-2.5 rounded-full bg-rose-500"></span><span>선공(빨강) 차례</span>`;
  } else {
    turnBadge.className = 'inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-blue-500/15 border border-blue-500/30 text-blue-300 text-xs sm:text-sm font-semibold';
    turnBadge.innerHTML = `<span class="w-2.5 h-2.5 rounded-full bg-blue-500"></span><span>후공(파랑) 차례</span>`;
  }

  if (!currentEval.separated) {
    if (!isHumanTurn()) {
      stepHintEl.querySelector('span').textContent = 'AI가 다음 수를 계산 중입니다...';
    } else if (pendingDest) {
      stepHintEl.querySelector('span').textContent = `${coordLabel(pendingDest.r, pendingDest.c)} 주변의 노란 테두리를 눌러 벽을 세우세요.`;
    } else if (selectedPieceId !== null) {
      stepHintEl.querySelector('span').textContent = '노란 점으로 표시된 이동 가능 칸을 클릭하세요.';
    } else {
      stepHintEl.querySelector('span').textContent = '이동할 내 말을 클릭하세요. (■ 직진 1~2칸 / ● 꺾어 2칸)';
    }
  }

  drawBoard();
}

function renderMoveLog() {
  if (history.length === 0) {
    moveLogList.innerHTML = '<div class="text-slate-500 py-2 text-center">아직 둔 수가 없습니다.</div>';
    return;
  }
  moveLogList.innerHTML = history
    .slice()
    .reverse()
    .map((item, idx) => {
      const num = history.length - idx;
      const isRed = item.player === RED;
      return `
        <div class="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-slate-950/60 border border-slate-800/80">
          <div class="flex items-center gap-2">
            <span class="font-mono text-slate-500 w-6">${num}.</span>
            <span class="w-2 h-2 rounded-full ${isRed ? 'bg-rose-500' : 'bg-blue-500'}"></span>
            <span class="text-slate-200 font-medium">${item.desc}</span>
          </div>
          <span class="text-xs font-mono ${item.redWinRate >= 50 ? 'text-rose-400' : 'text-blue-400'}">선공 ${item.redWinRate.toFixed(1)}%</span>
        </div>
      `;
    })
    .join('');
}

function renderTopMoves(topMoves) {
  if (!topMoves || topMoves.length === 0) {
    topMovesList.innerHTML = '<div class="text-slate-500 py-2 text-center">표시할 추천 수가 없습니다.</div>';
    return;
  }
  topMovesList.innerHTML = topMoves
    .map((tm, idx) => {
      const m = tm.move;
      const icon = m.pieceType === SQUARE ? '■' : '●';
      const desc = `${icon} ${coordLabel(m.fromR, m.fromC)} → ${coordLabel(m.toR, m.toC)} [벽: ${wallDirLabel(m.wallDir)}]`;
      return `
        <div class="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-950/70 border border-slate-800 hover:border-amber-500/50 transition">
          <div class="flex items-center gap-2 min-w-0">
            <span class="w-5 h-5 rounded-md bg-amber-500/15 text-amber-300 font-bold flex items-center justify-center shrink-0">${idx + 1}</span>
            <span class="font-medium text-slate-200 truncate">${desc}</span>
          </div>
          <div class="flex items-center gap-2 shrink-0">
            <span class="font-mono font-bold text-amber-300">${tm.playerWinRate.toFixed(1)}%</span>
            <button data-preview-idx="${idx}" class="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-xs text-slate-300">미리보기</button>
            <button data-play-idx="${idx}" class="px-2 py-1 rounded bg-amber-500 hover:bg-amber-400 text-xs font-semibold text-slate-950">두기</button>
          </div>
        </div>
      `;
    })
    .join('');

  topMovesList.querySelectorAll('[data-preview-idx]').forEach(btn => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.getAttribute('data-preview-idx'));
      previewMove = topMoves[idx].move;
      drawBoard();
    });
  });

  topMovesList.querySelectorAll('[data-play-idx]').forEach(btn => {
    btn.addEventListener('click', () => {
      if (currentEval.separated) return;
      const idx = Number(btn.getAttribute('data-play-idx'));
      executeMove(topMoves[idx].move);
    });
  });
}

function triggerAnalysis(autoPlayIfAI = true) {
  currentAnalysisToken.cancelled = true;
  currentAnalysisToken = { cancelled: false };
  const token = currentAnalysisToken;
  const sims = Number(simSelect.value);

  isAnalyzing = true;
  aiStatusText.textContent = `MCTS 탐색 중 (0/${sims})...`;

  runMCTSChunked(
    state,
    sims,
    (done, total) => {
      if (token.cancelled) return;
      aiStatusText.textContent = `MCTS 탐색 중 (${done}/${total})...`;
    },
    (res) => {
      if (token.cancelled) return;
      isAnalyzing = false;
      aiStatusText.textContent = `분석 완료`;
      simCountText.textContent = `${res.simulations}회`;

      const rWin = Math.max(0, Math.min(100, res.redWinRate));
      const bWin = 100 - rWin;
      redWinText.textContent = rWin.toFixed(1) + '%';
      blueWinText.textContent = bWin.toFixed(1) + '%';
      redWinBar.style.width = rWin.toFixed(1) + '%';

      // Update latest history / chart point with analyzed win rate
      if (winHistory.length > 0 && winHistory[winHistory.length - 1].moveNum === state.moveCount) {
        winHistory[winHistory.length - 1].redWin = rWin;
      } else {
        winHistory.push({ moveNum: state.moveCount, label: `${state.moveCount}수`, redWin: rWin });
      }
      if (history.length > 0 && history[history.length - 1].moveNum === state.moveCount) {
        history[history.length - 1].redWinRate = rWin;
        renderMoveLog();
      }
      updateChart();
      renderTopMoves(res.topMoves);

      // Auto play if AI's turn
      if (autoPlayIfAI && !res.evalInfo.separated && !isHumanTurn() && res.topMoves.length > 0) {
        clearTimeout(aiThinkingTimer);
        aiThinkingTimer = setTimeout(() => {
          if (!token.cancelled && !isHumanTurn() && !evaluateBoard(state).separated) {
            executeMove(res.topMoves[0].move);
          }
        }, 320);
      }
    },
    token
  );
}

function executeMove(m) {
  const movingPlayer = state.turn;
  const icon = m.pieceType === SQUARE ? '■' : '●';
  const desc = `${icon} ${coordLabel(m.fromR, m.fromC)} → ${coordLabel(m.toR, m.toC)} (벽: ${wallDirLabel(m.wallDir)})`;

  const prevSnapshot = cloneState(state);
  applyMoveInPlace(state, m);
  SoundFX.play('wall');

  selectedPieceId = null;
  validDestinations = [];
  pendingDest = null;
  validWallDirs = [];
  previewMove = null;
  redoStack = [];

  const ev = evaluateBoard(state);
  let estWin = winHistory[winHistory.length - 1]?.redWin ?? 50;
  if (ev.separated) {
    estWin = ev.winner === RED ? 100 : ev.winner === BLUE ? 0 : 50;
  }

  history.push({
    moveNum: state.moveCount,
    player: movingPlayer,
    desc,
    prevState: prevSnapshot,
    afterState: cloneState(state),
    redWinRate: estWin,
  });

  winHistory.push({
    moveNum: state.moveCount,
    label: `${state.moveCount}수`,
    redWin: estWin,
  });

  updateUIStatus();
  renderMoveLog();
  updateChart();

  if (ev.separated) {
    SoundFX.play('win');
    showGameOver(ev);
  } else {
    triggerAnalysis(true);
  }
}

function showGameOver(ev) {
  const winnerLabel =
    ev.winner === RED
      ? '선공(빨강) 승리!'
      : ev.winner === BLUE
      ? '후공(파랑) 승리!'
      : '무승부!';
  gameOverTitle.textContent = winnerLabel;
  gameOverDesc.textContent = `최종 영역: 빨강 ${ev.redArea}칸 vs 파랑 ${ev.blueArea}칸 (최대 단일 영역 ${ev.maxRedComp} vs ${ev.maxBlueComp})`;
  gameOverModal.classList.remove('hidden');
}

// Board Click Interaction
boardCanvas.addEventListener('click', (e) => {
  if (!isHumanTurn() || currentEval.separated) return;
  const rect = boardCanvas.getBoundingClientRect();
  const x = e.clientX - rect.left;
  const y = e.clientY - rect.top;

  // If waiting for wall placement around pendingDest
  if (pendingDest) {
    const px = pad + pendingDest.c * cellPx;
    const py = pad + pendingDest.r * cellPx;
    const cx = px + cellPx / 2;
    const cy = py + cellPx / 2;
    const dx = x - cx;
    const dy = y - cy;

    // Check if user clicked inside or near one of the 4 edges of pendingDest
    if (Math.abs(dx) <= cellPx * 0.78 && Math.abs(dy) <= cellPx * 0.78) {
      let chosenDir = null;
      if (Math.abs(dx) > Math.abs(dy)) {
        chosenDir = dx > 0 ? 'R' : 'L';
      } else {
        chosenDir = dy > 0 ? 'B' : 'T';
      }
      if (validWallDirs.includes(chosenDir)) {
        const p = state.pieces[selectedPieceId];
        executeMove({
          pieceId: p.id,
          pieceType: p.type,
          fromR: p.r,
          fromC: p.c,
          toR: pendingDest.r,
          toC: pendingDest.c,
          wallDir: chosenDir,
        });
        return;
      }
    }
    // Clicking elsewhere cancels destination selection
    pendingDest = null;
    validWallDirs = [];
    updateUIStatus();
    return;
  }

  // Cell coordinate
  const c = Math.floor((x - pad) / cellPx);
  const r = Math.floor((y - pad) / cellPx);
  if (r < 0 || r >= N || c < 0 || c >= N) return;

  // Check if clicking one of validDestinations
  if (selectedPieceId !== null) {
    const matchDest = validDestinations.find(d => d.r === r && d.c === c);
    if (matchDest) {
      pendingDest = matchDest;
      validWallDirs = getValidWallsAt(state, matchDest.r, matchDest.c);
      SoundFX.play('move');
      updateUIStatus();
      return;
    }
  }

  // Check if clicking own piece
  const clickedPiece = pieceAt(state, r, c);
  if (clickedPiece && clickedPiece.player === state.turn) {
    selectedPieceId = clickedPiece.id;
    validDestinations = getValidDestinations(state, clickedPiece);
    pendingDest = null;
    previewMove = null;
    SoundFX.play('select');
    updateUIStatus();
  } else {
    selectedPieceId = null;
    validDestinations = [];
    updateUIStatus();
  }
});

// Buttons & Modals
cancelSelectBtn.addEventListener('click', () => {
  selectedPieceId = null;
  validDestinations = [];
  pendingDest = null;
  validWallDirs = [];
  updateUIStatus();
});

undoBtn.addEventListener('click', () => {
  if (history.length === 0) return;
  currentAnalysisToken.cancelled = true;
  clearTimeout(aiThinkingTimer);
  const last = history.pop();
  redoStack.push(last);
  state = cloneState(last.prevState);
  if (winHistory.length > 1) winHistory.pop();
  selectedPieceId = null;
  validDestinations = [];
  pendingDest = null;
  previewMove = null;
  updateUIStatus();
  renderMoveLog();
  updateChart();
  triggerAnalysis(false);
});

redoBtn.addEventListener('click', () => {
  if (redoStack.length === 0) return;
  currentAnalysisToken.cancelled = true;
  clearTimeout(aiThinkingTimer);
  const next = redoStack.pop();
  history.push(next);
  state = cloneState(next.afterState);
  winHistory.push({
    moveNum: state.moveCount,
    label: `${state.moveCount}수`,
    redWin: next.redWinRate,
  });
  selectedPieceId = null;
  validDestinations = [];
  pendingDest = null;
  previewMove = null;
  updateUIStatus();
  renderMoveLog();
  updateChart();
  triggerAnalysis(false);
});

function resetGame() {
  currentAnalysisToken.cancelled = true;
  clearTimeout(aiThinkingTimer);
  state = createInitialState();
  history = [];
  redoStack = [];
  winHistory = [{ moveNum: 0, label: '초기', redWin: 51.4 }];
  selectedPieceId = null;
  validDestinations = [];
  pendingDest = null;
  validWallDirs = [];
  previewMove = null;
  gameOverModal.classList.add('hidden');
  updateUIStatus();
  renderMoveLog();
  updateChart();
  triggerAnalysis(true);
}

resetBtn.addEventListener('click', resetGame);
playAgainBtn.addEventListener('click', resetGame);
closeGameOverBtn.addEventListener('click', () => gameOverModal.classList.add('hidden'));

analyzeNowBtn.addEventListener('click', () => triggerAnalysis(false));
modeSelect.addEventListener('change', () => {
  updateUIStatus();
  if (!isHumanTurn() && !currentEval.separated) {
    triggerAnalysis(true);
  }
});

soundToggleBtn.addEventListener('click', () => {
  SoundFX.enabled = !SoundFX.enabled;
  soundIcon.setAttribute('data-lucide', SoundFX.enabled ? 'volume-2' : 'volume-x');
  soundIcon.classList.toggle('text-emerald-400', SoundFX.enabled);
  soundIcon.classList.toggle('text-slate-500', !SoundFX.enabled);
  lucide.createIcons();
});

rulesBtn.addEventListener('click', () => rulesModal.classList.remove('hidden'));
closeRulesBtn.addEventListener('click', () => rulesModal.classList.add('hidden'));
confirmRulesBtn.addEventListener('click', () => rulesModal.classList.add('hidden'));

// Init
window.addEventListener('resize', resizeBoard);
window.onload = () => {
  lucide.createIcons();
  resizeBoard();
  updateUIStatus();
  renderMoveLog();
  updateChart();
  triggerAnalysis(true);
};
