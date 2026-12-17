(function (global) {
    'use strict';

    // =========================================================
    // Chess engine: rules, status, and bot
    // =========================================================
    const KNIGHT_DELTAS = [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]];
    const KING_DELTAS = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];
    const ROOK_DIRS = [[-1, 0], [1, 0], [0, -1], [0, 1]];
    const BISHOP_DIRS = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
    const QUEEN_DIRS = ROOK_DIRS.concat(BISHOP_DIRS);

    const MATE = 100000;

    const inside = (r, c) => r >= 0 && r < 8 && c >= 0 && c < 8;

    function startState() {
        const back = ['R', 'N', 'B', 'Q', 'K', 'B', 'N', 'R'];
        const board = Array.from({ length: 8 }, () => Array(8).fill(null));
        for (let c = 0; c < 8; c++) {
            board[0][c] = 'b' + back[c];
            board[1][c] = 'bP';
            board[6][c] = 'wP';
            board[7][c] = 'w' + back[c];
        }
        return {
            board,
            turn: 'w',
            castling: { wK: true, wQ: true, bK: true, bQ: true },
            ep: null,
            halfmove: 0,
            fullmove: 1
        };
    }

    function cloneState(s) {
        return {
            board: s.board.map((row) => row.slice()),
            turn: s.turn,
            castling: { wK: s.castling.wK, wQ: s.castling.wQ, bK: s.castling.bK, bQ: s.castling.bQ },
            ep: s.ep ? [s.ep[0], s.ep[1]] : null,
            halfmove: s.halfmove,
            fullmove: s.fullmove
        };
    }

    function findKing(board, color) {
        const king = color + 'K';
        for (let r = 0; r < 8; r++) {
            for (let c = 0; c < 8; c++) {
                if (board[r][c] === king) return [r, c];
            }
        }
        return null;
    }

    function isSquareAttacked(board, r, c, by) {
        // Pawns
        const pr = by === 'w' ? r + 1 : r - 1;
        for (const dc of [-1, 1]) {
            if (inside(pr, c + dc) && board[pr][c + dc] === by + 'P') return true;
        }
        // Knights
        for (const d of KNIGHT_DELTAS) {
            const nr = r + d[0], nc = c + d[1];
            if (inside(nr, nc) && board[nr][nc] === by + 'N') return true;
        }
        // King
        for (const d of KING_DELTAS) {
            const nr = r + d[0], nc = c + d[1];
            if (inside(nr, nc) && board[nr][nc] === by + 'K') return true;
        }
        // Rooks and queens
        for (const d of ROOK_DIRS) {
            let nr = r + d[0], nc = c + d[1];
            while (inside(nr, nc)) {
                const p = board[nr][nc];
                if (p) {
                    if (p[0] === by && (p[1] === 'R' || p[1] === 'Q')) return true;
                    break;
                }
                nr += d[0];
                nc += d[1];
            }
        }
        // Bishops and queens
        for (const d of BISHOP_DIRS) {
            let nr = r + d[0], nc = c + d[1];
            while (inside(nr, nc)) {
                const p = board[nr][nc];
                if (p) {
                    if (p[0] === by && (p[1] === 'B' || p[1] === 'Q')) return true;
                    break;
                }
                nr += d[0];
                nc += d[1];
            }
        }
        return false;
    }

    function inCheck(s, color) {
        const king = findKing(s.board, color);
        if (!king) return false;
        return isSquareAttacked(s.board, king[0], king[1], color === 'w' ? 'b' : 'w');
    }

    function pseudoMoves(s, color) {
        const b = s.board;
        const enemy = color === 'w' ? 'b' : 'w';
        const moves = [];

        const push = (from, to, piece, captured, extra) => {
            const m = { from, to, piece, captured: captured || null, promo: null, ep: false, castle: null };
            if (extra) {
                if (extra.ep) m.ep = true;
                if (extra.castle) m.castle = extra.castle;
            }
            moves.push(m);
        };
        const pushPromos = (from, to, piece, captured) => {
            for (const promo of ['Q', 'R', 'B', 'N']) {
                moves.push({ from, to, piece, captured: captured || null, promo, ep: false, castle: null });
            }
        };

        for (let r = 0; r < 8; r++) {
            for (let c = 0; c < 8; c++) {
                const piece = b[r][c];
                if (!piece || piece[0] !== color) continue;
                const type = piece[1];
                const from = [r, c];

                if (type === 'P') {
                    const dir = color === 'w' ? -1 : 1;
                    const startRow = color === 'w' ? 6 : 1;
                    const promoRow = color === 'w' ? 0 : 7;
                    const nr = r + dir;
                    if (inside(nr, c) && !b[nr][c]) {
                        if (nr === promoRow) pushPromos(from, [nr, c], piece, null);
                        else push(from, [nr, c], piece, null);
                        if (r === startRow && !b[r + 2 * dir][c]) {
                            push(from, [r + 2 * dir, c], piece, null);
                        }
                    }
                    for (const dc of [-1, 1]) {
                        const nc = c + dc;
                        if (!inside(nr, nc)) continue;
                        const target = b[nr][nc];
                        if (target && target[0] === enemy) {
                            if (nr === promoRow) pushPromos(from, [nr, nc], piece, target);
                            else push(from, [nr, nc], piece, target);
                        } else if (!target && s.ep && s.ep[0] === nr && s.ep[1] === nc) {
                            const epCaptured = b[r][nc];
                            if (epCaptured && epCaptured[0] === enemy && epCaptured[1] === 'P') {
                                push(from, [nr, nc], piece, epCaptured, { ep: true });
                            }
                        }
                    }
                } else if (type === 'N' || type === 'K') {
                    const deltas = type === 'N' ? KNIGHT_DELTAS : KING_DELTAS;
                    for (const d of deltas) {
                        const nr = r + d[0], nc = c + d[1];
                        if (!inside(nr, nc)) continue;
                        const target = b[nr][nc];
                        if (!target || target[0] === enemy) push(from, [nr, nc], piece, target);
                    }
                    if (type === 'K') {
                        if (color === 'w' && r === 7 && c === 4) {
                            if (s.castling.wK && b[7][7] === 'wR' && !b[7][5] && !b[7][6] &&
                                !isSquareAttacked(b, 7, 4, 'b') && !isSquareAttacked(b, 7, 5, 'b') && !isSquareAttacked(b, 7, 6, 'b')) {
                                push(from, [7, 6], piece, null, { castle: 'K' });
                            }
                            if (s.castling.wQ && b[7][0] === 'wR' && !b[7][1] && !b[7][2] && !b[7][3] &&
                                !isSquareAttacked(b, 7, 4, 'b') && !isSquareAttacked(b, 7, 3, 'b') && !isSquareAttacked(b, 7, 2, 'b')) {
                                push(from, [7, 2], piece, null, { castle: 'Q' });
                            }
                        } else if (color === 'b' && r === 0 && c === 4) {
                            if (s.castling.bK && b[0][7] === 'bR' && !b[0][5] && !b[0][6] &&
                                !isSquareAttacked(b, 0, 4, 'w') && !isSquareAttacked(b, 0, 5, 'w') && !isSquareAttacked(b, 0, 6, 'w')) {
                                push(from, [0, 6], piece, null, { castle: 'K' });
                            }
                            if (s.castling.bQ && b[0][0] === 'bR' && !b[0][1] && !b[0][2] && !b[0][3] &&
                                !isSquareAttacked(b, 0, 4, 'w') && !isSquareAttacked(b, 0, 3, 'w') && !isSquareAttacked(b, 0, 2, 'w')) {
                                push(from, [0, 2], piece, null, { castle: 'Q' });
                            }
                        }
                    }
                } else {
                    const dirs = type === 'B' ? BISHOP_DIRS : type === 'R' ? ROOK_DIRS : QUEEN_DIRS;
                    for (const d of dirs) {
                        let nr = r + d[0], nc = c + d[1];
                        while (inside(nr, nc)) {
                            const target = b[nr][nc];
                            if (!target) {
                                push(from, [nr, nc], piece, null);
                            } else {
                                if (target[0] === enemy) push(from, [nr, nc], piece, target);
                                break;
                            }
                            nr += d[0];
                            nc += d[1];
                        }
                    }
                }
            }
        }
        return moves;
    }

    function applyMove(s, m) {
        const ns = cloneState(s);
        const b = ns.board;
        const fr = m.from[0], fc = m.from[1];
        const tr = m.to[0], tc = m.to[1];
        const piece = b[fr][fc];
        const color = piece[0];
        const type = piece[1];
        b[fr][fc] = null;

        if (m.ep) {
            b[fr][tc] = null;
        }
        if (type === 'K' && Math.abs(tc - fc) === 2) {
            if (tc > fc) {
                b[fr][5] = b[fr][7];
                b[fr][7] = null;
            } else {
                b[fr][3] = b[fr][0];
                b[fr][0] = null;
            }
        }
        b[tr][tc] = m.promo ? color + m.promo : piece;

        if (type === 'K') {
            if (color === 'w') {
                ns.castling.wK = false;
                ns.castling.wQ = false;
            } else {
                ns.castling.bK = false;
                ns.castling.bQ = false;
            }
        }
        if (type === 'R') {
            if (color === 'w' && fr === 7 && fc === 0) ns.castling.wQ = false;
            if (color === 'w' && fr === 7 && fc === 7) ns.castling.wK = false;
            if (color === 'b' && fr === 0 && fc === 0) ns.castling.bQ = false;
            if (color === 'b' && fr === 0 && fc === 7) ns.castling.bK = false;
        }
        if (tr === 7 && tc === 0) ns.castling.wQ = false;
        if (tr === 7 && tc === 7) ns.castling.wK = false;
        if (tr === 0 && tc === 0) ns.castling.bQ = false;
        if (tr === 0 && tc === 7) ns.castling.bK = false;

        ns.ep = null;
        if (type === 'P' && Math.abs(tr - fr) === 2) {
            ns.ep = [(fr + tr) / 2, fc];
        }

        if (type === 'P' || m.captured) ns.halfmove = 0;
        else ns.halfmove += 1;

        if (color === 'b') ns.fullmove += 1;
        ns.turn = color === 'w' ? 'b' : 'w';
        return ns;
    }

    function legalMoves(s, color) {
        const pseudo = pseudoMoves(s, color);
        const legal = [];
        for (const m of pseudo) {
            const ns = applyMove(s, m);
            if (!inCheck(ns, color)) legal.push(m);
        }
        return legal;
    }

    function insufficientMaterial(board) {
        let minors = 0;
        for (let r = 0; r < 8; r++) {
            for (let c = 0; c < 8; c++) {
                const p = board[r][c];
                if (!p) continue;
                const t = p[1];
                if (t === 'P' || t === 'R' || t === 'Q') return false;
                if (t === 'N' || t === 'B') minors++;
            }
        }
        return minors <= 1;
    }

    function getStatus(s) {
        const moves = legalMoves(s, s.turn);
        const check = inCheck(s, s.turn);
        if (moves.length === 0) {
            if (check) {
                return { over: true, check: true, moves, reason: 'checkmate', winner: s.turn === 'w' ? 'b' : 'w' };
            }
            return { over: true, check: false, moves, reason: 'stalemate', winner: null };
        }
        if (s.halfmove >= 100) return { over: true, check, moves, reason: 'fifty', winner: null };
        if (insufficientMaterial(s.board)) return { over: true, check, moves, reason: 'material', winner: null };
        return { over: false, check, moves, reason: null, winner: null };
    }

    // =========================================================
    // Bot: evaluation + negamax with alpha-beta pruning
    // =========================================================
    const PIECE_VALUE = { P: 100, N: 320, B: 330, R: 500, Q: 900, K: 0 };

    const PST = {
        P: [
            [0, 0, 0, 0, 0, 0, 0, 0],
            [50, 50, 50, 50, 50, 50, 50, 50],
            [10, 10, 20, 30, 30, 20, 10, 10],
            [5, 5, 10, 25, 25, 10, 5, 5],
            [0, 0, 0, 20, 20, 0, 0, 0],
            [5, -5, -10, 0, 0, -10, -5, 5],
            [5, 10, 10, -20, -20, 10, 10, 5],
            [0, 0, 0, 0, 0, 0, 0, 0]
        ],
        N: [
            [-50, -40, -30, -30, -30, -30, -40, -50],
            [-40, -20, 0, 0, 0, 0, -20, -40],
            [-30, 0, 10, 15, 15, 10, 0, -30],
            [-30, 5, 15, 20, 20, 15, 5, -30],
            [-30, 0, 15, 20, 20, 15, 0, -30],
            [-30, 5, 10, 15, 15, 10, 5, -30],
            [-40, -20, 0, 5, 5, 0, -20, -40],
            [-50, -40, -30, -30, -30, -30, -40, -50]
        ],
        B: [
            [-20, -10, -10, -10, -10, -10, -10, -20],
            [-10, 0, 0, 0, 0, 0, 0, -10],
            [-10, 0, 5, 10, 10, 5, 0, -10],
            [-10, 5, 5, 10, 10, 5, 5, -10],
            [-10, 0, 10, 10, 10, 10, 0, -10],
            [-10, 10, 10, 10, 10, 10, 10, -10],
            [-10, 5, 0, 0, 0, 0, 5, -10],
            [-20, -10, -10, -10, -10, -10, -10, -20]
        ],
        R: [
            [0, 0, 0, 0, 0, 0, 0, 0],
            [5, 10, 10, 10, 10, 10, 10, 5],
            [-5, 0, 0, 0, 0, 0, 0, -5],
            [-5, 0, 0, 0, 0, 0, 0, -5],
            [-5, 0, 0, 0, 0, 0, 0, -5],
            [-5, 0, 0, 0, 0, 0, 0, -5],
            [-5, 0, 0, 0, 0, 0, 0, -5],
            [0, 0, 0, 5, 5, 0, 0, 0]
        ],
        Q: [
            [-20, -10, -10, -5, -5, -10, -10, -20],
            [-10, 0, 0, 0, 0, 0, 0, -10],
            [-10, 0, 5, 5, 5, 5, 0, -10],
            [-5, 0, 5, 5, 5, 5, 0, -5],
            [0, 0, 5, 5, 5, 5, 0, -5],
            [-10, 5, 5, 5, 5, 5, 0, -10],
            [-10, 0, 5, 0, 0, 0, 0, -10],
            [-20, -10, -10, -5, -5, -10, -10, -20]
        ],
        K: [
            [-30, -40, -40, -50, -50, -40, -40, -30],
            [-30, -40, -40, -50, -50, -40, -40, -30],
            [-30, -40, -40, -50, -50, -40, -40, -30],
            [-30, -40, -40, -50, -50, -40, -40, -30],
            [-20, -30, -30, -40, -40, -30, -30, -20],
            [-10, -20, -20, -20, -20, -20, -20, -10],
            [20, 20, 0, 0, 0, 0, 20, 20],
            [20, 30, 10, 0, 0, 10, 30, 20]
        ]
    };

    function evaluate(s, forColor) {
        let score = 0;
        for (let r = 0; r < 8; r++) {
            for (let c = 0; c < 8; c++) {
                const p = s.board[r][c];
                if (!p) continue;
                const color = p[0];
                const type = p[1];
                const idx = color === 'w' ? r : 7 - r;
                const val = PIECE_VALUE[type] + PST[type][idx][c];
                score += color === 'w' ? val : -val;
            }
        }
        return forColor === 'w' ? score : -score;
    }

    function orderMoves(moves) {
        for (const m of moves) {
            let score = 0;
            if (m.captured) score += PIECE_VALUE[m.captured[1]] * 10 - PIECE_VALUE[m.piece[1]];
            if (m.promo) score += PIECE_VALUE[m.promo] + 700;
            if (m.castle) score += 40;
            m._order = score;
        }
        moves.sort((a, b) => b._order - a._order);
    }

    function negamax(s, depth, alpha, beta) {
        if (depth <= 0) return evaluate(s, s.turn);
        const moves = legalMoves(s, s.turn);
        if (moves.length === 0) {
            return inCheck(s, s.turn) ? -MATE - depth : 0;
        }
        if (s.halfmove >= 100) return 0;
        orderMoves(moves);
        let best = -Infinity;
        for (const m of moves) {
            const score = -negamax(applyMove(s, m), depth - 1, -beta, -alpha);
            if (score > best) best = score;
            if (best > alpha) alpha = best;
            if (alpha >= beta) break;
        }
        return best;
    }

    function pickBotMove(s, depth) {
        const searchDepth = depth || 3;
        const moves = legalMoves(s, s.turn);
        if (!moves.length) return null;
        orderMoves(moves);
        // Small shuffle inside equal-order groups for variety
        for (let i = moves.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            if (moves[i]._order === moves[j]._order) {
                const tmp = moves[i];
                moves[i] = moves[j];
                moves[j] = tmp;
            }
        }
        let alpha = -Infinity;
        let bestScore = -Infinity;
        let bestMoves = [];
        for (const m of moves) {
            const score = -negamax(applyMove(s, m), searchDepth - 1, -Infinity, -alpha);
            if (score > bestScore) {
                bestScore = score;
                bestMoves = [m];
                if (score > alpha) alpha = score;
            } else if (score === bestScore) {
                bestMoves.push(m);
            }
        }
        return bestMoves[Math.floor(Math.random() * bestMoves.length)];
    }

    function perft(s, depth) {
        if (depth === 0) return 1;
        const moves = legalMoves(s, s.turn);
        let nodes = 0;
        for (const m of moves) nodes += perft(applyMove(s, m), depth - 1);
        return nodes;
    }

    const Engine = {
        startState,
        applyMove,
        legalMoves,
        inCheck,
        findKing,
        getStatus,
        evaluate,
        pickBotMove,
        perft
    };

    if (typeof module !== 'undefined' && module.exports) {
        module.exports = Engine;
    }
    if (typeof document === 'undefined') return;

    // =========================================================
    // UI
    // =========================================================
    const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
    const GLYPHS = { K: '♚', Q: '♛', R: '♜', B: '♝', N: '♞', P: '♟' };
    const PIECE_NAMES = { K: 'king', Q: 'queen', R: 'rook', B: 'bishop', N: 'knight', P: 'pawn' };

    const boardEl = document.getElementById('board');
    const statusCard = document.getElementById('status-card');
    const statusText = document.getElementById('status-text');
    const turnDot = document.getElementById('turn-dot');
    const modeBadge = document.getElementById('mode-badge');
    const playerTop = document.getElementById('player-top');
    const playerBottom = document.getElementById('player-bottom');
    const playerTopName = document.getElementById('player-top-name');
    const playerBottomName = document.getElementById('player-bottom-name');
    const newGameBtn = document.getElementById('new-game-btn');
    const changeModeBtn = document.getElementById('change-mode-btn');
    const modeOverlay = document.getElementById('mode-overlay');
    const promoOverlay = document.getElementById('promo-overlay');
    const promoOptions = document.getElementById('promo-options');

    const game = { active: false, mode: null };
    let gameToken = 0;
    let state = startState();
    let status = getStatus(state);
    let selected = null;
    let selectedMoves = [];
    let lastMove = null;
    let botThinking = false;
    let promoMoves = null;

    function resultText() {
        if (status.reason === 'checkmate') {
            if (game.mode === 'bot') {
                return status.winner === 'w' ? 'Checkmate — you win!' : 'Checkmate — the bot wins.';
            }
            return status.winner === 'w' ? 'Checkmate — White wins!' : 'Checkmate — Black wins!';
        }
        if (status.reason === 'stalemate') return 'Draw by stalemate.';
        if (status.reason === 'fifty') return 'Draw by the 50-move rule.';
        if (status.reason === 'material') return 'Draw by insufficient material.';
        return 'Game over.';
    }

    function updateHud() {
        const inBot = game.mode === 'bot';
        modeBadge.textContent = !game.active ? 'Choose a mode' : inBot ? 'vs Bot' : 'vs Friend';
        playerTopName.textContent = inBot ? 'Black · Bot' : 'Black';
        playerBottomName.textContent = inBot ? 'White · You' : 'White';

        playerTop.classList.toggle('active', game.active && !status.over && state.turn === 'b' && !botThinking);
        playerBottom.classList.toggle('active', game.active && !status.over && state.turn === 'w');
        turnDot.className = 'turn-dot ' + (state.turn === 'w' ? 'white' : 'black') + (!game.active || status.over ? ' is-hidden' : '');
        statusCard.classList.toggle('is-over', game.active && status.over);
        statusCard.classList.toggle('is-check', game.active && status.check && !status.over);

        let text;
        if (!game.active) {
            text = 'Choose a mode to start.';
        } else if (status.over) {
            text = resultText();
        } else if (botThinking) {
            text = 'Bot is thinking…';
        } else if (inBot) {
            text = 'Your turn — White' + (status.check ? ' · Check!' : '');
        } else {
            text = (state.turn === 'w' ? 'White to move' : 'Black to move') + (status.check ? ' · Check!' : '');
        }
        statusText.textContent = text;
        newGameBtn.disabled = !game.active;
        changeModeBtn.disabled = !game.active;
    }

    function render() {
        const checkKing = status.check && !status.over ? findKing(state.board, state.turn) : null;
        const targets = new Map();
        if (selected) {
            for (const m of selectedMoves) targets.set(m.to[0] * 8 + m.to[1], m);
        }
        const frag = document.createDocumentFragment();
        for (let r = 0; r < 8; r++) {
            for (let c = 0; c < 8; c++) {
                const piece = state.board[r][c];
                const btn = document.createElement('button');
                btn.type = 'button';
                let cls = 'square ' + ((r + c) % 2 === 0 ? 'light' : 'dark');
                if (selected && selected[0] === r && selected[1] === c) cls += ' selected';
                if (lastMove && ((lastMove.from[0] === r && lastMove.from[1] === c) || (lastMove.to[0] === r && lastMove.to[1] === c))) cls += ' last-move';
                if (checkKing && checkKing[0] === r && checkKing[1] === c) cls += ' check';
                const target = targets.get(r * 8 + c);
                if (target) cls += target.captured ? ' move-target capture-target' : ' move-target';
                btn.className = cls;
                btn.dataset.r = String(r);
                btn.dataset.c = String(c);
                btn.setAttribute(
                    'aria-label',
                    FILES[c] + (8 - r) + (piece ? ' ' + PIECE_NAMES[piece[1]] + (piece[0] === 'w' ? ', white' : ', black') : ', empty')
                );
                if (c === 0) {
                    const span = document.createElement('span');
                    span.className = 'coord coord-rank';
                    span.textContent = String(8 - r);
                    span.setAttribute('aria-hidden', 'true');
                    btn.appendChild(span);
                }
                if (r === 7) {
                    const span = document.createElement('span');
                    span.className = 'coord coord-file';
                    span.textContent = FILES[c];
                    span.setAttribute('aria-hidden', 'true');
                    btn.appendChild(span);
                }
                if (piece) {
                    const el = document.createElement('span');
                    el.className = 'piece ' + (piece[0] === 'w' ? 'white' : 'black');
                    el.textContent = GLYPHS[piece[1]];
                    el.setAttribute('aria-hidden', 'true');
                    btn.appendChild(el);
                }
                if (target) {
                    const dot = document.createElement('span');
                    dot.className = 'move-dot';
                    dot.setAttribute('aria-hidden', 'true');
                    btn.appendChild(dot);
                }
                frag.appendChild(btn);
            }
        }
        boardEl.replaceChildren(frag);
        updateHud();
    }

    function scheduleBot() {
        botThinking = true;
        updateHud();
        const token = gameToken;
        setTimeout(() => {
            if (token !== gameToken || !game.active) return;
            const move = pickBotMove(state, 3);
            if (token !== gameToken || !game.active) return;
            botThinking = false;
            if (move) applyAndFinish(move);
        }, 300);
    }

    function applyAndFinish(move) {
        state = applyMove(state, move);
        lastMove = move;
        selected = null;
        selectedMoves = [];
        status = getStatus(state);
        render();
        if (game.mode === 'bot' && !status.over && state.turn === 'b' && !botThinking) {
            scheduleBot();
        }
    }

    function openPromotion(candidates) {
        promoMoves = candidates;
        const color = state.turn;
        promoOptions.querySelectorAll('.promo-btn').forEach((btn) => {
            btn.className = 'promo-btn ' + (color === 'w' ? 'white' : 'black');
            btn.textContent = GLYPHS[btn.dataset.promo];
        });
        promoOverlay.classList.remove('hidden');
    }

    function closePromotion() {
        promoMoves = null;
        promoOverlay.classList.add('hidden');
    }

    function handleSquareClick(r, c) {
        if (!game.active || status.over || botThinking || promoMoves) return;
        if (game.mode === 'bot' && state.turn !== 'w') return;
        const piece = state.board[r][c];
        if (selected) {
            const matching = selectedMoves.filter((m) => m.to[0] === r && m.to[1] === c);
            if (matching.length > 0) {
                if (matching[0].promo) openPromotion(matching);
                else applyAndFinish(matching[0]);
                return;
            }
        }
        if (piece && piece[0] === state.turn) {
            if (selected && selected[0] === r && selected[1] === c) {
                selected = null;
                selectedMoves = [];
            } else {
                selected = [r, c];
                selectedMoves = status.moves.filter((m) => m.from[0] === r && m.from[1] === c);
            }
            render();
        } else if (selected) {
            selected = null;
            selectedMoves = [];
            render();
        }
    }

    function startGame(mode) {
        gameToken += 1;
        game.mode = mode;
        game.active = true;
        botThinking = false;
        state = startState();
        status = getStatus(state);
        selected = null;
        selectedMoves = [];
        lastMove = null;
        promoMoves = null;
        modeOverlay.classList.add('hidden');
        promoOverlay.classList.add('hidden');
        render();
    }

    function openModeChooser() {
        gameToken += 1;
        botThinking = false;
        game.active = false;
        state = startState();
        status = getStatus(state);
        selected = null;
        selectedMoves = [];
        lastMove = null;
        closePromotion();
        modeOverlay.classList.remove('hidden');
        render();
    }

    boardEl.addEventListener('click', (event) => {
        const btn = event.target.closest('.square');
        if (!btn) return;
        handleSquareClick(Number(btn.dataset.r), Number(btn.dataset.c));
    });

    modeOverlay.querySelectorAll('.mode-option').forEach((btn) => {
        btn.addEventListener('click', () => startGame(btn.dataset.mode));
    });

    promoOptions.querySelectorAll('.promo-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
            if (!promoMoves) return;
            const move = promoMoves.find((m) => m.promo === btn.dataset.promo);
            closePromotion();
            if (move) applyAndFinish(move);
        });
    });

    promoOverlay.addEventListener('click', (event) => {
        if (event.target === promoOverlay) {
            closePromotion();
            selected = null;
            selectedMoves = [];
            render();
        }
    });

    document.addEventListener('keydown', (event) => {
        if (event.key === 'Escape' && promoMoves) {
            closePromotion();
            selected = null;
            selectedMoves = [];
            render();
        }
    });

    newGameBtn.addEventListener('click', () => {
        if (game.mode && game.active) startGame(game.mode);
    });

    changeModeBtn.addEventListener('click', () => {
        if (game.active) openModeChooser();
    });

    render();
})(typeof window !== 'undefined' ? window : globalThis);
