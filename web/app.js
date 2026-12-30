'use strict';
/* Tic-Tac-Toe AI Lab.
   The page keeps the game and mirrors the rules for instant feedback.
   Every AI move and every analysis comes from the Python server (app.py). */

const $ = id => document.getElementById(id);
const el = (tag, cls, text) => {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined && text !== null) node.textContent = text;
  return node;
};
const sleep = ms => new Promise(done => setTimeout(done, ms));
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const fmt = n => Math.round(n).toLocaleString();
const has = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);

const IN_A_ROW = { 3: 3, 4: 4, 5: 4 };
const SIZES = [['3', '3 × 3', '3 in a row'], ['4', '4 × 4', '4 in a row'], ['5', '5 × 5', '4 in a row']];
const MODES = [['ai', 'You vs AI'], ['watch', 'AI vs AI'], ['duo', 'Two players']];
const LEVELS = { easy: 'Easy', medium: 'Medium', hard: 'Hard', master: 'Master' };
const ALGOS = {
  minimax: ['Minimax', 'Looks at every possible game. Perfect on 3 × 3, but slow.'],
  alphabeta: ['Alpha-Beta', 'Minimax that skips moves which cannot change the result.'],
  alphabeta_tt: ['Alpha-Beta + memory', 'Also remembers positions it has already worked out.'],
  mcts: ['Monte Carlo', 'Plays thousands of random games and keeps the moves that win most.'],
};
const QUALITY = { best: ['Best', 100], good: ['Good', 85], inaccuracy: ['Inaccuracy', 55], mistake: ['Mistake', 25], blunder: ['Blunder', 0] };
const MARK_SVG = {
  X: '<svg viewBox="0 0 100 100" class="x" aria-hidden="true"><path d="M24 24 76 76"/><path d="M76 24 24 76"/></svg>',
  O: '<svg viewBox="0 0 100 100" class="o" aria-hidden="true"><circle cx="50" cy="50" r="28" transform="rotate(-90 50 50)"/></svg>',
};
const ICONS = {
  soundOn: '<svg viewBox="0 0 24 24"><path d="M4 9v6h4l5 4V5L8 9H4z"/><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/></svg>',
  soundOff: '<svg viewBox="0 0 24 24"><path d="M4 9v6h4l5 4V5L8 9H4z"/><path d="M17 9l5 6M22 9l-5 6"/></svg>',
  moon: '<svg viewBox="0 0 24 24"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/></svg>',
  sun: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
};

/* ---------- settings and saved stats ---------- */
const DEFAULTS = {
  mode: 'ai', size: 3, human: 'X', speed: 700, auto: true, vision: false, coach: true, sound: true, theme: null,
  ai: { level: 'master', algo: 'alphabeta' }, X: { level: 'master', algo: 'alphabeta_tt' }, O: { level: 'master', algo: 'mcts' },
};
function load(key, fallback) {
  try {
    const value = JSON.parse(localStorage.getItem(key) || 'null');
    return value && typeof value === 'object' ? { ...fallback, ...value } : { ...fallback };
  } catch { return { ...fallback }; }
}
function save(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* private mode */ } }

const cfg = load('ttt-lab-settings', DEFAULTS);
if (!MODES.some(([m]) => m === cfg.mode)) cfg.mode = 'ai';
if (!has(IN_A_ROW, cfg.size)) cfg.size = 3;
cfg.size = Number(cfg.size);
if (cfg.human !== 'X' && cfg.human !== 'O') cfg.human = 'X';
if (!(cfg.speed >= 150 && cfg.speed <= 2000)) cfg.speed = 700;
if (cfg.theme !== 'light' && cfg.theme !== 'dark') cfg.theme = null;
for (const key of ['ai', 'X', 'O']) {
  const e = cfg[key] = { ...DEFAULTS[key], ...(cfg[key] && typeof cfg[key] === 'object' ? cfg[key] : {}) };
  if (!has(LEVELS, e.level)) e.level = DEFAULTS[key].level;
  if (!has(ALGOS, e.algo)) e.algo = DEFAULTS[key].algo;
}
const saveCfg = () => save('ttt-lab-settings', cfg);

const STATS0 = { games: {}, streak: 0, best: 0, accuracy: [] };
const stats = load('ttt-lab-stats', STATS0);
if (!stats.games || typeof stats.games !== 'object') stats.games = {};
if (!Array.isArray(stats.accuracy)) stats.accuracy = [];
const saveStats = () => save('ttt-lab-stats', stats);

/* ---------- rules (mirrors game/rules.py) ---------- */
let G;
function geometry(n) {
  const k = IN_A_ROW[n], lines = [];
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    for (const [dr, dc] of [[0, 1], [1, 0], [1, 1], [1, -1]]) {
      const er = r + dr * (k - 1), ec = c + dc * (k - 1);
      if (er >= 0 && er < n && ec >= 0 && ec < n) lines.push(Array.from({ length: k }, (_, i) => (r + dr * i) * n + c + dc * i));
    }
  }
  return { n, k, cells: n * n, lines, empty: '.'.repeat(n * n) };
}
const count = (b, m) => b.split(m).length - 1;
const turn = b => (count(b, 'X') === count(b, 'O') ? 'X' : 'O');
const other = m => (m === 'X' ? 'O' : 'X');
function winLine(b) {
  for (const line of G.lines) {
    const m = b[line[0]];
    if (m !== '.' && line.every(i => b[i] === m)) return line;
  }
  return null;
}
const sq = i => 'ABCDE'[i % G.n] + (Math.floor(i / G.n) + 1);

/* ---------- game state ---------- */
const tally = { ai: { you: 0, ai: 0, draw: 0 }, watch: { X: 0, O: 0, draw: 0 }, duo: { X: 0, O: 0, draw: 0 } };
let game, token = 0, thinking = false, paused = false, replaying = false;
let last = null;          // the last AI decision, shown in Thinking and Search tree
let openBranch = null;    // which first move is expanded in the search tree
let tab = 'think', focusCell = 0;
const pending = new Map(), solved = new Map();

const fresh = () => ({ plies: [], redo: [], view: null, over: false, line: null, winner: null, recorded: null, hint: null, note: '', error: '' });
const current = () => (game.plies.length ? game.plies[game.plies.length - 1].board : G.empty);
const boardAt = i => (i ? game.plies[i - 1].board : G.empty);
const shown = () => (game.view === null ? current() : boardAt(game.view));
const controller = mark => (cfg.mode === 'duo' ? 'human' : cfg.mode === 'watch' ? 'ai' : mark === cfg.human ? 'human' : 'ai');
const engine = mark => (cfg.mode === 'watch' ? cfg[mark] : cfg.ai);
const engineName = e => `${LEVELS[e.level]} · ${ALGOS[e.algo][0]}`;
const humanTurn = () => game.view === null && !game.over && !thinking && controller(turn(current())) === 'human';

