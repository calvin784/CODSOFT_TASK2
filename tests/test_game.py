"""Run with: python tests/test_game.py   (takes about a minute: it checks every possible 3x3 game)"""
import random
import sys
import unittest
from functools import lru_cache
from itertools import product
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent.parent))
from app import respond
from game import ai
from game.rules import GAMES
from game.search import WIN, run

G3, G4, G5 = GAMES[3], GAMES[4], GAMES[5]


def reachable():
    seen, stack = set(), [G3.empty]
    while stack:
        board = stack.pop()
        if board not in seen:
            seen.add(board)
            if not G3.is_over(board):
                stack += [G3.play(board, cell) for cell in G3.moves(board)]
    return seen


POSITIONS = reachable()
OPEN = sorted(b for b in POSITIONS if not G3.is_over(b))


def every_game(ai_mark, algorithm):
    """Play the AI against every possible sequence of human moves."""
    results = {"win": 0, "draw": 0, "loss": 0}
    rng = random.Random(7)

    @lru_cache(maxsize=None)
    def reply(board):
        return ai.choose(G3, board, "master", algorithm, rng)["cell"]

    def walk(board):
        if G3.is_over(board):
            won = G3.winner(board)
            results["draw" if won is None else "win" if won == ai_mark else "loss"] += 1
        elif G3.player(board) == ai_mark:
            walk(G3.play(board, reply(board)))
        else:
            for cell in G3.moves(board):
                walk(G3.play(board, cell))

    walk(G3.empty)
    return results


class Rules(unittest.TestCase):
    def test_line_counts(self):
        self.assertEqual([len(g.lines) for g in (G3, G4, G5)], [8, 10, 28])

    def test_reachable_positions(self):
        self.assertEqual(len(POSITIONS), 5478)      # the known number of 3x3 positions

    def test_is_valid_matches_reachable(self):
        valid = {b for b in map("".join, product("XO.", repeat=9)) if G3.is_valid(b)}
        self.assertEqual(valid, POSITIONS)

    def test_double_line_win_is_valid(self):
        self.assertTrue(G3.is_valid("XOXOXOXOX"))       # the last X (centre) made two lines at once
        self.assertTrue(G4.is_valid("XXXX" "OOO." "...." "...."))
        self.assertFalse(G4.is_valid("XXXX" "OOOO" "...." "...."))   # both cannot have won
        self.assertFalse(G3.is_valid("XXXOOO..."))

    def test_won_by_checks_last_move(self):
        board = "XXX" "OO." "..."
        self.assertEqual(G3.won_by(board, 2), (0, 1, 2))
        self.assertIsNone(G3.won_by(board, 3))

    def test_taken_square(self):
        with self.assertRaises(ValueError):
            G3.play("X........", 0)


class Unbeatable(unittest.TestCase):
    def test_never_loses_any_game(self):
        for mark in "XO":
            for algorithm in ("minimax", "alphabeta", "alphabeta_tt"):
                with self.subTest(mark=mark, algorithm=algorithm):
                    results = every_game(mark, algorithm)
                    print(f"AI as {mark}, {algorithm:12}: {results}")
                    self.assertEqual(results["loss"], 0)
                    self.assertGreater(results["win"], 0)

    def test_always_plays_a_best_move(self):
        """In every unfinished position, Alpha-Beta's move has the best exact value: the fastest win
        or the slowest loss, never just a draw that throws away a win."""
        for algorithm in ("alphabeta", "alphabeta_tt"):
            rng = random.Random(1)
            for board in OPEN:
                scores = ai.analyse(3, board)["scores"]
                best = max(s["value"] for s in scores.values())
                cell = ai.choose(G3, board, "master", algorithm, rng)["cell"]
                self.assertEqual(scores[str(cell)]["value"], best, (algorithm, board))


