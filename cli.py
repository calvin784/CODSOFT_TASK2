"""Play in the terminal.

    python cli.py                                   3x3 against the perfect AI
    python cli.py --size 5 --algorithm mcts         5x5 (4 in a row) against Monte Carlo
    python cli.py --first ai --level medium --trace show what the AI found
"""
import argparse
import sys

from game import ai
from game.rules import GAMES


def show(game, board):
    letters = "ABCDE"[:game.n]
    print("\n    " + "   ".join(letters))
    for r in range(game.n):
        row = board[r * game.n:(r + 1) * game.n].replace(".", "·")
        print(f" {r + 1}  " + " │ ".join(row))
    print()


def ask(game, board):
    while True:
        text = input("Your square, e.g. B2 (q to quit): ").strip().upper()
        if text == "Q":
            raise EOFError
        if len(text) == 2 and text[0] in "ABCDE"[:game.n] and text[1].isdigit():
            cell = (int(text[1]) - 1) * game.n + "ABCDE".index(text[0])
            if 0 <= cell < game.cells and board[cell] == ".":
                return cell
        print("Type the column letter and row number of an empty square.")


def name(game, cell):
    return "ABCDE"[cell % game.n] + str(cell // game.n + 1)


def main():
    parser = argparse.ArgumentParser(description="Tic-Tac-Toe against an AI")
    parser.add_argument("--size", type=int, choices=[3, 4, 5], default=3)
    parser.add_argument("--first", choices=["human", "ai"], default="human")
    parser.add_argument("--level", choices=list(ai.LEVELS), default="master")
    parser.add_argument("--algorithm", choices=ai.ALGORITHMS, default="alphabeta_tt")
    parser.add_argument("--trace", action="store_true", help="show the AI's search statistics")
    args = parser.parse_args()
    sys.stdout.reconfigure(encoding="utf-8")
    game = GAMES[args.size]
    human, board = ("X" if args.first == "human" else "O"), game.empty
    print(f"{args.size}x{args.size}, {game.k} in a row wins. You are {human}; X moves first.")
    try:
        while not game.is_over(board):
            if game.player(board) == human:
                show(game, board)
                board = game.play(board, ask(game, board))
            else:
                result = ai.choose(game, board, args.level, args.algorithm)
                board = game.play(board, result["cell"])
                print(f"AI plays {name(game, result['cell'])}")
                if args.trace and result["method"] == "search":
                    print(f"   searched {result['nodes']:,} positions, depth {result['depth']}, "
                          f"{result['ms']} ms: {result['outcome']['text']}")
                elif args.trace and result["method"] == "mcts":
                    print(f"   {result['simulations']:,} simulated games in {result['ms']} ms")
    except (EOFError, KeyboardInterrupt):
        print("\nGoodbye!")
        return
    show(game, board)
    won = game.winner(board)
    print("Draw." if won is None else "You win!" if won == human else "AI wins.")


if __name__ == "__main__":
    main()