/* ---------- server ---------- */
async function api(body) {
  const res = await fetch('/api', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({ error: 'The server sent an unreadable reply.' }));
  if (!res.ok) throw new Error(data.error || 'The request failed.');
  return data;
}
function analysis(board) {
  const key = G.n + board, size = G.n;
  if (!pending.has(key)) {
    const job = api({ action: 'analyse', size, board }).then(a => {
      solved.set(key, a);
      if (size === G.n) render();
      return a;
    });
    job.catch(() => pending.delete(key));
    pending.set(key, job);
  }
  return pending.get(key);
}
const known = board => solved.get(G.n + board);

/* ---------- flow ---------- */
function newGame() {
  token++;
  thinking = paused = replaying = false;
  stopScan();
  if (!G || G.n !== cfg.size) { G = geometry(cfg.size); buildBoard(); }
  game = fresh();
  last = null;
  openBranch = null;
  step();
}

async function step() {
  const b = current(), line = winLine(b);
  if (line || !b.includes('.')) return finish(line);
  analysis(b).catch(() => {});
  render();
  const mark = turn(b);
  if (controller(mark) !== 'ai' || paused || thinking || game.view !== null || game.error) return;
  const my = token, e = { ...engine(mark) }, started = performance.now();
  thinking = true;
  render();
  startScan();
  try {
    const info = await api({ action: 'ai', size: G.n, board: b, level: e.level, algorithm: e.algo });
    const wait = (cfg.mode === 'watch' ? cfg.speed : 420) - (performance.now() - started);
    if (wait > 0) await sleep(wait);
    if (my !== token) return;
    thinking = false;
    stopScan();
    last = { ...info, board: b, mark, size: G.n };
    openBranch = info.cell;
    place(info.cell, info);
  } catch (err) {
    if (my !== token) return;
    thinking = false;
    stopScan();
    game.error = err instanceof TypeError ? 'Cannot reach the AI. Check that app.py is running, then press Retry.' : err.message;
    render();
  }
}

function place(cell, info = null) {
  const before = current(), mark = turn(before);
  const ply = { before, board: before.slice(0, cell) + mark + before.slice(cell + 1), cell, mark, by: info ? 'ai' : 'human', info, quality: null, eval: null };
  game.plies.push(ply);
  game.redo = [];
  game.hint = null;
  game.note = '';
  sfx(mark);
  annotate(ply);
  step();
}

function annotate(ply) {
  const size = G.n;
  analysis(ply.before).then(a => {
    if (size !== G.n) return;
    const s = a.scores[ply.cell];
    ply.quality = classify(a, ply.cell);
    ply.eval = fromX(s, ply.mark);
    if (ply.by === 'human' && cfg.coach && game.plies.includes(ply)) coach(ply, a);
    render();
  }).catch(() => {});
}

/* How good was a move compared with the best one? */
function classify(a, cell) {
  const s = a.scores[cell], best = a.scores[a.best];
  if (s.value >= best.value) return 'best';
  const rank = { loss: 0, eval: 1, draw: 1, win: 2 };
  if (s.kind === 'loss') return 'blunder';
  if (rank[best.kind] - rank[s.kind] >= 1) return 'mistake';
  if (s.kind === 'eval' || best.kind === 'eval') {
    const gap = best.value - s.value;
    return gap < 15 ? 'good' : gap < 60 ? 'inaccuracy' : gap < 250 ? 'mistake' : 'blunder';
  }
  return 'good';   // same result, only slower (or a slower loss)
}

/* A move's score is from the mover's side; the bar and chart show X's side. */
function fromX(s, mark) {
  const sign = mark === 'X' ? 1 : -1, left = s.plies - 1;
  if (s.kind === 'win') return { norm: sign, text: left ? `${mark} wins in ${left}` : `${mark} won` };
  if (s.kind === 'loss') return { norm: -sign, text: `${other(mark)} wins in ${left}` };
  if (s.kind === 'draw') return { norm: 0, text: 'Draw with best play' };
  const v = s.value * sign;
  return { norm: s.norm * sign, text: v === 0 ? 'Even' : `${v > 0 ? 'X' : 'O'} +${Math.abs(v)}` };
}

function finish(line) {
  const b = current();
  if (!game.over) {
    game.over = true;
    game.line = line;
    game.winner = line ? b[line[0]] : null;
    record(1);
    celebrate();
    const my = token, size = G.n;
    if (cfg.mode === 'ai') {
      const plies = game.plies.slice();
      Promise.all(plies.map(p => analysis(p.before))).then(() => {
        if (size !== G.n) return;
        const mine = plies.filter(p => p.by === 'human' && p.quality);
        if (!mine.length) return;
        stats.accuracy.push(Math.round(mine.reduce((t, p) => t + QUALITY[p.quality][1], 0) / mine.length));
        stats.accuracy = stats.accuracy.slice(-20);
        saveStats();
        render();
      }).catch(() => {});
    }
    if (cfg.mode === 'watch' && cfg.auto) setTimeout(() => { if (my === token && !paused && game.view === null) newGame(); }, 2600);
  }
  render();
}

function resultKey() {
  if (cfg.mode === 'ai') return !game.winner ? 'draw' : game.winner === cfg.human ? 'you' : 'ai';
  return game.winner || 'draw';
}
function record(sign) {
  const key = sign > 0 ? resultKey() : game.recorded;
  if (!key) return;
  tally[cfg.mode][key] += sign;
  game.recorded = sign > 0 ? key : null;
  if (cfg.mode !== 'ai') return;
  const id = `${G.n}|${cfg.ai.level}`;
  const row = stats.games[id] = { you: 0, ai: 0, draw: 0, ...stats.games[id] };
  row[key] = Math.max(0, row[key] + sign);
  if (sign > 0) {
    stats.streak = key === 'ai' ? 0 : stats.streak + 1;
    stats.best = Math.max(stats.best, stats.streak);
  }
  saveStats();
}

function reopen() {   // the game is being continued after it had ended
  if (!game.over) return;
  record(-1);
  game.over = false;
  game.line = game.winner = null;
}

function stopAll() {
  token++;
  thinking = replaying = false;
  stopScan();
  game.view = null;
  game.hint = null;
  game.error = '';
}