class Search(unittest.TestCase):
    def test_algorithms_agree_on_every_value(self):
        for board in OPEN:
            values = {name: run(G3, board, name, 99, trace_depth=0)["value"]
                      for name in ("alphabeta", "alphabeta_tt")}
            exact = max(s["value"] for s in ai.analyse(3, board)["scores"].values())
            self.assertEqual(set(values.values()), {exact}, board)

    def test_minimax_matches_on_small_positions(self):
        for board in OPEN:
            if board.count(".") <= 5:
                self.assertEqual(run(G3, board, "minimax", 99, trace_depth=0)["value"],
                                 run(G3, board, "alphabeta", 99, trace_depth=0)["value"], board)

    def test_pruning_and_memory_save_work(self):
        counts = ai.compare(G3.empty)
        print(f"Empty board: {counts}")
        self.assertEqual(counts["minimax"], 549946)                 # the full game tree
        self.assertEqual(run(G3, G3.empty, "minimax", 99, trace_depth=0)["nodes"], 549946)
        self.assertLess(counts["alphabeta"], counts["minimax"] / 50)
        self.assertLess(counts["alphabeta_tt"], counts["alphabeta"])

    def test_perfect_play_is_a_draw(self):
        analysis = ai.analyse(3, G3.empty)
        self.assertEqual(analysis["eval"]["kind"], "draw")
        self.assertTrue(all(s["kind"] == "draw" for s in analysis["scores"].values()))

    def test_win_is_described_with_moves_left(self):
        scores = ai.analyse(3, "XX.OO....")["scores"]
        self.assertEqual(scores["2"]["text"], "Win in 1")
        self.assertEqual(scores["2"]["kind"], "win")

    def test_trace_shows_pruning(self):
        result = ai.choose(G3, "X........", "master", "alphabeta", random.Random(0))
        replies = [kid for node in result["trace"] for kid in node.get("children", [])]
        self.assertTrue(any(kid.get("pruned") for kid in replies))
        self.assertEqual(len(result["trace"]), 8)
        plain = ai.choose(G3, "X........", "master", "minimax", random.Random(0))
        self.assertFalse(any(kid.get("pruned") for node in plain["trace"] for kid in node["children"]))


class Levels(unittest.TestCase):
    def test_takes_the_win_before_blocking(self):
        for algorithm in ai.ALGORITHMS:
            for level in ("hard", "master"):
                with self.subTest(algorithm=algorithm, level=level):
                    self.assertEqual(ai.choose(G3, "XX.OO....", level, algorithm, random.Random(3))["cell"], 2)

    def test_blocks(self):
        for algorithm in ai.ALGORITHMS:
            with self.subTest(algorithm=algorithm):
                self.assertEqual(ai.choose(G3, "XX..O....", "master", algorithm, random.Random(3))["cell"], 2)

    def test_bigger_boards_win_and_block(self):
        # X to move with three in a row: win at the 4th square.
        for game, board, cell in ((G4, "XXX.OOO.........", 3), (G5, "XXX..OOO.................", 3)):
            for algorithm in ai.ALGORITHMS:
                with self.subTest(size=game.n, algorithm=algorithm, task="win"):
                    self.assertEqual(ai.choose(game, board, "hard", algorithm, random.Random(4))["cell"], cell)
        # O to move must block X's open three.
        for algorithm in ("alphabeta", "alphabeta_tt", "minimax"):
            with self.subTest(algorithm=algorithm, task="block"):
                self.assertEqual(ai.choose(G4, "XXX.OO..........", "hard", algorithm, random.Random(4))["cell"], 3)

    def test_bigger_boards_stay_in_time(self):
        result = ai.choose(G5, G5.empty, "master", "alphabeta_tt", random.Random(0))
        self.assertLess(result["ms"], 2500)
        self.assertGreaterEqual(result["depth"], 3)

    def test_easy_can_lose(self):
        losses = 0
        rng = random.Random(5)
        for _ in range(60):
            board = G3.empty
            while not G3.is_over(board):
                if G3.player(board) == "X":
                    board = G3.play(board, ai.analyse(3, board)["best"])
                else:
                    board = G3.play(board, ai.choose(G3, board, "easy", "alphabeta", rng)["cell"])
            losses += G3.winner(board) == "X"
        self.assertGreater(losses, 0)

    def test_mcts_reports_its_simulations(self):
        result = ai.choose(G3, "X...O....", "medium", "mcts", random.Random(9))
        if result["method"] == "mcts":
            self.assertEqual(result["simulations"], 500)
            self.assertEqual(sum(m["visits"] for m in result["moves"]), 500)


class Api(unittest.TestCase):
    def test_actions(self):
        reply = respond({"action": "ai", "size": 3, "board": G3.empty, "level": "master", "algorithm": "alphabeta"})
        self.assertIn(reply["cell"], range(9))
        self.assertEqual(reply["outcome"]["kind"], "draw")
        self.assertIn("compare", reply)
        self.assertEqual(respond({"action": "analyse", "size": 4, "board": G4.empty})["exact"], False)

    def test_rejects_bad_requests(self):
        good = {"action": "ai", "size": 3, "board": G3.empty, "level": "master", "algorithm": "alphabeta"}
        for change in ({"board": "XXX......"}, {"board": None}, {"board": "X" * 16}, {"size": 6},
                       {"size": True}, {"size": "3"}, {"action": "cheat"}, {"level": ["x"]},
                       {"level": "god"}, {"algorithm": "magic"}, {"board": "XXXOO...."}):
            with self.subTest(change), self.assertRaises(ValueError):
                respond({**good, **change})
        with self.assertRaises(ValueError):
            respond([])


if __name__ == "__main__":
    unittest.main()
