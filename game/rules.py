"""Rules of Tic-Tac-Toe on an n x n board, where k marks in a row win.

A board is a string of n*n characters read row by row: 'X', 'O' or '.' (empty).
X always moves first, so the board itself shows whose turn it is.
"""


class Game:
    def __init__(self, size, k):
        self.n, self.k, self.cells = size, k, size * size
        self.empty = "." * self.cells
        lines = []
        for r in range(size):
            for c in range(size):
                for dr, dc in ((0, 1), (1, 0), (1, 1), (1, -1)):
                    end_r, end_c = r + dr * (k - 1), c + dc * (k - 1)
                    if 0 <= end_r < size and 0 <= end_c < size:
                        lines.append(tuple((r + dr * i) * size + c + dc * i for i in range(k)))
        self.lines = tuple(lines)
        self.through = tuple(tuple(line for line in lines if cell in line) for cell in range(self.cells))
        middle = (size - 1) / 2
        # Squares on more lines and nearer the centre are usually stronger, so they are searched first.
        self.rank = tuple((-len(self.through[cell]), abs(cell // size - middle) + abs(cell % size - middle))
                          for cell in range(self.cells))
        self.order = tuple(sorted(range(self.cells), key=self.rank.__getitem__))
        self.weights = (0,) + tuple(10 ** i for i in range(k - 1))   # value of an open line by marks in it

    def player(self, board):
        """Whose turn is it?"""
        return "X" if board.count("X") == board.count("O") else "O"

    def moves(self, board):
        return [cell for cell in range(self.cells) if board[cell] == "."]

    def play(self, board, cell):
        """A new board with the current player's mark in the cell."""
        if type(cell) is not int or not 0 <= cell < self.cells or board[cell] != ".":
            raise ValueError("That square is not available.")
        return board[:cell] + self.player(board) + board[cell + 1:]

    def won_by(self, board, cell):
        """The completed line through `cell`, if any. Only lines through the last move need checking."""
        mark = board[cell]
        for line in self.through[cell]:     # the hottest loop in the search: kept plain for speed
            for i in line:
                if board[i] != mark:
                    break
            else:
                return line
        return None

    def winning_line(self, board):
        for line in self.lines:
            mark = board[line[0]]
            if mark != "." and all(board[i] == mark for i in line):
                return line
        return None

    def winner(self, board):
        line = self.winning_line(board)
        return board[line[0]] if line else None

    def is_over(self, board):
        return "." not in board or self.winning_line(board) is not None

    def is_valid(self, board):
        """Could this position really happen in a game?"""
        if not isinstance(board, str) or len(board) != self.cells or set(board) - set("XO."):
            return False
        lead = board.count("X") - board.count("O")
        if lead not in (0, 1):
            return False
        winners = {board[line[0]] for line in self.lines
                   if board[line[0]] != "." and all(board[i] == board[line[0]] for i in line)}
        if not winners:
            return True
        if winners != {"X" if lead else "O"}:   # one winner, and they moved last
            return False
        # Play stops at the first win, so a single mark must have completed every winning line.
        mark = winners.pop()
        return any(self.winning_line(board[:c] + "." + board[c + 1:]) is None
                   for c in range(self.cells) if board[c] == mark)


GAMES = {3: Game(3, 3), 4: Game(4, 4), 5: Game(5, 4)}