const canUndo = () => cfg.mode !== 'watch' && game.plies.some(p => p.by === 'human');
function undo() {
  if (!canUndo()) return;
  stopAll();
  reopen();
  do game.redo.push(game.plies.pop());
  while (cfg.mode === 'ai' && game.plies.length && controller(turn(current())) !== 'human');
  game.note = 'Move taken back.';
  step();
}
function redo() {
  if (cfg.mode === 'watch' || !game.redo.length) return;
  stopAll();
  do game.plies.push(game.redo.pop());
  while (cfg.mode === 'ai' && game.redo.length && controller(turn(current())) !== 'human');
  game.note = '';
  step();
}
async function hint() {
  if (!humanTurn()) return;
  const b = current(), my = token;
  game.note = 'Looking for the best move…';
  render();
  try {
    const a = await analysis(b);
    if (my !== token || b !== current()) return;
    game.hint = a.best;
    const s = a.scores[a.best];
    game.note = `Try ${sq(a.best)}: ${s.kind === 'win' ? `it forces a win in ${s.plies}` : s.kind === 'draw' ? 'it holds the draw' : s.kind === 'loss' ? 'it holds out longest' : `the best score, ${s.text}`}.`;
  } catch (err) {
    game.note = err.message;
  }
  render();
}
function setView(i) {
  replaying = false;
  game.view = i >= game.plies.length ? null : Math.max(0, i);
  render();
  if (game.view === null) step();
}
function playFromHere() {
  if (game.view === null) return;
  const keep = game.view;
  stopAll();
  reopen();
  game.plies = game.plies.slice(0, keep);
  game.redo = [];
  last = null;
  step();
}
async function replay() {
  if (!game.plies.length || (thinking && game.view === null)) return;
  token++;
  thinking = false;
  stopScan();
  const my = token;
  replaying = true;
  for (let i = 0; i <= game.plies.length; i++) {
    if (my !== token || !replaying) return;
    game.view = i;
    render();
    if (i) sfx(game.plies[i - 1].mark);
    await sleep(reduced.matches ? 300 : 700);
  }
  if (my === token && replaying) { replaying = false; setView(game.plies.length); }
}
function togglePause() {
  if (cfg.mode !== 'watch') return;
  paused = !paused;
  if (paused) { token++; thinking = false; stopScan(); render(); } else step();
}

function humanClick(i) {
  const b = current();
  if (!humanTurn() || b[i] !== '.') return;
  place(i);
}

/* ---------- board ---------- */
function buildBoard() {
  const board = $('board');
  board.style.setProperty('--n', G.n);
  for (const id of ['cols', 'rows']) $(id).style.setProperty('--n', G.n);
  board.replaceChildren();
  for (let i = 0; i < G.cells; i++) {
    const cell = el('button', 'cell');
    cell.type = 'button';
    cell.tabIndex = i === 0 ? 0 : -1;
    cell.dataset.mark = '.';
    cell.append(el('span', 'mark'), el('span', 'tag'));
    cell.addEventListener('click', () => { focusCell = i; humanClick(i); });
    board.append(cell);
  }
  $('cols').replaceChildren(...[...'ABCDE'.slice(0, G.n)].map(l => el('span', null, l)));
  $('rows').replaceChildren(...Array.from({ length: G.n }, (_, i) => el('span', null, i + 1)));
  focusCell = 0;
}

function heat(s) {
  if (s.kind === 'win') return ['good', `W${s.plies}`, 'var(--good)', 38];
  if (s.kind === 'loss') return ['bad', `L${s.plies}`, 'var(--bad)', 26];
  if (s.kind === 'draw') return ['even', 'D', 'var(--warn)', 16];
  const strength = Math.round(10 + Math.abs(s.norm) * 30);
  return s.value > 0 ? ['good', `+${s.value}`, 'var(--good)', strength] : s.value < 0 ? ['bad', String(s.value), 'var(--bad)', strength] : ['even', '0', 'var(--warn)', 12];
}

function renderBoard() {
  const b = shown(), live = game.view === null, mark = turn(b);
  const a = cfg.vision && live && !game.over ? known(b) : null;
  const lastPly = live ? game.plies[game.plies.length - 1] : game.plies[game.view - 1];
  const open = humanTurn();
  const line = live ? game.line : winLine(b);
  const board = $('board');
  board.classList.toggle('viewing', !live);
  board.style.setProperty('--wc', line ? `var(--${b[line[0]].toLowerCase()})` : 'var(--x)');
  [...board.children].forEach((cell, i) => {
    const m = b[i], tag = cell.lastChild;
    if (cell.dataset.mark !== m) {
      cell.firstChild.innerHTML = MARK_SVG[m] || '';
      cell.classList.toggle('fresh', m !== '.');
      cell.dataset.mark = m;
    }
    cell.classList.toggle('last', !!lastPly && lastPly.cell === i);
    cell.classList.toggle('win', !!line && line.includes(i));
    cell.classList.toggle('hint', live && game.hint === i);
    cell.classList.toggle('open', open && m === '.');
    cell.dataset.ghost = mark;
    const s = a && m === '.' ? a.scores[i] : null;
    cell.classList.toggle('heat', !!s);
    if (s) {
      const [cls, text, color, pct] = heat(s);
      cell.style.setProperty('--heat', `color-mix(in srgb, ${color} ${pct}%, transparent)`);
      tag.textContent = text;
      tag.className = 'tag ' + cls;
    } else {
      tag.textContent = '';
    }
    cell.setAttribute('aria-label', `${sq(i)}, ${m === '.' ? 'empty' : m}${s ? `, ${s.text} for ${mark}` : ''}`);
    cell.setAttribute('aria-disabled', String(!(open && m === '.')));
  });
  strike(line, b);
}

function strike(line, b) {
  const svg = $('strike'), key = line ? line.join() + b[line[0]] : '';
  if (svg.dataset.key === key) return;
  svg.dataset.key = key;
  svg.replaceChildren();
  if (!line) return;
  const n = G.n, at = i => [i % n + 0.5, Math.floor(i / n) + 0.5];
  const [x1, y1] = at(line[0]), [x2, y2] = at(line[line.length - 1]);
  const dx = (x2 - x1) / (line.length - 1) * 0.32, dy = (y2 - y1) / (line.length - 1) * 0.32;
  svg.setAttribute('viewBox', `0 0 ${n} ${n}`);
  svg.setAttribute('preserveAspectRatio', 'none');
  const ln = document.createElementNS('http://www.w3.org/2000/svg', 'line');
  Object.entries({ x1: x1 - dx, y1: y1 - dy, x2: x2 + dx, y2: y2 + dy }).forEach(([k, v]) => ln.setAttribute(k, v));
  ln.setAttribute('class', b[line[0]].toLowerCase());
  svg.append(ln);
}

let scanTimer = null;
function startScan() {
  stopScan();
  if (reduced.matches) return;
  scanTimer = setInterval(() => {
    const cells = [...$('board').children].filter(c => c.dataset.mark === '.');
    cells.forEach(c => c.classList.remove('scan'));
    if (cells.length) cells[Math.floor(Math.random() * cells.length)].classList.add('scan');
  }, 120);
}
function stopScan() {
  clearInterval(scanTimer);
  scanTimer = null;
  document.querySelectorAll('.cell.scan').forEach(c => c.classList.remove('scan'));
}

