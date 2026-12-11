"""Monte Carlo Tree Search (MCTS) win-rate evaluator for Wall Go II."""
from __future__ import annotations

import math
import random
from dataclasses import dataclass
from typing import Dict, List, Optional

from wallgo2_engine import BLUE, DRAW, RED, BoardEval, GameState, Move


@dataclass
class CandidateMove:
    move: Move
    visits: int
    red_win_rate: float  # 0.0 to 100.0
    blue_win_rate: float


@dataclass
class AnalysisResult:
    red_win_rate: float
    blue_win_rate: float
    simulations: int
    top_moves: List[CandidateMove]
    board_eval: BoardEval


class _Node:
    __slots__ = ("state", "parent", "move", "player_just_moved", "children", "untried", "visits", "red_wins")

    def __init__(
        self,
        state: GameState,
        parent: Optional["_Node"] = None,
        move: Optional[Move] = None,
        player_just_moved: Optional[int] = None,
    ) -> None:
        self.state = state
        self.parent = parent
        self.move = move
        self.player_just_moved = player_just_moved
        self.children: List[_Node] = []
        self.untried: List[Move] = state.get_all_legal_moves()
        random.shuffle(self.untried)
        self.visits = 0
        self.red_wins = 0.0

    def ucb1_select(self, c_param: float = 1.15) -> "_Node":
        log_n = math.log(max(1, self.visits))
        best_score = -1e18
        best_child = self.children[0]
        is_red_turn = self.state.turn == RED
        for ch in self.children:
            win_rate = ch.red_wins / ch.visits
            exploit = win_rate if is_red_turn else (1.0 - win_rate)
            explore = c_param * math.sqrt(log_n / ch.visits)
            score = exploit + explore
            if score > best_score:
                best_score = score
                best_child = ch
        return best_child


def _heuristic_rollout(state: GameState, max_plies: int = 24) -> float:
    """Return RED score in [0.0, 1.0]."""
    sim = state.clone()
    for _ in range(max_plies):
        ev = sim.evaluate()
        if ev.separated:
            if ev.winner == RED:
                return 1.0
            if ev.winner == BLUE:
                return 0.0
            return 0.5
        moves = sim.get_all_legal_moves()
        if not moves:
            break
        # Sample a small subset and bias toward central squares / mobility
        sample = random.sample(moves, min(6, len(moves)))
        best_m = max(
            sample,
            key=lambda m: (3 - abs(m.to_r - 3)) + (3 - abs(m.to_c - 3)) + random.random() * 1.5,
        )
        sim.apply_move(best_m)

    ev = sim.evaluate()
    if ev.separated:
        if ev.winner == RED:
            return 1.0
        if ev.winner == BLUE:
            return 0.0
        return 0.5
    area_diff = (ev.red_area - ev.blue_area) * 1.4 + (ev.red_reach - ev.blue_reach) * 0.35
    return 1.0 / (1.0 + math.exp(-area_diff * 0.18))


def analyze_position(state: GameState, simulations: int = 250, top_k: int = 3) -> AnalysisResult:
    ev = state.evaluate()
    if ev.separated:
        red_wr = 100.0 if ev.winner == RED else (0.0 if ev.winner == BLUE else 50.0)
        return AnalysisResult(
            red_win_rate=red_wr,
            blue_win_rate=100.0 - red_wr,
            simulations=0,
            top_moves=[],
            board_eval=ev,
        )

    root = _Node(state.clone())
    for _ in range(simulations):
        node = root
        while not node.untried and node.children:
            node = node.ucb1_select()

        if node.untried:
            m = node.untried.pop()
            nxt = node.state.clone()
            just_moved = nxt.turn
            nxt.apply_move(m)
            child = _Node(nxt, parent=node, move=m, player_just_moved=just_moved)
            node.children.append(child)
            node = child

        result = _heuristic_rollout(node.state)
        cur: Optional[_Node] = node
        while cur is not None:
            cur.visits += 1
            cur.red_wins += result
            cur = cur.parent

    red_wr = (root.red_wins / max(1, root.visits)) * 100.0
    sorted_children = sorted(
        root.children,
        key=lambda c: c.visits if state.turn == RED else c.visits,
        reverse=True,
    )
    top_moves: List[CandidateMove] = []
    for ch in sorted_children[:top_k]:
        if ch.move is None:
            continue
        c_red_wr = (ch.red_wins / max(1, ch.visits)) * 100.0
        top_moves.append(
            CandidateMove(
                move=ch.move,
                visits=ch.visits,
                red_win_rate=c_red_wr,
                blue_win_rate=100.0 - c_red_wr,
            )
        )

    return AnalysisResult(
        red_win_rate=red_wr,
        blue_win_rate=100.0 - red_wr,
        simulations=root.visits,
        top_moves=top_moves,
        board_eval=ev,
    )
