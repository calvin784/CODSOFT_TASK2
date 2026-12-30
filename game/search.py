"""Search algorithms: Minimax, Alpha-Beta, Alpha-Beta with a transposition table, and Monte Carlo Tree Search.

Minimax is written in negamax form: a position's value is from the side of the player to move,
and a parent's value is the best of its children's values with the sign flipped.
  win:  WIN + squares still empty at the end      (a faster win leaves more empty squares)
  loss: -(WIN + squares still empty at the end)
  draw: 0
When the depth limit is reached before the game ends, a heuristic guess well inside (-WIN, WIN) is used.
"""
import math
import time

WIN = 10_000
INF = 10 ** 9
EXACT, LOWER, UPPER = 0, 1, 2   # what a stored value means: exact, at least, at most
SURE = 99                       # stored depth for values that needed no guessing


class Timeout(Exception):
    """The time budget ran out mid-search."""


def evaluate(game, board):
    """Heuristic for the player to move: lines still open to only one side, weighted by how full they are."""
    total = 0
    for line in game.lines:
        x = o = 0
        for cell in line:
            mark = board[cell]
            if mark == "X":
                x += 1
            elif mark == "O":
                o += 1
        if x and not o:
            total += game.weights[x]
        elif o and not x:
            total -= game.weights[o]
    return total if game.player(board) == "X" else -total


class Search:
    """Minimax (negamax form) with optional Alpha-Beta pruning and an optional transposition table.

    prune=False is plain Minimax. table=True remembers solved positions, because the same position
    can be reached by playing the same moves in a different order.
    """

    def __init__(self, game, prune=True, table=False, rng=None, trace_depth=0):
        self.game, self.prune, self.rng, self.trace_depth = game, prune, rng, trace_depth
        self.table = {} if table else None
        self.deadline = None
        self.nodes = self.cutoffs = self.hits = self.guesses = 0
        self.best = None

    def ordered(self, board, first, ply):
        moves = [cell for cell in self.game.order if board[cell] == "."]
        if ply == 0 and self.rng:       # vary the AI's choice between equally good squares
            rank = self.game.rank
            moves.sort(key=lambda cell: (rank[cell], self.rng.random()))
        if first is not None:           # the best move found last time is usually best again
            moves.remove(first)
            moves.insert(0, first)
        return moves

    def negamax(self, board, depth, alpha=-INF, beta=INF, last=None, trace=None, ply=0):
        """Value of `board` for the player to move. `last` is the square just played.

        alpha: the score the player to move is already sure of.
        beta:  the score the opponent will allow; a move reaching it is too good to be allowed.
        trace: a list to record the search in, for the page's search-tree view.
        """
        self.nodes += 1
        if self.deadline and not self.nodes & 255 and time.perf_counter() > self.deadline:
            raise Timeout
        if last is not None and self.game.won_by(board, last):
            return -(WIN + board.count("."))        # the player who just moved has won
        empties = board.count(".")
        if not empties:
            return 0
        if depth <= 0:
            self.guesses += 1
            return evaluate(self.game, board)

        guesses, alpha0, first = self.guesses, alpha, None
        entry = self.table.get(board) if self.table is not None else None
        if entry is not None:
            stored_depth, value, flag, first, guessed = entry
            if ply and trace is None and stored_depth >= depth and (
                    flag == EXACT or (flag == LOWER and value >= beta) or (flag == UPPER and value <= alpha)):
                self.hits += 1
                self.guesses += guessed
                return value

        mark = "X" if (self.game.cells - empties) % 2 == 0 else "O"
        best, best_move = -INF, None
        moves = self.ordered(board, first, ply)
        for i, cell in enumerate(moves):
            node = kids = None
            if trace is not None:
                node = {"cell": cell}
                trace.append(node)
                if ply + 1 < self.trace_depth:
                    kids = node["children"] = []
            value = -self.negamax(board[:cell] + mark + board[cell + 1:], depth - 1, -beta, -alpha, cell, kids, ply + 1)
            if node is not None:
                node["value"] = value
                node["bound"] = "atmost" if value <= alpha else "atleast" if value >= beta else "exact"
            if value > best:
                best, best_move = value, cell
            if self.prune and value > alpha:
                alpha = value
                if alpha >= beta:                   # the opponent would never allow this position
                    self.cutoffs += 1
                    if trace is not None:
                        trace.extend({"cell": c, "pruned": True} for c in moves[i + 1:])
                    break

        if self.table is not None:
            flag = UPPER if best <= alpha0 else LOWER if best >= beta else EXACT
            guessed = self.guesses > guesses
            self.table[board] = (depth if guessed else SURE, best, flag, best_move, int(guessed))
        if ply == 0:
            self.best = best_move
        return best