/* ---------- arena ---------- */
function renderPlayers() {
  const b = current();
  for (const mark of 'XO') {
    const card = $('p' + mark), e = engine(mark);
    let name, role;
    if (cfg.mode === 'ai') [name, role] = mark === cfg.human ? ['You', 'Human'] : ['AI', engineName(e)];
    else if (cfg.mode === 'watch') [name, role] = [`Engine ${mark}`, engineName(e)];
    else [name, role] = [mark === 'X' ? 'Player 1' : 'Player 2', 'Human'];
    card.querySelector('b').textContent = name;
    card.querySelector('small').textContent = role;
    const t = tally[cfg.mode];
    card.querySelector('.score').textContent = cfg.mode === 'ai' ? (mark === cfg.human ? t.you : t.ai) : t[mark];
    card.classList.toggle('active', !game.over && game.view === null && turn(b) === mark);
    card.classList.toggle('thinking', thinking && turn(b) === mark);
    card.classList.toggle('winner', game.winner === mark);
  }
  $('drawScore').textContent = tally[cfg.mode].draw;
}

function statusText() {
  if (game.error) return game.error;
  if (game.view !== null) return game.view ? `Move ${game.view} of ${game.plies.length}` : 'Start position';
  if (game.note) return game.note;
  const perfect = G.n === 3 && cfg.ai.level === 'master' && cfg.ai.algo !== 'mcts';
  if (game.over) {
    if (cfg.mode === 'ai') {
      if (!game.winner) return perfect ? 'Draw. Against perfect play, a draw is the best you can do.' : "It's a draw.";
      return game.winner === cfg.human ? 'You beat the AI!' : 'The AI wins this one.';
    }
    if (cfg.mode === 'watch') return game.winner ? `${engineName(engine(game.winner))} wins as ${game.winner}.` : 'Draw.';
    return game.winner ? `${game.winner} wins!` : "It's a draw.";
  }
  const mark = turn(current());
  if (paused) return 'Paused.';
  if (thinking) return cfg.mode === 'watch' ? `${mark} is thinking…` : 'The AI is thinking…';
  if (cfg.mode === 'duo') return `${mark} to move. Get ${G.k} in a row.`;
  return `Your move. You are ${mark}; get ${G.k} in a row.`;
}

function renderArena() {
  const status = $('status');
  status.textContent = statusText();
  status.classList.toggle('error', !!game.error);
  $('retryBtn').hidden = !game.error;

  // evaluation of the shown position, from X's side
  const idx = game.view ?? game.plies.length;
  let ev = idx ? game.plies[idx - 1].eval : { norm: 0, text: G.n === 3 ? 'Draw with best play' : 'Even' };
  if (idx && game.over && idx === game.plies.length && !game.winner) ev = { norm: 0, text: 'Draw' };
  if (ev) {
    $('evalbar').querySelector('.fill').style.height = `${(1 + ev.norm) * 50}%`;
    $('evalText').textContent = ev.text;
    $('evalbar').setAttribute('aria-label', `Evaluation: ${ev.text}`);
  }

  const viewing = game.view !== null;
  $('viewbar').hidden = !viewing;
  $('viewText').textContent = viewing ? (replaying ? 'Replaying…' : 'Looking back') : '';
  $('fromHere').hidden = replaying || game.view === game.plies.length;
  $('undoBtn').disabled = !canUndo();
  $('redoBtn').disabled = cfg.mode === 'watch' || !game.redo.length;
  $('hintBtn').disabled = !humanTurn();
  $('replayBtn').disabled = !game.plies.length || replaying;
  $('pauseBtn').hidden = cfg.mode !== 'watch';
  $('pauseBtn').firstChild.textContent = paused ? 'Resume ' : 'Pause ';
  $('undoBtn').hidden = $('redoBtn').hidden = cfg.mode === 'watch';
  const scrub = $('scrub');
  scrub.max = game.plies.length;
  scrub.value = game.view ?? game.plies.length;
  scrub.disabled = !game.plies.length;
}

/* ---------- setup panel ---------- */
const syncers = [];
function segmented(box, options, get, set) {
  box.setAttribute('role', 'radiogroup');
  for (const [value, label, sub] of options) {
    const b = el('button', 'opt');
    b.type = 'button';
    b.setAttribute('role', 'radio');
    b.dataset.value = value;
    b.setAttribute('aria-label', sub ? `${label}, ${sub}` : label);
    b.append(el('span', 'opt-label', label));
    if (sub) b.append(el('small', null, sub));
    b.addEventListener('click', () => { if (String(get()) !== value) set(value); });
    box.append(b);
  }
  box.addEventListener('keydown', e => {
    const dir = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!dir) return;
    e.preventDefault();
    e.stopPropagation();
    const items = [...box.children], i = items.indexOf(document.activeElement);
    const next = items[(i + dir + items.length) % items.length];
    next.click();
    next.focus();
  });
  syncers.push(() => {
    for (const b of box.children) {
      const on = b.dataset.value === String(get());
      b.setAttribute('aria-checked', String(on));
      b.tabIndex = on ? 0 : -1;
    }
  });
}

function engineBlock(key, title, mark) {
  const box = el('section', 'engine');
  box.dataset.key = key;
  const head = el('h2');
  if (mark) head.append(el('span', `mk ${mark.toLowerCase()}`, mark));
  head.append(title);
  const level = el('div', 'seg seg-4');
  level.setAttribute('aria-label', `${title} level`);
  segmented(level, Object.entries(LEVELS).map(([v, l]) => [v, l]), () => cfg[key].level, v => { cfg[key].level = v; saveCfg(); render(); });
  const algos = el('div', 'algos');
  algos.setAttribute('aria-label', `${title} algorithm`);
  segmented(algos, Object.entries(ALGOS).map(([v, [l, d]]) => [v, l, d]), () => cfg[key].algo, v => { cfg[key].algo = v; saveCfg(); render(); });
  const note = el('p', 'note');
  syncers.push(() => {
    const e = cfg[key];
    note.textContent = e.level === 'easy' || e.level === 'medium' ? `${LEVELS[e.level]} sometimes plays a random move, so it can be beaten.`
      : G.n > 3 ? 'On bigger boards the AI looks as many moves ahead as it can in about 1.5 seconds.'
      : e.algo === 'mcts' ? 'Monte Carlo is strong, but it is not guaranteed to be perfect.'
      : e.level === 'master' ? 'Searches to the end of every game: it cannot lose.' : 'Looks 4 moves ahead.';
  });
  box.append(head, el('p', 'label', 'Level'), level, el('p', 'label', 'Algorithm'), algos, note);
  return box;
}

