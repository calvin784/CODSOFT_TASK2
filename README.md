# Tic-Tac-Toe AI Lab

CodSoft internship, Task 2: *Tic-Tac-Toe AI*.

Play Tic-Tac-Toe against an AI that cannot be beaten, and see how it thinks. The AI uses four
search algorithms on three board sizes, and the page shows its reasoning as it plays.

## Run it

Needs Python 3.10 or newer. Nothing to install.

| What | Command |
|---|---|
| Web version | `python app.py`, then open http://localhost:8001 |
| Terminal version | `python cli.py` (try `--size 5 --algorithm mcts --trace`) |
| Tests (about 20 seconds) | `python tests/test_game.py` |

## Features

**Game**
- Three modes: You vs AI, AI vs AI (two engines play each other) and Two players
- Three boards: 3 × 3 (3 in a row), 4 × 4 and 5 × 5 (4 in a row)
- Four levels: Easy, Medium, Hard and Master
- Undo, redo, hints, replay, and a history slider. **Play on from here** continues the game from any earlier move.

**Seeing the AI think**
- **Thinking**: what the AI played, how many positions it checked, how deep it looked, how fast it was, and a score for every move.
  On 3 × 3 it also compares how many positions Minimax, Alpha-Beta and Alpha-Beta + memory each need.
- **Search tree**: every first move the AI considered and every reply. Branches that Alpha-Beta skipped are shown faded.
- **AI vision**: colours every empty square by how good it is. W3 means a forced win in 3 moves, D a draw, L4 a loss.
- **Evaluation bar**: shows who is ahead.

**Coaching and review**
- **Coach**: grades each of your moves as Best, Good, Inaccuracy, Mistake or Blunder, and names the stronger move.
- **Review**: a chart of the evaluation over the game, move grades, and an accuracy score for each player.
- **Stats**: your results by board and level, unbeaten run and average accuracy, kept in the browser.

**Design**
- Neon look, with dark and light themes
- Animated marks, a win line, confetti, and sound effects that can be turned off
- Full keyboard play (press `?` for the shortcuts)
- Works on phones; honours reduced-motion settings

## The algorithms

| Algorithm | How it works | Positions for the first move on 3 × 3 |
|---|---|---|
| Minimax | Plays out every possible game. Each player is assumed to choose its best move. | 549,946 |
| Alpha-Beta | Minimax that stops looking at a move once one reply proves it is worse than a move already found. | 7,865 |
| Alpha-Beta + memory | Also remembers positions it has worked out (a *transposition table*), since different move orders reach the same position. | 2,169 |
| Monte Carlo Tree Search | Plays thousands of random games, and spends more of them on moves that win more often (UCT). | Up to 200,000 games in 1.5 s |

**Scoring.** A win scores `10000 + empty squares left`, so the AI prefers faster wins and slower losses. A draw scores 0.

**Bigger boards.** 4 × 4 and 5 × 5 have too many games to search completely. There the AI uses
*iterative deepening*: it searches 1, 2, 3… moves ahead until its 1.5-second budget runs out. Where
the search stops early, a heuristic estimates the position. It counts the lines still open to only one
player, and a line counts for more the more marks it holds.

**Levels.** Easy and Medium sometimes play a random move, and Medium looks only 2 moves ahead.
Hard looks 4 moves ahead. Master searches as far as it can.

**Move ordering.** Squares on more lines, and nearer the centre, are searched first. The best move from
the previous search is tried before the others. Good moves found early let Alpha-Beta skip more.

## Proof that it is unbeatable

The tests play the Master AI against **every possible sequence of opponent moves** on 3 × 3, with
each exact algorithm:

| AI plays | Wins | Draws | Losses |
|---|---|---|---|
| X (first) | 68 | 8 | **0** |
| O (second) | 368 | 153 | **0** |

The tests also check that:
- in each of the 4,520 unfinished positions, Alpha-Beta's move has the best possible value
- every algorithm gives the same value for every position
- the rules accept exactly the 5,478 positions that can happen in a real game

Monte Carlo is strong, but it is not guaranteed to be perfect.

## Files

```
game/rules.py        boards of any size: lines, wins, valid positions
game/search.py       Minimax, Alpha-Beta, transposition table, iterative deepening, Monte Carlo
game/ai.py           levels, move choice, analysis of every move, algorithm comparison
app.py               web server: POST /api with action "ai" or "analyse"
cli.py               terminal game
web/                 the page (HTML, CSS, JavaScript; no libraries)
tests/test_game.py   automated tests
```

The page keeps the game and the server is the AI. The server checks every board it receives.
It is meant for local use, not for public hosting.