def run(game, board, algorithm, depth, budget=None, rng=None, trace_depth=2):
    """Pick a move with Minimax or Alpha-Beta.

    Without a time budget, searches once to `depth`. With one, searches 1, 2, 3... moves ahead
    (iterative deepening) and keeps the deepest search that finished in time.
    """
    search = Search(game, prune=algorithm != "minimax", table=algorithm == "alphabeta_tt",
                    rng=rng, trace_depth=trace_depth)
    depth = min(depth, board.count("."))
    start, result = time.perf_counter(), None
    for current in (range(1, depth + 1) if budget else (depth,)):
        search.deadline = start + budget if budget and result else None
        guesses, trace = search.guesses, ([] if trace_depth else None)
        try:
            value = search.negamax(board, current, trace=trace)
        except Timeout:
            break
        exact = search.guesses == guesses
        result = {"cell": search.best, "value": value, "depth": current, "exact": exact, "trace": trace or []}
        if exact or abs(value) >= WIN:              # solved, or a forced result found
            break
    result.update(nodes=search.nodes, cutoffs=search.cutoffs, hits=search.hits,
                  ms=round((time.perf_counter() - start) * 1000, 1))
    return result


# ---------- Monte Carlo Tree Search ----------

class _Node:
    __slots__ = ("board", "cell", "parent", "children", "untried", "visits", "score", "winner", "done")

    def __init__(self, game, board, cell, parent):
        self.board, self.cell, self.parent = board, cell, parent
        self.children, self.visits, self.score = [], 0, 0.0
        self.winner = board[cell] if cell is not None and game.won_by(board, cell) else None
        self.done = self.winner is not None or "." not in board
        self.untried = [] if self.done else [c for c in range(game.cells) if board[c] == "."]


def _rollout(game, node, rng):
    """Finish the game with random moves. Returns the winning mark, or None for a draw."""
    if node.done:
        return node.winner
    board = list(node.board)
    empty = [c for c in range(game.cells) if board[c] == "."]
    rng.shuffle(empty)
    mark = "X" if (game.cells - len(empty)) % 2 == 0 else "O"
    for cell in empty:
        board[cell] = mark
        if game.won_by(board, cell):
            return mark
        mark = "O" if mark == "X" else "X"
    return None


def mcts(game, board, simulations, budget, rng, explore=1.4):
    """Monte Carlo Tree Search with UCT: select, expand, simulate, back-propagate."""
    start = time.perf_counter()
    root = _Node(game, board, None, None)
    done = 0
    while done < simulations:
        if done and not done & 63 and time.perf_counter() - start > budget:
            break
        node = root
        while not node.untried and node.children:                       # 1. select
            log_n = math.log(node.visits)
            node = max(node.children,
                       key=lambda c: c.score / c.visits + explore * math.sqrt(log_n / c.visits))
        if node.untried:                                                # 2. expand
            cell = node.untried.pop(rng.randrange(len(node.untried)))
            mark = game.player(node.board)
            child = _Node(game, node.board[:cell] + mark + node.board[cell + 1:], cell, node)
            node.children.append(child)
            node = child
        winner = _rollout(game, node, rng)                              # 3. simulate
        while node is not None:                                         # 4. back-propagate
            node.visits += 1
            if winner is None:
                node.score += 0.5
            elif node.cell is not None and node.board[node.cell] == winner:
                node.score += 1
            node = node.parent
        done += 1
    moves = sorted(({"cell": c.cell, "visits": c.visits, "rate": round(c.score / c.visits, 3)}
                    for c in root.children), key=lambda m: (-m["visits"], -m["rate"]))
    return {"cell": moves[0]["cell"], "simulations": done, "moves": moves,
            "ms": round((time.perf_counter() - start) * 1000, 1)}
