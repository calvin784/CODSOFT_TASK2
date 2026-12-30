"""The AI player: chooses moves at a level with an algorithm, and analyses positions for the page."""
import math
import random
import time
from functools import lru_cache

from .rules import GAMES
from .search import WIN, Search, Timeout, mcts, run

ALGORITHMS = ("minimax", "alphabeta", "alphabeta_tt", "mcts")
# level: (chance of a random move, depth limit, seconds allowed on 4x4/5x5 and for MCTS, MCTS simulations)
LEVELS = {"easy": (0.4, 1, 0.1, 60),
          "medium": (0.12, 2, 0.3, 500),
          "hard": (0.0, 4, 0.8, 4000),
          "master": (0.0, 99, 1.5, 200_000)}
ANALYSIS_SECONDS = 0.6


def describe(value, empties, exact):
    """Turn a search value into words. `empties` is the number of empty squares in the analysed position."""
    if abs(value) >= WIN:
        plies = empties - (abs(value) - WIN)    # moves until the game ends, both players counted
        kind = "win" if value > 0 else "loss"
        return {"kind": kind, "value": value, "plies": plies, "norm": 1 if value > 0 else -1,
                "text": f"{'Win' if value > 0 else 'Loss'} in {plies}"}
    if exact and value == 0:
        return {"kind": "draw", "value": 0, "norm": 0, "text": "Draw"}
    return {"kind": "eval", "value": value, "norm": round(math.tanh(value / 120), 3), "text": f"{value:+d}"}


def choose(game, board, level, algorithm, rng=None):
    """The AI's move, with everything the page shows about how it was found."""
    rng = rng or random.Random()
    chance, depth, seconds, simulations = LEVELS[level]
    empties = board.count(".")
    base = {"level": level, "algorithm": algorithm}
    if rng.random() < chance:
        return {**base, "method": "random", "cell": rng.choice(game.moves(board))}
    if algorithm == "mcts":
        return {**base, "method": "mcts", **mcts(game, board, simulations, seconds, rng)}
    result = run(game, board, algorithm, depth, seconds if game.n > 3 else None, rng)
    result["outcome"] = describe(result.pop("value"), empties, result["exact"])
    _label(result["trace"], empties, result["exact"], 1)
    if game.n == 3:
        result["compare"] = compare(board)
    return {**base, "method": "search", **result}


def _label(nodes, empties, exact, sign):
    """Put every traced value on the AI's side (sign) and add its words."""
    for node in nodes:
        if "value" in node:
            node["value"] *= sign
            if sign < 0:
                node["bound"] = {"atmost": "atleast", "atleast": "atmost"}.get(node["bound"], node["bound"])
            node["text"] = describe(node["value"], empties, exact)["text"]
        _label(node.get("children", ()), empties, exact, -sign)


@lru_cache(maxsize=4096)
def analyse(size, board):
    """Score every move in the position, for hints, the AI-vision overlay, the evaluation bar and move grades.

    3x3 is solved exactly. Larger boards are searched as deep as ANALYSIS_SECONDS allows.
    """
    game = GAMES[size]
    empties = board.count(".")
    mark = game.player(board)
    moves = [cell for cell in game.order if board[cell] == "."]
    search = Search(game, table=True)
    start, scores, depth, exact = time.perf_counter(), {}, 0, False
    for current in (range(1, empties + 1) if size > 3 else (empties,)):
        search.deadline = start + ANALYSIS_SECONDS if size > 3 and scores else None
        guesses = search.guesses
        try:
            values = {cell: -search.negamax(board[:cell] + mark + board[cell + 1:], current - 1, last=cell)
                      for cell in moves}
        except Timeout:
            break
        scores, depth, exact = values, current, search.guesses == guesses
        if exact:
            break
    best = max(moves, key=scores.get)
    return {"best": best, "depth": depth, "exact": exact, "eval": describe(scores[best], empties, exact),
            "scores": {str(cell): describe(value, empties, exact) for cell, value in scores.items()}}


@lru_cache(maxsize=None)
def tree_size(board):
    """How many positions plain Minimax visits from here (the whole game tree)."""
    game = GAMES[3]
    if game.is_over(board):
        return 1
    return 1 + sum(tree_size(game.play(board, cell)) for cell in game.moves(board))


@lru_cache(maxsize=2048)
def compare(board):
    """Positions each exact algorithm visits from this 3x3 position."""
    game = GAMES[3]
    return {"minimax": tree_size(board),
            **{name: run(game, board, name, 99, trace_depth=0)["nodes"] for name in ("alphabeta", "alphabeta_tt")}}
