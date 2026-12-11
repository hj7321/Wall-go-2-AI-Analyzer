"""Unit tests for Wall Go II Python engine and MCTS analyzer."""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "python"))

from mcts_ai import analyze_position
from wallgo2_engine import BLUE, CIRCLE, RED, SQUARE, GameState, Piece


class TestWallGo2Engine(unittest.TestCase):
    def test_standard_setup_has_8_pieces(self):
        st = GameState.standard()
        self.assertEqual(len(st.pieces), 8)
        self.assertEqual(st.turn, RED)
        ev = st.evaluate()
        self.assertFalse(ev.separated)

    def test_square_and_circle_moves(self):
        st = GameState(
            turn=RED,
            pieces=[
                Piece(0, RED, SQUARE, 3, 3),
                Piece(1, BLUE, CIRCLE, 0, 0),
            ],
            h_walls=[[0] * 7 for _ in range(6)],
            v_walls=[[0] * 6 for _ in range(7)],
        )
        sq_dests = st.get_valid_destinations(st.pieces[0])
        # Center square can move 1 or 2 steps in 4 directions => 8 destinations
        self.assertEqual(len(sq_dests), 8)

        circ_dests = st.get_valid_destinations(st.pieces[1])
        # Corner circle at (0,0): (0,0)->(1,0)->(1,1) and (0,0)->(0,1)->(1,1) => 1 unique dest (1,1)
        self.assertEqual(circ_dests, [(1, 1)])

    def test_territory_separation_detection(self):
        # Isolate RED at (0,0) in 1x1 box
        st = GameState(
            turn=RED,
            pieces=[
                Piece(0, RED, SQUARE, 0, 0),
                Piece(1, BLUE, SQUARE, 6, 6),
            ],
            h_walls=[[0] * 7 for _ in range(6)],
            v_walls=[[0] * 6 for _ in range(7)],
        )
        st.h_walls[0][0] = RED
        st.v_walls[0][0] = RED
        ev = st.evaluate()
        self.assertTrue(ev.separated)
        self.assertEqual(ev.red_area, 1)
        self.assertEqual(ev.blue_area, 48)
        self.assertEqual(ev.winner, BLUE)

    def test_mcts_returns_valid_win_rate_and_candidates(self):
        st = GameState.standard()
        res = analyze_position(st, simulations=40, top_k=3)
        self.assertGreaterEqual(res.red_win_rate, 0.0)
        self.assertLessEqual(res.red_win_rate, 100.0)
        self.assertEqual(len(res.top_moves), 3)


if __name__ == "__main__":
    unittest.main()
