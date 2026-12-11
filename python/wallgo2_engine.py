"""Wall Go II (7x7) game engine in pure Python."""
from __future__ import annotations

from collections import deque
from dataclasses import dataclass
from typing import Dict, List, Optional, Tuple

N = 7
RED = 1
BLUE = 2
DRAW = 3
SQUARE = "S"
CIRCLE = "C"
COLS = ["A", "B", "C", "D", "E", "F", "G"]


@dataclass
class Piece:
    id: int
    player: int
    piece_type: str  # "S" or "C"
    r: int
    c: int

    def clone(self) -> "Piece":
        return Piece(self.id, self.player, self.piece_type, self.r, self.c)


@dataclass(frozen=True)
class Move:
    piece_id: int
    piece_type: str
    from_r: int
    from_c: int
    to_r: int
    to_c: int
    wall_dir: str  # "T", "R", "B", "L"

    def notation(self) -> str:
        from_sq = f"{COLS[self.from_c]}{self.from_r + 1}"
        to_sq = f"{COLS[self.to_c]}{self.to_r + 1}"
        return f"[{self.piece_type}] {from_sq}->{to_sq} +Wall({self.wall_dir})"


@dataclass
class BoardEval:
    separated: bool
    winner: int  # 0=ongoing, 1=RED, 2=BLUE, 3=DRAW
    red_area: int
    blue_area: int
    max_red_comp: int
    max_blue_comp: int
    red_reach: int
    blue_reach: int


