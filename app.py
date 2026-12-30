"""Web interface. Run `python app.py`, then open http://localhost:8001

The page keeps the game. The server is the AI: it chooses moves and analyses positions,
and checks every board it is sent.
"""
import json
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from game import ai
from game.rules import GAMES

WEB = Path(__file__).parent / "web"
FILES = {"/": ("index.html", "text/html"), "/style.css": ("style.css", "text/css"),
         "/app.js": ("app.js", "text/javascript")}


def respond(request):
    if not isinstance(request, dict):
        raise ValueError("Bad request.")
    size = request.get("size")
    if type(size) is not int or size not in GAMES:
        raise ValueError("Unknown board size.")
    game, board = GAMES[size], request.get("board")
    if not game.is_valid(board):
        raise ValueError("Invalid board.")
    if game.is_over(board):
        raise ValueError("The game is over.")
    action = request.get("action")
    if action == "analyse":
        return ai.analyse(size, board)
    if action == "ai":
        level, algorithm = request.get("level"), request.get("algorithm")
        if not isinstance(level, str) or level not in ai.LEVELS or algorithm not in ai.ALGORITHMS:
            raise ValueError("Unknown level or algorithm.")
        return ai.choose(game, board, level, algorithm)
    raise ValueError("Unknown action.")


class Handler(BaseHTTPRequestHandler):
    def send(self, status, body, kind):
        self.send_response(status)
        self.send_header("Content-Type", kind + "; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path not in FILES:
            return self.send(404, b"Not found", "text/plain")
        name, kind = FILES[self.path]
        self.send(200, (WEB / name).read_bytes(), kind)

    def do_POST(self):
        try:
            size = int(self.headers.get("Content-Length", 0))
            if self.path != "/api" or not 0 < size <= 2000:
                raise ValueError("Bad request.")
            status, reply = 200, respond(json.loads(self.rfile.read(size)))
        except ValueError as error:
            status, reply = 400, {"error": str(error)}
        self.send(status, json.dumps(reply).encode(), "application/json")

    def log_message(self, *args):
        pass


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8001
    print(f"Tic-Tac-Toe AI Lab is running at http://localhost:{port}  (Ctrl+C to stop)", flush=True)
    try:
        ThreadingHTTPServer(("127.0.0.1", port), Handler).serve_forever()
    except KeyboardInterrupt:
        pass