function buildSetup() {
  segmented($('modeSeg'), MODES, () => cfg.mode, v => { cfg.mode = v; saveCfg(); newGame(); });
  segmented($('sizeSeg'), SIZES, () => cfg.size, v => { cfg.size = Number(v); saveCfg(); newGame(); });
  segmented($('sideSeg'), [['X', 'X', 'moves first'], ['O', 'O', 'moves second']], () => cfg.human, v => { cfg.human = v; saveCfg(); newGame(); });
  const blocks = [engineBlock('ai', 'Opponent'), engineBlock('X', 'Engine X', 'X'), engineBlock('O', 'Engine O', 'O')];
  blocks[1].classList.add('compact');
  blocks[2].classList.add('compact');
  $('engines').append(...blocks);
  for (const id of ['vision', 'coach', 'auto']) {
    $(id).checked = cfg[id];
    $(id).addEventListener('change', () => { cfg[id] = $(id).checked; saveCfg(); render(); });
  }
  $('speed').value = cfg.speed;
  $('speed').addEventListener('input', () => { cfg.speed = Number($('speed').value); saveCfg(); render(); });
}

function renderSetup() {
  syncers.forEach(sync => sync());
  $('sideBox').hidden = cfg.mode !== 'ai';
  $('speedBox').hidden = cfg.mode !== 'watch';
  for (const block of $('engines').children) block.hidden = cfg.mode === 'duo' || (block.dataset.key === 'ai') !== (cfg.mode === 'ai');
  $('speedOut').textContent = `${(cfg.speed / 1000).toFixed(2)} s`;
  $('vision').checked = cfg.vision;
  const dark = document.documentElement.dataset.theme === 'dark';
  $('themeBtn').innerHTML = dark ? ICONS.sun : ICONS.moon;
  $('themeBtn').setAttribute('aria-label', dark ? 'Use light theme' : 'Use dark theme');
  $('soundBtn').innerHTML = cfg.sound ? ICONS.soundOn : ICONS.soundOff;
  $('soundBtn').setAttribute('aria-pressed', String(cfg.sound));
  $('soundBtn').setAttribute('aria-label', 'Sound');
}

/* ---------- insight tabs ---------- */
function mini(board, highlight, big = false) {
  const box = el('div', big ? 'mini big' : 'mini');
  box.style.setProperty('--n', G.n);
  [...board].forEach((m, i) => {
    const s = el('span', m === '.' ? '' : m.toLowerCase(), m === '.' ? '' : m);
    if (i === highlight) s.classList.add('hl');
    box.append(s);
  });
  return box;
}
const tone = v => (v > 0 ? 'good' : v < 0 ? 'bad' : 'even');
function card(label, value) {
  const c = el('div', 'card');
  c.append(el('small', null, label), el('b', null, value));
  return c;
}
function barRow(label, pct, value, cls = '', rowCls = '') {
  const row = el('div', 'barrow ' + rowCls);
  const track = el('div', 'track'), fill = el('i', cls);
  fill.style.width = `${Math.max(2, Math.min(100, pct))}%`;
  track.append(fill);
  row.append(el('span', 'sq', label), track, el('span', 'num', value));
  return row;
}

function renderThink(box) {
  if (!last || last.size !== G.n) {
    box.append(el('p', 'eyebrow', 'How the AI decides'), el('p', 'headline', 'Waiting for the first AI move'));
    box.append(el('p', 'story', 'Every move the AI makes is explained here: how far it looked, how many positions it checked and what it expects.'));
    const list = el('div', 'intro');
    for (const [name, desc] of Object.values(ALGOS)) {
      const c = el('div', 'card');
      c.append(el('b', null, name), el('p', null, desc));
      list.append(c);
    }
    box.append(list);
    return;
  }
  const L = last, eyebrow = el('p', 'eyebrow');
  eyebrow.append(el('span', `mk ${L.mark.toLowerCase()}`, L.mark), `${LEVELS[L.level]} · ${ALGOS[L.algorithm][0]}`);
  box.append(eyebrow, el('p', 'headline', `Played ${sq(L.cell)}`));
  const a = known(L.board);
  if (L.method === 'random') {
    box.append(el('p', 'story', `This was a random move. ${LEVELS[L.level]} does this sometimes so that it can be beaten.`));
  } else if (L.method === 'mcts') {
    const top = L.moves[0];
    box.append(el('p', 'story', `Played ${fmt(L.simulations)} random games from here in ${fmt(L.ms)} ms, then chose the move it tried most often. Its simulated games won or drew ${Math.round(top.rate * 100)}% of the time.`));
    const cards = el('div', 'cards');
    cards.append(card('Simulations', fmt(L.simulations)), card('Time', `${fmt(L.ms)} ms`), card('Per second', fmt(L.simulations / Math.max(L.ms, 1) * 1000)));
    box.append(cards, el('h3', null, 'Moves it explored most'));
    const bars = el('div', 'bars'), most = top.visits;
    for (const m of L.moves.slice(0, 7)) {
      bars.append(barRow(sq(m.cell), m.visits / most * 100, `${fmt(m.visits)} · ${Math.round(m.rate * 100)}%`, m.rate >= 0.5 ? 'good' : 'bad', m.cell === L.cell ? 'chosen' : ''));
    }
    box.append(bars, el('p', 'callout', 'Monte Carlo Tree Search: pick a promising move, play the rest of the game at random, record who won, and repeat. Moves that win more get explored more.'));
  } else {
    const o = L.outcome, deep = L.exact ? 'to the end of every game' : `${L.depth} moves ahead`;
    const expect = o.kind === 'win' ? `It has found a forced win: the game ends within ${o.plies} move${o.plies === 1 ? "" : "s"}.`
      : o.kind === 'draw' ? 'With best play from both sides, this is a draw.'
      : o.kind === 'loss' ? 'The opponent can force a win, so it chose the move that holds out longest.'
      : `No forced result within ${L.depth} moves; it rates its position ${o.text}.`;
    box.append(el('p', 'story', `Checked ${fmt(L.nodes)} positions, looking ${deep}, in ${fmt(L.ms)} ms. ${expect}`));
    const cards = el('div', 'cards');
    cards.append(card('Positions', fmt(L.nodes)), card('Depth', L.exact ? `${L.depth} · end` : L.depth), card('Time', `${fmt(L.ms)} ms`),
      card('Per second', fmt(L.nodes / Math.max(L.ms, 1) * 1000)), card('Cut-offs', L.algorithm === 'minimax' ? '—' : fmt(L.cutoffs)),
      card('Memory hits', L.algorithm === 'alphabeta_tt' ? fmt(L.hits) : '—'));
    box.append(cards);
  }
  if (a) {
    box.append(el('h3', null, `Every move, scored for ${L.mark}`));
    const bars = el('div', 'bars');
    const moves = Object.entries(a.scores).sort((p, q) => q[1].value - p[1].value).slice(0, 8);
    for (const [cell, s] of moves) bars.append(barRow(sq(+cell), (s.norm + 1) * 50, s.text, tone(s.norm), +cell === L.cell ? 'chosen' : ''));
    box.append(bars);
    if (!a.exact) box.append(el('p', 'story', `Scores look ${a.depth} moves ahead. A number is a guess: + favours ${L.mark}.`));
  }
  if (L.compare) {
    const c = L.compare, top = Math.log10(c.minimax + 1);
    box.append(el('h3', null, 'Same position, three exact algorithms'));
    const bars = el('div', 'bars');
    for (const key of ['minimax', 'alphabeta', 'alphabeta_tt']) {
      bars.append(barRow(ALGOS[key][0], Math.log10(c[key] + 1) / top * 100, fmt(c[key]), '', 'wide' + (key === L.algorithm ? ' current' : '')));
    }
    box.append(bars, el('p', 'callout', `All three choose an equally good move. Alpha-Beta checks ${(100 * (1 - c.alphabeta / c.minimax)).toFixed(1)}% fewer positions than Minimax, and adding memory saves ${(100 * (1 - c.alphabeta_tt / c.alphabeta)).toFixed(0)}% more. Bar lengths use a log scale.`));
  }
}