class GameState:
    def __init__(
        self,
        turn: int,
        pieces: List[Piece],
        h_walls: List[List[int]],
        v_walls: List[List[int]],
        move_count: int = 0,
    ) -> None:
        self.turn = turn
        self.pieces = pieces
        self.h_walls = h_walls  # (N-1) x N
        self.v_walls = v_walls  # N x (N-1)
        self.move_count = move_count

    @classmethod
    def standard(cls) -> "GameState":
        pieces = [
            Piece(0, RED, SQUARE, 1, 1),
            Piece(1, RED, CIRCLE, 1, 5),
            Piece(2, RED, CIRCLE, 5, 1),
            Piece(3, RED, SQUARE, 5, 5),
            Piece(4, BLUE, CIRCLE, 2, 2),
            Piece(5, BLUE, SQUARE, 2, 4),
            Piece(6, BLUE, SQUARE, 4, 2),
            Piece(7, BLUE, CIRCLE, 4, 4),
        ]
        h_walls = [[0] * N for _ in range(N - 1)]
        v_walls = [[0] * (N - 1) for _ in range(N)]
        return cls(RED, pieces, h_walls, v_walls, 0)

    def clone(self) -> "GameState":
        return GameState(
            turn=self.turn,
            pieces=[p.clone() for p in self.pieces],
            h_walls=[row[:] for row in self.h_walls],
            v_walls=[row[:] for row in self.v_walls],
            move_count=self.move_count,
        )

    def has_wall_between(self, r1: int, c1: int, r2: int, c2: int) -> bool:
        if r2 < 0 or r2 >= N or c2 < 0 or c2 >= N:
            return True
        if r1 == r2:
            return self.v_walls[r1][min(c1, c2)] != 0
        if c1 == c2:
            return self.h_walls[min(r1, r2)][c1] != 0
        return True

    def piece_at(self, r: int, c: int, ignore_id: int = -1) -> Optional[Piece]:
        for p in self.pieces:
            if p.id != ignore_id and p.r == r and p.c == c:
                return p
        return None

    def get_valid_destinations(self, piece: Piece) -> List[Tuple[int, int]]:
        dests: List[Tuple[int, int]] = []
        seen = set()
        dirs = [(-1, 0), (1, 0), (0, -1), (0, 1)]

        if piece.piece_type == SQUARE:
            for dr, dc in dirs:
                cr, cc = piece.r, piece.c
                for _ in range(2):
                    nr, nc = cr + dr, cc + dc
                    if self.has_wall_between(cr, cc, nr, nc):
                        break
                    if self.piece_at(nr, nc) is not None:
                        break
                    if (nr, nc) not in seen:
                        seen.add((nr, nc))
                        dests.append((nr, nc))
                    cr, cc = nr, nc
        else:
            for idx, (dr1, dc1) in enumerate(dirs):
                mr, mc = piece.r + dr1, piece.c + dc1
                if self.has_wall_between(piece.r, piece.c, mr, mc):
                    continue
                if self.piece_at(mr, mc) is not None:
                    continue
                perp = [(0, -1), (0, 1)] if idx < 2 else [(-1, 0), (1, 0)]
                for dr2, dc2 in perp:
                    nr, nc = mr + dr2, mc + dc2
                    if self.has_wall_between(mr, mc, nr, nc):
                        continue
                    if self.piece_at(nr, nc) is not None:
                        continue
                    if (nr, nc) not in seen:
                        seen.add((nr, nc))
                        dests.append((nr, nc))

        if not dests:
            dests.append((piece.r, piece.c))
        return dests

    def get_valid_walls_at(self, r: int, c: int) -> List[str]:
        walls: List[str] = []
        if r > 0 and self.h_walls[r - 1][c] == 0:
            walls.append("T")
        if c < N - 1 and self.v_walls[r][c] == 0:
            walls.append("R")
        if r < N - 1 and self.h_walls[r][c] == 0:
            walls.append("B")
        if c > 0 and self.v_walls[r][c - 1] == 0:
            walls.append("L")
        return walls

    def get_all_legal_moves(self) -> List[Move]:
        moves: List[Move] = []
        for p in self.pieces:
            if p.player != self.turn:
                continue
            for nr, nc in self.get_valid_destinations(p):
                for wd in self.get_valid_walls_at(nr, nc):
                    moves.append(Move(p.id, p.piece_type, p.r, p.c, nr, nc, wd))
        return moves

    def apply_move(self, move: Move) -> None:
        p = self.pieces[move.piece_id]
        p.r = move.to_r
        p.c = move.to_c
        if move.wall_dir == "T":
            self.h_walls[move.to_r - 1][move.to_c] = self.turn
        elif move.wall_dir == "R":
            self.v_walls[move.to_r][move.to_c] = self.turn
        elif move.wall_dir == "B":
            self.h_walls[move.to_r][move.to_c] = self.turn
        elif move.wall_dir == "L":
            self.v_walls[move.to_r][move.to_c - 1] = self.turn
        self.turn = BLUE if self.turn == RED else RED
        self.move_count += 1

    def evaluate(self) -> BoardEval:
        comp_id = [-1] * (N * N)
        piece_grid = [0] * (N * N)
        for p in self.pieces:
            piece_grid[p.r * N + p.c] = p.player

        red_area = 0
        blue_area = 0
        max_red_comp = 0
        max_blue_comp = 0
        red_reach = 0
        blue_reach = 0
        separated = True
        cid = 0

        for sr in range(N):
            for sc in range(N):
                s_idx = sr * N + sc
                if comp_id[s_idx] != -1:
                    continue
                q = deque([s_idx])
                comp_id[s_idx] = cid
                has_red = False
                has_blue = False
                size = 0

                while q:
                    cur = q.popleft()
                    size += 1
                    if piece_grid[cur] == RED:
                        has_red = True
                    elif piece_grid[cur] == BLUE:
                        has_blue = True

                    r, c = divmod(cur, N)
                    if r > 0 and self.h_walls[r - 1][c] == 0 and comp_id[cur - N] == -1:
                        comp_id[cur - N] = cid
                        q.append(cur - N)
                    if r < N - 1 and self.h_walls[r][c] == 0 and comp_id[cur + N] == -1:
                        comp_id[cur + N] = cid
                        q.append(cur + N)
                    if c > 0 and self.v_walls[r][c - 1] == 0 and comp_id[cur - 1] == -1:
                        comp_id[cur - 1] = cid
                        q.append(cur - 1)
                    if c < N - 1 and self.v_walls[r][c] == 0 and comp_id[cur + 1] == -1:
                        comp_id[cur + 1] = cid
                        q.append(cur + 1)

                if has_red and has_blue:
                    separated = False
                    red_reach += size
                    blue_reach += size
                elif has_red:
                    red_area += size
                    red_reach += size
                    max_red_comp = max(max_red_comp, size)
                elif has_blue:
                    blue_area += size
                    blue_reach += size
                    max_blue_comp = max(max_blue_comp, size)
                cid += 1

        winner = 0
        if separated:
            if red_area > blue_area:
                winner = RED
            elif blue_area > red_area:
                winner = BLUE
            elif max_red_comp > max_blue_comp:
                winner = RED
            elif max_blue_comp > max_red_comp:
                winner = BLUE
            else:
                winner = DRAW

        return BoardEval(
            separated=separated,
            winner=winner,
            red_area=red_area,
            blue_area=blue_area,
            max_red_comp=max_red_comp,
            max_blue_comp=max_blue_comp,
            red_reach=red_reach,
            blue_reach=blue_reach,
        )
