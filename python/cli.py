"""CLI runner for Wall Go II MCTS win-rate analysis."""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from mcts_ai import analyze_position
from wallgo2_engine import BLUE, DRAW, RED, GameState


def main() -> None:
    parser = argparse.ArgumentParser(description="Wall Go II (벽바둑 2) MCTS Win-Rate Analyzer CLI")
    parser.add_argument("--sims", type=int, default=200, help="MCTS simulations per turn (default: 200)")
    parser.add_argument("--max-turns", type=int, default=30, help="Maximum turns in self-play mode")
    parser.add_argument("--self-play", action="store_true", help="Run AI vs AI self-play and print win-rate curve")
    args = parser.parse_args()

    state = GameState.standard()
    init_res = analyze_position(state, simulations=args.sims, top_k=3)
    print(f"Turn 0 (Start) | RED {init_res.red_win_rate:.1f}% vs BLUE {init_res.blue_win_rate:.1f}%")
    for idx, cand in enumerate(init_res.top_moves, 1):
        print(f"  Top {idx}: {cand.move.notation()} -> RED {cand.red_win_rate:.1f}% ({cand.visits} visits)")

    if not args.self_play:
        return

    for turn in range(1, args.max_turns + 1):
        res = analyze_position(state, simulations=args.sims, top_k=3)
        if res.board_eval.separated or not res.top_moves:
            break
        best = res.top_moves[0].move
        mover = "RED" if state.turn == RED else "BLUE"
        state.apply_move(best)
        after = analyze_position(state, simulations=args.sims, top_k=1)
        print(
            f"Turn {turn:02d} ({mover}) {best.notation()} | "
            f"RED {after.red_win_rate:.1f}% vs BLUE {after.blue_win_rate:.1f}% | "
            f"Area R:{after.board_eval.red_area} B:{after.board_eval.blue_area}"
        )
        if after.board_eval.separated:
            w = after.board_eval.winner
            winner_str = "RED" if w == RED else ("BLUE" if w == BLUE else "DRAW")
            print(f"Game Over! Winner: {winner_str} (RED {after.board_eval.red_area} vs BLUE {after.board_eval.blue_area})")
            break


if __name__ == "__main__":
    main()