function treeNode(node, board, mark, depth, i) {
  const after = board.slice(0, node.cell) + mark + board.slice(node.cell + 1);
  const b = el('button', 'tnode');
  b.type = 'button';
  b.style.setProperty('--i', i);
  b.append(mini(after, node.cell));
  const sym = node.bound === 'atmost' ? '≤ ' : node.bound === 'atleast' ? '≥ ' : '';
  b.append(el('span', 'val ' + (node.pruned ? '' : tone(node.value)), node.pruned ? 'skipped' : sym + node.text));
  const title = `${mark} plays ${sq(node.cell)}. ` + (node.pruned ? 'Never examined: an earlier reply already proved this branch could not matter.'
    : `${sym ? (sym.startsWith('≤') ? 'At most ' : 'At least ') : ''}${node.text} for the AI.`);
  b.title = title;
  b.setAttribute('aria-label', title);
  if (node.pruned) b.classList.add('pruned');
  if (depth === 1 && node.cell === last.cell) b.classList.add('best');
  if (depth === 1 && node.children) {
    b.setAttribute('aria-expanded', String(openBranch === node.cell));
    if (openBranch === node.cell) b.classList.add('open');
    b.addEventListener('click', () => { openBranch = openBranch === node.cell ? null : node.cell; render(); });
  } else {
    b.disabled = depth === 2 || !node.children;
  }
  return b;
}

function renderTree(box) {
  if (!last || last.size !== G.n || last.method === 'random') {
    box.append(el('p', 'headline', 'Search tree'));
    box.append(el('p', 'story', last && last.method === 'random' ? 'The last AI move was random, so there was no search to show.' : 'After the AI moves, its search appears here: each move it considered, each reply, and the branches Alpha-Beta skipped.'));
    return;
  }
  const L = last, tree = el('div', 'tree');
  const root = el('div', 'tree-root');
  const rootText = el('div');
  rootText.append(el('p', 'eyebrow', `${L.mark} to move · ${ALGOS[L.algorithm][0]}`), el('p', 'story', 'The position the AI searched from.'));
  root.append(mini(L.board, -1, true), rootText);
  tree.append(root);
  if (L.method === 'mcts') {
    tree.append(el('h3', null, 'First moves, by simulations'));
    const row = el('div', 'tree-row');
    L.moves.forEach((m, i) => {
      const b = treeNode({ cell: m.cell, value: m.rate - 0.5, text: `${fmt(m.visits)} · ${Math.round(m.rate * 100)}%` }, L.board, L.mark, 2, i);
      if (m.cell === L.cell) b.classList.add('best');
      row.append(b);
    });
    tree.append(row, el('p', 'callout', 'Each card: how many simulated games started with that move, and the share it won or drew. Monte Carlo builds its tree from these games instead of checking every reply.'));
    box.append(tree);
    return;
  }
  const first = L.trace, replies = first.flatMap(n => n.children || []);
  const prunedFirst = first.filter(n => n.pruned).length, prunedReplies = replies.filter(n => n.pruned).length;
  tree.append(el('h3', null, `${first.length} first moves${prunedFirst ? `, ${prunedFirst} skipped` : ''} · ${replies.length} replies, ${prunedReplies} skipped`));
  const row = el('div', 'tree-row');
  first.forEach((node, i) => row.append(treeNode(node, L.board, L.mark, 1, i)));
  tree.append(row);
  const open = first.find(n => n.cell === openBranch && n.children);
  if (open) {
    const after = L.board.slice(0, open.cell) + L.mark + L.board.slice(open.cell + 1);
    tree.append(el('h3', null, `${other(L.mark)}'s replies to ${L.mark} ${sq(open.cell)}`));
    const kids = el('div', 'tree-row kids');
    open.children.forEach((node, i) => kids.append(treeNode(node, after, other(L.mark), 2, i)));
    if (!open.children.length) kids.append(el('p', 'story', 'This move ends the game, so there are no replies.'));
    tree.append(kids);
  } else {
    tree.append(el('p', 'story', 'Choose a first move to see the replies the AI considered.'));
  }
  const legend = el('div', 'legend');
  for (const [b, t] of [['Values', 'are from the AI\'s side: "Win in 5" means the game ends within 5 moves.'],
    ['≤ and ≥', 'mean the search proved a limit without finding the exact value, because the exact value could not change its choice.'],
    ['Skipped', 'branches were pruned: once one reply showed a move was worse than one already found, the other replies were not needed.'],
    ['Outlined', 'is the move the AI played.']]) {
    const p = el('p');
    p.append(el('b', null, b + ' '), t);
    legend.append(p);
  }
  if (L.algorithm === 'minimax') legend.prepend(el('p', 'callout', 'Minimax never skips anything. Switch to Alpha-Beta to see pruning.'));
  tree.append(legend);
  box.append(tree);
}

