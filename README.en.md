# Wall Go II AI Win-Rate Analyzer

<img src="assets/full-screenshot.png" alt="Full screenshot of Wall Go II AI Win-Rate Analyzer" width="800" />

An implementation of **Wall Go II (벽바둑 2)**—the 7×7 board game featured as the Day 4 Prison Match in _The Devil's Plan: Dead Again_—paired with an **MCTS (Monte Carlo Tree Search) + heuristic rollout** engine that tracks real-time **RED (first) / BLUE (second) win-rate shifts** and recommends the **Top 3 moves** on every turn.

🌐 **Play Online:** [https://hj7321.github.io/Wall-go-2-AI-Analyzer/](https://hj7321.github.io/Wall-go-2-AI-Analyzer/)

## Table of Contents

- [Key Features](#Key-Features)
- [How MCTS AI Works & How It's Built Into This App](#How-MCTS-AI-Works-&-How-It's-Built-Into-This-App)
- [Project Structure](#Project-Structure)
- [How to Run](#How-to-Run)

## Key Features

- **Official Wall Go II Rules (2-Player Edition)**
  - **1v1 (2-Player) Ruleset Only**: Built for 2-player matches, so **the "Wall Break" rule used in 3-player matches is not included.**
  - **Square Piece**: Moves **1 or 2 squares** orthogonally in a straight line (cannot pass through walls or other pieces).
  - **Circle Piece**: Moves **1 square orthogonally, then turns 90° and moves 1 square** (2-step L-shaped move).
  - **Territory Scoring**: Places a wall on an adjacent open edge after moving. Once all RED and BLUE pieces are completely separated by walls, the player with the larger total enclosed area wins (tie-breaker: largest single connected territory).
- **Real-Time Win-Rate Chart & Top 3 Move Recommendations**
  - Tracks turn-by-turn win probability shifts using an interactive Chart.js line chart with adjustable AI simulation counts.
  - Supports Undo / Redo, AI vs. Human, AI vs. AI spectator mode, and starting piece layout presets.
- **Python CLI & Automated Tests Included**
  - Run AI self-play matches and print turn-by-turn win-rate logs directly in the terminal via `python/cli.py`.

## How MCTS AI Works & How It's Built Into This App

### What Is MCTS (Monte Carlo Tree Search)?

**MCTS (Monte Carlo Tree Search)** is a search algorithm that, instead of exhaustively evaluating every possible future game state, repeatedly runs hundreds or thousands of fast simulated playouts starting from promising moves to statistically identify the move with the highest win rate. It is also well known as the core search technique behind AlphaGo.

In a game like Wall Go II, every turn branches into dozens of `(piece × destination × 4-way wall)` combinations, causing the search space to grow exponentially within just a few plies. MCTS solves this by repeating the **4-step loop** below to estimate realistic win probabilities and top moves in a short amount of time:

1. **Selection**: Traverses down the existing search tree using the UCB1 formula to balance **exploiting high-win-rate moves** and **exploring less-visited moves**.
2. **Expansion**: Adds one untried legal move from the selected node as a new child node in the tree.
3. **Simulation**: Runs a fast simulated playout from that board state until the game ends (or reaches the depth limit) to evaluate the outcome.
4. **Backpropagation**: Propagates the simulation result (`1.0` for RED win, `0.5` for draw, `0.0` for BLUE win) back up to the root node, updating visit counts and cumulative win rates.

### Core Design in This Project (`src/mcts.js`, `python/mcts_ai.py`)

- **Wall Go II Heuristic Rollout (Semi-Smart Playout)**: Purely random playouts can drag games out with unrealistic moves, so candidate moves sampled during rollouts receive bonus weights for **center control** and **placing walls adjacent to opponent pieces**.
- **Territory & Reachability Evaluation**: If all pieces become separated by walls during a simulation, the exact enclosed area immediately determines the winner. When the rollout reaches the depth cap, **enclosed territory difference (`redArea - blueArea`)** and **reachable open cells (`redReach - blueReach`)** are passed through a sigmoid function to estimate win probability.
- **Non-Blocking Chunked Execution in the Browser**: The web UI runs simulations in chunks of `45` (`setTimeout`) so the interface stays responsive while updating progress, the Chart.js win-rate curve, and the **Top 3 AI recommendations** in real time.

## Project Structure

```text
wall-go-2-ai-analyzer/
├── index.html               # Web app entry point (runs without any build step)
├── src/
│   ├── styles.css           # Custom styles
│   ├── sound.js             # Web Audio API sound effects
│   ├── engine.js            # 7×7 Wall Go II rules & BFS territory scoring engine
│   ├── mcts.js              # Chunked async MCTS win-rate analyzer
│   └── app.js               # UI controller & Chart.js win-rate chart
├── python/
│   ├── wallgo2_engine.py    # Python 7×7 Wall Go II engine
│   ├── mcts_ai.py           # Python MCTS win-rate evaluator
│   └── cli.py               # Terminal CLI runner
├── tests/
│   └── test_engine.py       # Python engine & AI unit tests
├── .gitignore
├── LICENSE
├── README.md
└── README.en.md
```

## How to Run

### 1. Web App (Local & GitHub Pages)

Runs directly with no build step (`npm run build`, etc.) or backend server required.

- **Option A: Open `index.html` Directly**
  - Double-click `index.html` in the project folder to open it in your browser and start using it immediately.
- **Option B: Run via a Local Static Server**
  - Run one of the commands below in your terminal, then open **`http://127.0.0.1:8000`** (or `http://localhost:8000`) in your browser.

  ```bash
  # Windows
  python -m http.server 8000 --bind 127.0.0.1

  # macOS / Linux
  python3 -m http.server 8000 --bind 127.0.0.1
  ```

  > 💡 If you run without `--bind 127.0.0.1`, the terminal may print `http://[::]:8000/`. That is a listen-all indicator rather than a clickable address—enter `http://localhost:8000` directly in your browser's address bar.

### 2. Python CLI & Tests

Uses only the Python 3.9+ standard library—no external packages are required. (On macOS/Linux, use `python3` instead of `python`.)

- **Run Tests (`tests/test_engine.py`)**: Automated checks that verify Square/Circle movement rules, wall-separated territory scoring, and MCTS win-rate evaluation (`OK` status) whenever you modify the code.
- **Python CLI (`python/cli.py`)**: A command-line tool that runs fast AI-vs-AI self-play in the terminal without opening a browser and prints turn-by-turn win-rate logs such as `"Turn 01 (RED) ... | RED 50.2% vs BLUE 49.8%"` (useful for AI experimentation or batch simulations).

```bash
# Run unit tests
python -m unittest discover -s tests -v

# Run AI self-play and print turn-by-turn win-rate shifts
python python/cli.py --self-play --sims 200 --max-turns 20
```
