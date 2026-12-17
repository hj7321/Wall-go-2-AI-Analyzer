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
let isAIPaused = false;
let currentMode = 'human-ai';
let pendingConfirmAction = null;

const MODE_LABELS = {
  'human-ai': '사람(선공) vs AI(후공)',
  'ai-human': 'AI(선공) vs 사람(후공)',
  review: '자유 복기 (양쪽 직접 두기)',
  'ai-ai': 'AI vs AI 자동 대국',
};

function isGameInProgress() {
  return history.length > 0 || selectedPieceId !== null || pendingDest !== null;
}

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
const aiMatchControls = document.getElementById('aiMatchControls');
const aiSpeedSelect = document.getElementById('aiSpeedSelect');
const aiPauseBtn = document.getElementById('aiPauseBtn');
const aiPauseIcon = document.getElementById('aiPauseIcon');
const aiPauseLabel = document.getElementById('aiPauseLabel');

// Chart.js Initialization
if (typeof Chart !== 'undefined') {
  Chart.defaults.font.family = "'SUIT', -apple-system, BlinkMacSystemFont, sans-serif";
}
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
  ctx.font = `600 ${Math.max(10, Math.round(cellPx * 0.24))}px 'SUIT', sans-serif`;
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
      ctx.font = `700 ${Math.max(9, Math.round(cellPx * 0.21))}px 'SUIT', sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('직', cx, cy + 0.5);
    } else {
      ctx.beginPath();
      ctx.arc(cx, cy, rad, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.font = `700 ${Math.max(9, Math.round(cellPx * 0.21))}px 'SUIT', sans-serif`;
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
        const isAIVsAI = modeSelect.value === 'ai-ai';
        if (isAIVsAI && isAIPaused) {
          aiStatusText.textContent = '일시정지됨';
          return;
        }
        const delayMs = isAIVsAI ? Number(aiSpeedSelect.value || 2000) : 320;
        clearTimeout(aiThinkingTimer);
        aiThinkingTimer = setTimeout(() => {
          if (isAIVsAI && isAIPaused) return;
          if (!token.cancelled && !isHumanTurn() && !evaluateBoard(state).separated) {
            executeMove(res.topMoves[0].move);
          }
        }, delayMs);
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
  isAIPaused = false;
  currentMode = modeSelect.value;
  syncAIMatchControls();
  gameOverModal.classList.add('hidden');
  updateUIStatus();
  renderMoveLog();
  updateChart();
  triggerAnalysis(true);
}

const confirmModal = document.getElementById('confirmModal');
const confirmModalIcon = document.getElementById('confirmModalIcon');
const confirmModalTitle = document.getElementById('confirmModalTitle');
const confirmModalMessage = document.getElementById('confirmModalMessage');
const confirmCancelBtn = document.getElementById('confirmCancelBtn');
const confirmOkBtn = document.getElementById('confirmOkBtn');

function openConfirmModal({ title, message, confirmText = '확인', variant = 'danger', onConfirm }) {
  confirmModalTitle.textContent = title;
  confirmModalMessage.textContent = message;
  confirmOkBtn.textContent = confirmText;

  if (variant === 'info') {
    confirmModalIcon.className = 'inline-flex items-center justify-center w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-300 shrink-0';
    confirmModalIcon.innerHTML = '<i data-lucide="alert-circle" class="w-5 h-5"></i>';
    confirmOkBtn.className = 'px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-sm font-bold text-slate-950 shadow-sm transition';
  } else {
    confirmModalIcon.className = 'inline-flex items-center justify-center w-9 h-9 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-300 shrink-0';
    confirmModalIcon.innerHTML = '<i data-lucide="rotate-ccw" class="w-5 h-5"></i>';
    confirmOkBtn.className = 'px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-sm font-bold text-white shadow-sm transition';
  }
  if (typeof lucide !== 'undefined') lucide.createIcons();

  pendingConfirmAction = onConfirm;
  confirmModal.classList.remove('hidden');
}

function closeConfirmModal() {
  confirmModal.classList.add('hidden');
  pendingConfirmAction = null;
}

resetBtn.addEventListener('click', () => {
  openConfirmModal({
    title: '새 게임을 시작할까요?',
    message: '현재 진행 중인 바둑판, 승률 변화 그래프, 기보(수순 기록)가 모두 초기화됩니다.',
    confirmText: '새 게임 시작',
    variant: 'danger',
    onConfirm: resetGame,
  });
});

confirmCancelBtn.addEventListener('click', closeConfirmModal);
confirmOkBtn.addEventListener('click', () => {
  const fn = pendingConfirmAction;
  closeConfirmModal();
  if (typeof fn === 'function') fn();
});
confirmModal.addEventListener('click', (e) => {
  if (e.target === confirmModal) closeConfirmModal();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !confirmModal.classList.contains('hidden')) {
    closeConfirmModal();
  }
});
playAgainBtn.addEventListener('click', resetGame);
closeGameOverBtn.addEventListener('click', () => gameOverModal.classList.add('hidden'));

analyzeNowBtn.addEventListener('click', () => triggerAnalysis(false));
function syncAIMatchControls() {
  const isAIVsAI = modeSelect.value === 'ai-ai';
  aiMatchControls.classList.toggle('hidden', !isAIVsAI);
  if (!isAIVsAI) {
    isAIPaused = false;
  }
  aiPauseIcon.setAttribute('data-lucide', isAIPaused ? 'play' : 'pause');
  aiPauseLabel.textContent = isAIPaused ? '계속 진행' : '일시정지';
  if (typeof lucide !== 'undefined') lucide.createIcons();
}

aiPauseBtn.addEventListener('click', () => {
  if (modeSelect.value !== 'ai-ai') return;
  isAIPaused = !isAIPaused;
  if (isAIPaused) {
    clearTimeout(aiThinkingTimer);
    aiStatusText.textContent = '일시정지됨';
  } else if (!currentEval.separated) {
    triggerAnalysis(true);
  }
  syncAIMatchControls();
});

function applyModeChange(nextMode) {
  currentMode = nextMode;
  modeSelect.value = nextMode;
  clearTimeout(aiThinkingTimer);
  isAIPaused = false;
  syncAIMatchControls();
  updateUIStatus();
  if (!isHumanTurn() && !currentEval.separated) {
    triggerAnalysis(true);
  }
}

modeSelect.addEventListener('change', (e) => {
  const nextMode = e.target.value;
  if (nextMode === currentMode) return;
  if (!isGameInProgress()) {
    applyModeChange(nextMode);
    return;
  }
  e.target.value = currentMode;
  openConfirmModal({
    title: '게임 모드를 변경할까요?',
    message: `「${MODE_LABELS[nextMode]}」 모드로 전환합니다. 현재 진행 중인 판은 초기화되지 않고 그대로 이어지며, AI 차례라면 즉시 AI가 응수합니다.`,
    confirmText: '모드 변경',
    variant: 'info',
    onConfirm: () => applyModeChange(nextMode),
  });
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
  initHelpTooltips();
  syncAIMatchControls();
  resizeBoard();
  updateUIStatus();
  renderMoveLog();
  updateChart();
  triggerAnalysis(true);
};

// Smart Help Tooltips (Hover to preview, Click `?` to pin)
const HELP_CONTENT = {
  gameMode: {
    title: '게임 모드 4가지 차이',
    body:
      '<p><strong class="tip-key-1">• 사람(선공) vs AI(후공)</strong>: 내가 빨강(선공)을 잡고, 파랑(후공) 차례는 <strong class="tip-plain">AI가 자동 응수</strong>합니다.</p>' +
      '<p><strong class="tip-key-2">• AI(선공) vs 사람(후공)</strong>: 내가 파랑(후공)을 잡고, 빨강(선공) 차례는 <strong class="tip-plain">AI가 자동 응수</strong>합니다.</p>' +
      '<p><strong class="tip-key-3">• 자유 복기 (양쪽 직접 두기)</strong>: 빨강·파랑 양쪽 수를 모두 직접 놓으며 <strong class="tip-plain">수순 복기·실험</strong>을 할 수 있는 모드입니다.</p>' +
      '<p><strong class="tip-key-4">• AI vs AI 자동 대국</strong>: 양쪽 모두 <strong class="tip-plain">AI가 자동으로 대국</strong>을 진행합니다.</p>' +
      '<p class="pt-1.5 mt-1.5 border-t border-slate-800 text-xs text-slate-400">※ <strong class="tip-plain">AI 자동 응수 기준</strong>: 탐색에서 <strong class="tip-plain">방문 횟수</strong>가 가장 많고(동률 시 승률 우선) 신뢰도가 높은 최선 후보 1위(<code>topMoves[0]</code>)를 둡니다.</p>',
  },
  analyzeNow: {
    title: '누를 때마다 결과가 바뀌는 이유',
    body:
      '<p>이 버튼은 매번 <strong>무작위 MCTS 시뮬레이션</strong>을 새로 돌려 현재 판의 예상 승률과 추천 수를 다시 계산하고, 현재 수순의 그래프 값을 덮어씁니다.</p>' +
      '<p>벽바둑 2는 한 턴의 경우의 수가 매우 많아 <strong>220~450회</strong>에서는 소폭의 편차가 생길 수 있습니다. 더 일관된 결과를 원하면 상단에서 <strong>정밀 분석(850회)</strong>을 선택하세요.</p>',
  },
  simDepth: {
    title: 'AI 분석 깊이 (MCTS 시뮬레이션 횟수)',
    body:
      '<p><strong class="tip-key-1">• 빠른 분석 (220회)</strong>: 응답 속도가 가장 빨라 <strong class="tip-plain">가벼운 대국이나 초반 탐색</strong>에 적합합니다.</p>' +
      '<p><strong class="tip-key-2">• 표준 분석 (450회)</strong>: 속도와 정확도의 균형을 맞춘 <strong class="tip-plain">기본 추천 설정</strong>입니다.</p>' +
      '<p><strong class="tip-key-3">• 정밀 분석 (850회)</strong>: 더 많은 가상 대국을 돌려 <strong class="tip-plain">승률 변동이 줄고 수 읽기가 정교</strong>해지지만 계산 시간이 조금 더 걸립니다.</p>',
  },
  winRate: {
    title: '실시간 예상 승률 & 하단 지표',
    body:
      '<p>MCTS 시뮬레이션 결과로 계산한 <strong>선공(빨강) vs 후공(파랑) 승률</strong>입니다.</p>' +
      '<p><strong class="tip-key-1">• 확정 영역</strong>: 벽으로 완전히 분리되어 현재 확보한 영역 칸 수 차이입니다.</p>' +
      '<p><strong class="tip-key-2">• 이동 가능 칸(활동성)</strong>: 양쪽 말이 도달할 수 있는 열린 칸 수로, 높을수록 후반 전개에 유리합니다.</p>' +
      '<p><strong class="tip-key-3">• AI 시뮬레이션</strong>: 이번 분석에서 실제로 실행한 가상 대국 횟수입니다.</p>',
  },
  winChart: {
    title: '수순별 승률 변화 그래프',
    body:
      '<p>매 수가 진행될 때마다 <strong>선공(빨강)의 예상 승률 추이</strong>를 꺾은선으로 보여줍니다.</p>' +
      '<p>선이 <strong>50% 위</strong>로 올라가면 빨강 유리, <strong>아래</strong>로 내려가면 파랑 유리입니다. 급격히 꺾인 수순이 그 판의 <strong>승부처</strong>입니다.</p>',
  },
  topMoves: {
    title: 'AI 추천 최선의 수 (Top 3)',
    body:
      '<p>이번 탐색에서 AI가 <strong>가장 많이 검증한 상위 3개 후보 수</strong>(방문 횟수 우선, 동률 시 승률 우선)입니다.</p>' +
      '<p>항목에 마우스를 올리거나 클릭하면 바둑판에 <strong>예상 이동·벽 위치 미리보기</strong>가 표시되며, <strong>두기</strong> 버튼을 누르면 해당 수가 바로 실행됩니다.</p>',
  },
};

let pinnedHelpIcon = null;

function positionTooltip(anchorEl) {
  const tip = document.getElementById('smartTooltip');
  const rect = anchorEl.getBoundingClientRect();
  const tipRect = tip.getBoundingClientRect();
  const margin = 8;

  let top = rect.bottom + margin;
  if (top + tipRect.height > window.innerHeight - 10) {
    top = Math.max(10, rect.top - tipRect.height - margin);
  }
  let left = rect.left - tipRect.width / 2 + rect.width / 2;
  if (left + tipRect.width > window.innerWidth - 12) {
    left = window.innerWidth - tipRect.width - 12;
  }
  if (left < 12) left = 12;

  tip.style.top = `${top}px`;
  tip.style.left = `${left}px`;
}

function showHelpTooltip(iconEl) {
  const key = iconEl.getAttribute('data-help-key');
  const data = HELP_CONTENT[key];
  if (!data) return;

  const tip = document.getElementById('smartTooltip');
  document.getElementById('smartTooltipTitle').textContent = data.title;
  document.getElementById('smartTooltipBody').innerHTML = data.body;

  tip.classList.remove('hidden');
  positionTooltip(iconEl);
}

function hideHelpTooltip() {
  document.getElementById('smartTooltip').classList.add('hidden');
  if (pinnedHelpIcon) {
    pinnedHelpIcon.classList.remove('is-pinned');
    pinnedHelpIcon = null;
  }
}

function initHelpTooltips() {
  const icons = document.querySelectorAll('.help-icon');
  const tip = document.getElementById('smartTooltip');

  icons.forEach((icon) => {
    icon.addEventListener('mouseenter', () => {
      if (pinnedHelpIcon && pinnedHelpIcon !== icon) return;
      showHelpTooltip(icon);
    });
    icon.addEventListener('mouseleave', () => {
      if (pinnedHelpIcon) return;
      tip.classList.add('hidden');
    });
    icon.addEventListener('click', (e) => {
      e.stopPropagation();
      if (pinnedHelpIcon === icon) {
        hideHelpTooltip();
      } else {
        if (pinnedHelpIcon) pinnedHelpIcon.classList.remove('is-pinned');
        pinnedHelpIcon = icon;
        icon.classList.add('is-pinned');
        showHelpTooltip(icon);
      }
    });
  });

  tip.addEventListener('click', (e) => e.stopPropagation());
  document.addEventListener('click', () => {
    if (pinnedHelpIcon) hideHelpTooltip();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && pinnedHelpIcon) hideHelpTooltip();
  });
}