function chart() {
  const W = 320, H = 130, P = 12, n = game.plies.length;
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.setAttribute('class', 'chart');
  svg.setAttribute('role', 'img');
  let prev = 0;
  const pts = [[0, 0]].concat(game.plies.map((p, i) => [i + 1, p.eval ? (prev = p.eval.norm) : prev]));
  const X = i => P + i * (W - 2 * P) / Math.max(n, 1), Y = v => H / 2 - v * (H / 2 - P);
  const path = pts.map(([i, v], k) => `${k ? 'L' : 'M'}${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join('');
  const area = `${path}L${X(n)},${H / 2}L${X(0)},${H / 2}Z`;
  const make = (tag, attrs) => {
    const node = document.createElementNS(ns, tag);
    Object.entries(attrs).forEach(([k, v]) => node.setAttribute(k, v));
    svg.append(node);
    return node;
  };
  const id = 'c' + Math.random().toString(36).slice(2, 7);
  const defs = make('defs', {});
  for (const [suffix, y, h] of [['t', 0, H / 2], ['b', H / 2, H / 2]]) {
    const cp = document.createElementNS(ns, 'clipPath');
    cp.setAttribute('id', id + suffix);
    const r = document.createElementNS(ns, 'rect');
    Object.entries({ x: 0, y, width: W, height: h }).forEach(([k, v]) => r.setAttribute(k, v));
    cp.append(r);
    defs.append(cp);
  }
  make('path', { d: area, class: 'ax', 'clip-path': `url(#${id}t)` });
  make('path', { d: area, class: 'ao', 'clip-path': `url(#${id}b)` });
  make('line', { x1: P, x2: W - P, y1: H / 2, y2: H / 2, class: 'axis' });
  make('path', { d: path, class: 'line' });
  make('text', { x: 4, y: 11 }).textContent = 'X better';
  make('text', { x: 4, y: H - 4 }).textContent = 'O better';
  const view = game.view ?? n;
  make('line', { x1: X(view), x2: X(view), y1: 4, y2: H - 4, class: 'cursor' });
  game.plies.forEach((p, i) => {
    const color = { best: 'var(--good)', good: 'var(--good)', inaccuracy: 'var(--warn)', mistake: 'var(--bad)', blunder: 'var(--bad)' }[p.quality] || 'var(--faint)';
    const dot = make('circle', { cx: X(i + 1), cy: Y(pts[i + 1][1]), r: p.quality === 'blunder' || p.quality === 'mistake' ? 5 : 3.6, fill: color });
    const t = document.createElementNS(ns, 'title');
    t.textContent = `Move ${i + 1}: ${p.mark} ${sq(p.cell)}${p.quality ? ', ' + QUALITY[p.quality][0] : ''}`;
    dot.append(t);
    dot.addEventListener('click', () => setView(i + 1));
  });
  svg.setAttribute('aria-label', 'Evaluation after each move. Above the middle favours X, below favours O.');
  return svg;
}

function accuracyOf(mark) {
  const graded = game.plies.filter(p => p.mark === mark && p.quality);
  return graded.length ? Math.round(graded.reduce((t, p) => t + QUALITY[p.quality][1], 0) / graded.length) : null;
}

function renderReview(box) {
  if (!game.plies.length) {
    box.append(el('p', 'headline', 'Game review'), el('p', 'story', 'Each move is graded against the best move in its position, from Best to Blunder. Play a few moves to fill this in.'));
    return;
  }
  const acc = el('div', 'acc');
  for (const mark of 'XO') {
    const a = accuracyOf(mark), c = card(`${mark} accuracy`, a === null ? '—' : `${a}%`);
    c.classList.add(mark.toLowerCase());
    const counts = game.plies.filter(p => p.mark === mark && p.quality).reduce((t, p) => (t[p.quality] = (t[p.quality] || 0) + 1, t), {});
    c.append(el('small', null, ['best', 'mistake', 'blunder'].filter(q => counts[q]).map(q => `${counts[q]} ${QUALITY[q][0].toLowerCase()}`).join(' · ') || ' '));
    acc.append(c);
  }
  box.append(acc, chart());
  const list = el('ol', 'moves');
  game.plies.forEach((p, i) => {
    const li = el('li'), b = el('button');
    b.type = 'button';
    if (game.view === i + 1) b.classList.add('viewing');
    const who = cfg.mode === 'ai' ? (p.by === 'human' ? 'you' : 'AI') : cfg.mode === 'watch' ? ALGOS[engine(p.mark).algo][0] : '';
    b.append(el('span', 'n', i + 1), el('span', 'm ' + p.mark.toLowerCase(), p.mark), el('span', 'mono', sq(p.cell)),
      el('span', 'ev', `${who}${who && p.eval ? ' · ' : ''}${p.eval ? p.eval.text : ''}`),
      el('span', 'q q-' + (p.quality || 'pending'), p.quality ? QUALITY[p.quality][0] : '…'));
    b.addEventListener('click', () => setView(i + 1));
    li.append(b);
    list.append(li);
  });
  box.append(list);
}

function renderStats(box) {
  const rows = Object.entries(stats.games);
  const total = rows.reduce((t, [, r]) => ({ you: t.you + r.you, ai: t.ai + r.ai, draw: t.draw + r.draw }), { you: 0, ai: 0, draw: 0 });
  const games = total.you + total.ai + total.draw;
  const avg = stats.accuracy.length ? Math.round(stats.accuracy.reduce((a, b) => a + b, 0) / stats.accuracy.length) : null;
  box.append(el('p', 'eyebrow', 'You vs AI · saved in this browser'));
  const grid = el('div', 'stat-grid');
  grid.append(card('Games', fmt(games)), card('Won · drawn · lost', `${total.you} · ${total.draw} · ${total.ai}`),
    card('Unbeaten run', `${stats.streak} (best ${stats.best})`), card('Accuracy, last 20', avg === null ? '—' : `${avg}%`));
  box.append(grid);
  if (games) {
    const bar = el('div', 'wdl');
    for (const k of ['you', 'draw', 'ai']) { const i = el('i'); i.style.width = `${total[k] / games * 100}%`; bar.append(i); }
    box.append(bar);
    const table = el('table'), head = el('tr');
    ['Board · level', 'Won', 'Drawn', 'Lost'].forEach(h => head.append(el('th', null, h)));
    table.append(head);
    rows.sort().forEach(([id, r]) => {
      const [size, level] = id.split('|'), tr = el('tr');
      [`${size} × ${size} · ${LEVELS[level] || level}`, r.you, r.draw, r.ai].forEach(v => tr.append(el('td', null, v)));
      table.append(tr);
    });
    box.append(el('h3', null, 'By board and level'), table);
  } else {
    box.append(el('p', 'story', 'Finish a game against the AI to start your record.'));
  }
  const t = tally[cfg.mode];
  box.append(el('h3', null, 'This session'), el('p', 'story', cfg.mode === 'ai' ? `You ${t.you} · AI ${t.ai} · draws ${t.draw}` : `X ${t.X} · O ${t.O} · draws ${t.draw}`));
  const reset = el('button', 'danger', 'Reset saved stats');
  reset.type = 'button';
  reset.addEventListener('click', () => {
    if (!confirm('Delete your saved results and accuracy? This cannot be undone.')) return;
    Object.assign(stats, structuredClone(STATS0));
    saveStats();
    render();
  });
  box.append(reset);
}

function renderTabs() {
  for (const b of document.querySelectorAll('.tabs button')) {
    const on = b.dataset.tab === tab;
    b.setAttribute('aria-selected', String(on));
    b.tabIndex = on ? 0 : -1;
  }
  for (const name of ['think', 'tree', 'review', 'stats']) {
    const box = $('tab-' + name);
    box.hidden = name !== tab;
    if (name !== tab) continue;
    const scroll = box.parentElement.scrollTop;
    box.replaceChildren();
    ({ think: renderThink, tree: renderTree, review: renderReview, stats: renderStats })[name](box);
    box.parentElement.scrollTop = scroll;
  }
}

function render() {
  if (!game) return;
  renderSetup();
  renderBoard();
  renderPlayers();
  renderArena();
  renderTabs();
}

/* ---------- feedback: coach, sound, confetti ---------- */
let toastTimer;
function coach(ply, a) {
  const q = ply.quality, toast = $('toast');
  let msg = QUALITY[q][0] + (q === 'best' ? '!' : '.');
  if (q !== 'best' && q !== 'good') msg += ` ${sq(a.best)} was stronger (${a.scores[a.best].text}).`;
  toast.textContent = msg;
  toast.className = `show q-${q}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('show'), 2800);
}

let audio = null;
function tones(freqs, { type = 'sine', len = 0.14, gap = 0.09, vol = 0.05 } = {}) {
  if (!cfg.sound) return;
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    freqs.forEach((f, i) => {
      const t = audio.currentTime + i * gap, o = audio.createOscillator(), g = audio.createGain();
      o.type = type;
      o.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + len);
      o.connect(g).connect(audio.destination);
      o.start(t);
      o.stop(t + len + 0.03);
    });
  } catch { /* no audio available */ }
}
const sfx = mark => tones(mark === 'X' ? [740] : [494], { type: 'triangle', len: 0.11 });

function celebrate() {
  const human = cfg.mode === 'ai';
  if (!game.winner) { tones([440, 440], { gap: 0.16 }); return; }
  if (human && game.winner !== cfg.human) {
    tones([392, 311, 233], { type: 'sawtooth', vol: 0.03, gap: 0.14, len: 0.22 });
    if (!reduced.matches) { const b = $('board'); b.classList.remove('shake'); void b.offsetWidth; b.classList.add('shake'); }
    return;
  }
  tones([523, 659, 784, 1047], { type: 'triangle', gap: 0.08, len: 0.2 });
  confetti(human ? 160 : 70);
}

function confetti(amount) {
  if (reduced.matches) return;
  const canvas = $('fx'), ctx = canvas.getContext('2d'), dpr = window.devicePixelRatio || 1;
  canvas.width = innerWidth * dpr;
  canvas.height = innerHeight * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const css = getComputedStyle(document.documentElement);
  const colors = ['--x', '--o', '--accent', '--warn', '--good'].map(v => css.getPropertyValue(v).trim());
  const box = $('board').getBoundingClientRect(), cx = box.left + box.width / 2, cy = box.top + box.height / 2;
  const bits = Array.from({ length: amount }, () => {
    const angle = Math.random() * Math.PI * 2, speed = 4 + Math.random() * 9;
    return { x: cx, y: cy, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed - 5, r: Math.random() * 6, vr: Math.random() * 0.3 - 0.15,
      w: 5 + Math.random() * 6, h: 3 + Math.random() * 5, c: colors[Math.floor(Math.random() * colors.length)] };
  });
  const start = performance.now();
  (function frame(now) {
    const t = (now - start) / 1000;
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    if (t > 2.6) return;
    ctx.globalAlpha = Math.min(1, 2.6 - t);
    for (const p of bits) {
      p.vy += 0.32; p.vx *= 0.985; p.x += p.vx; p.y += p.vy; p.r += p.vr;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.r);
      ctx.fillStyle = p.c;
      ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      ctx.restore();
    }
    requestAnimationFrame(frame);
  })(start);
}

/* ---------- theme ---------- */
function applyTheme() {
  const dark = cfg.theme ? cfg.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
}

/* ---------- input ---------- */
function focusSquare(i) {
  const cells = $('board').children;
  focusCell = Math.max(0, Math.min(G.cells - 1, i));
  [...cells].forEach((c, k) => { c.tabIndex = k === focusCell ? 0 : -1; });
  cells[focusCell].focus();
}

function wire() {
  $('newBtn').addEventListener('click', newGame);
  $('undoBtn').addEventListener('click', undo);
  $('redoBtn').addEventListener('click', redo);
  $('hintBtn').addEventListener('click', hint);
  $('replayBtn').addEventListener('click', replay);
  $('pauseBtn').addEventListener('click', togglePause);
  $('retryBtn').addEventListener('click', () => { game.error = ''; paused = false; step(); });
  $('liveBtn').addEventListener('click', () => setView(game.plies.length));
  $('fromHere').addEventListener('click', playFromHere);
  $('scrub').addEventListener('input', e => setView(Number(e.target.value)));
  $('soundBtn').addEventListener('click', () => { cfg.sound = !cfg.sound; saveCfg(); render(); tones([660]); });
  $('themeBtn').addEventListener('click', () => {
    cfg.theme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    saveCfg();
    applyTheme();
    render();
  });
  $('keysBtn').addEventListener('click', () => $('keys').showModal());
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if (!cfg.theme) { applyTheme(); render(); } });
  const tabs = [...document.querySelectorAll('.tabs button')];
  tabs.forEach((b, i) => {
    b.addEventListener('click', () => { tab = b.dataset.tab; render(); });
    b.addEventListener('keydown', e => {
      const dir = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
      if (!dir) return;
      e.stopPropagation();
      const next = tabs[(i + dir + tabs.length) % tabs.length];
      tab = next.dataset.tab;
      render();
      next.focus();
    });
  });

  document.addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey || $('keys').open) return;
    if (e.target.closest('input, select, textarea, [role="radiogroup"]')) return;
    const onCell = e.target.classList && e.target.classList.contains('cell');
    const move = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -G.n, ArrowDown: G.n }[e.key];
    if (onCell && move !== undefined) {
      e.preventDefault();
      const col = focusCell % G.n;
      if ((move === -1 && col === 0) || (move === 1 && col === G.n - 1)) return;
      focusSquare(focusCell + move);
      return;
    }
    const k = e.key.toLowerCase();
    if (G.n === 3 && /^[1-9]$/.test(k)) { humanClick(Number(k) - 1); return; }
    const actions = {
      n: newGame, u: undo, y: redo, h: hint, p: togglePause,
      v: () => { cfg.vision = !cfg.vision; saveCfg(); render(); },
      s: () => $('soundBtn').click(),
      '[': () => setView((game.view ?? game.plies.length) - 1),
      ']': () => setView((game.view ?? game.plies.length) + 1),
      '?': () => $('keys').showModal(),
    };
    if (actions[k]) { e.preventDefault(); actions[k](); }
  });
}

/* ---------- start ---------- */
applyTheme();
buildSetup();
wire();
newGame();
