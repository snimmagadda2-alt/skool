(function (global) {
    'use strict';

    // =========================================================
    // Chess engine: rules, status, evaluation, bots
    // =========================================================
    const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
    const KNIGHT_DELTAS = [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]];
    const KING_DELTAS = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];
    const ROOK_DIRS = [[-1, 0], [1, 0], [0, -1], [0, 1]];
    const BISHOP_DIRS = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
    const QUEEN_DIRS = ROOK_DIRS.concat(BISHOP_DIRS);

    const MATE = 100000;

    const inside = (r, c) => r >= 0 && r < 8 && c >= 0 && c < 8;
    const squareName = (r, c) => FILES[c] + (8 - r);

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

    function toFen(s) {
        let placement = '';
        for (let r = 0; r < 8; r++) {
            let empty = 0;
            for (let c = 0; c < 8; c++) {
                const p = s.board[r][c];
                if (!p) {
                    empty++;
                    continue;
                }
                if (empty) {
                    placement += empty;
                    empty = 0;
                }
                placement += p[0] === 'w' ? p[1] : p[1].toLowerCase();
            }
            if (empty) placement += empty;
            if (r < 7) placement += '/';
        }
        let castling = '';
        if (s.castling.wK) castling += 'K';
        if (s.castling.wQ) castling += 'Q';
        if (s.castling.bK) castling += 'k';
        if (s.castling.bQ) castling += 'q';
        if (!castling) castling = '-';
        const ep = s.ep ? squareName(s.ep[0], s.ep[1]) : '-';
        return placement + ' ' + s.turn + ' ' + castling + ' ' + ep + ' ' + s.halfmove + ' ' + s.fullmove;
    }

    function moveToSan(s, m) {
        let san;
        if (m.castle) {
            san = m.castle === 'K' ? 'O-O' : 'O-O-O';
        } else {
            const type = m.piece[1];
            const dest = squareName(m.to[0], m.to[1]);
            if (type === 'P') {
                san = m.captured ? FILES[m.from[1]] + 'x' + dest : dest;
                if (m.promo) san += '=' + m.promo;
            } else {
                const others = legalMoves(s, s.turn).filter((o) =>
                    o.piece === m.piece &&
                    !(o.from[0] === m.from[0] && o.from[1] === m.from[1]) &&
                    o.to[0] === m.to[0] && o.to[1] === m.to[1]
                );
                let dis = '';
                if (others.length) {
                    const sameFile = others.some((o) => o.from[1] === m.from[1]);
                    const sameRank = others.some((o) => o.from[0] === m.from[0]);
                    if (!sameFile) dis = FILES[m.from[1]];
                    else if (!sameRank) dis = String(8 - m.from[0]);
                    else dis = FILES[m.from[1]] + (8 - m.from[0]);
                }
                san = type + dis + (m.captured ? 'x' : '') + dest;
            }
        }
        const ns = applyMove(s, m);
        const st = getStatus(ns);
        if (st.over && st.check) san += '#';
        else if (st.check) san += '+';
        return san;
    }

    // =========================================================
    // Evaluation + search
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
        ],
        KE: [
            [-50, -40, -30, -20, -20, -30, -40, -50],
            [-30, -20, -10, 0, 0, -10, -20, -30],
            [-30, -10, 20, 30, 30, 20, -10, -30],
            [-30, -10, 30, 40, 40, 30, -10, -30],
            [-30, -10, 30, 40, 40, 30, -10, -30],
            [-30, -10, 20, 30, 30, 20, -10, -30],
            [-30, -30, 0, 0, 0, 0, -30, -30],
            [-50, -30, -30, -30, -30, -30, -30, -50]
        ]
    };

    function evaluate(s, forColor) {
        let score = 0;
        let material = 0;
        for (let r = 0; r < 8; r++) {
            for (let c = 0; c < 8; c++) {
                const p = s.board[r][c];
                if (!p) continue;
                const color = p[0];
                const type = p[1];
                const idx = color === 'w' ? r : 7 - r;
                const val = PIECE_VALUE[type] + PST[type][idx][c];
                if (type !== 'K' && type !== 'P') material += PIECE_VALUE[type];
                score += color === 'w' ? val : -val;
            }
        }
        // Use the endgame king table when few pieces remain.
        if (material <= 1300) {
            for (const color of ['w', 'b']) {
                const k = findKing(s.board, color);
                if (!k) continue;
                const idx = color === 'w' ? k[0] : 7 - k[0];
                const val = PST.KE[idx][k[1]] - PST.K[idx][k[1]];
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

    // Classic "perfect" bot: always picks the best search result.
    function pickBotMove(s, depth) {
        const searchDepth = depth || 3;
        const moves = legalMoves(s, s.turn);
        if (!moves.length) return null;
        orderMoves(moves);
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

    // Human-like bot: searches all moves, then chooses with human-style
    // preferences: variety in the opening, small inaccuracies, rare blunders,
    // and a natural thinking time. It never misses a forced mate.
    function pickHumanMove(s, opts) {
        const options = opts || {};
        const moves = legalMoves(s, s.turn);
        if (!moves.length) return null;
        orderMoves(moves);

        const depth = options.depth || 3;
        const scored = [];
        for (const m of moves) {
            const score = -negamax(applyMove(s, m), depth - 1, -Infinity, Infinity);
            scored.push({ move: m, score });
        }
        scored.sort((a, b) => b.score - a.score);

        const best = scored[0].score;
        const ply = (s.fullmove - 1) * 2 + (s.turn === 'b' ? 1 : 0);

        // Base "human temperature": higher = more willing to try non-best moves.
        let temp = 42;
        if (ply < 8) temp = 105;
        else if (ply < 24) temp = 52;
        else if (ply < 44) temp = 38;

        let falseStep = Math.random();
        const forcedMate = best >= MATE - 1000;
        const inTrouble = best <= -250;
        if (forcedMate) {
            temp = 1;
        } else if (inTrouble) {
            // A player who is losing searches for tricks, but also takes more risks.
            temp *= 1.15;
            if (falseStep < 0.08) temp *= 2.4;
        } else if (falseStep < 0.06) {
            temp *= 2.7;
        } else if (falseStep < 0.2) {
            temp *= 1.55;
        }

        const maxLoss = forcedMate ? 0 : 420;
        const choices = [];
        let total = 0;
        for (const item of scored) {
            const loss = best - item.score;
            if (loss > maxLoss) continue;
            const noise = (Math.random() * 14) - 7;
            const weight = Math.exp((-loss + noise) / temp);
            if (!(weight > 0) || !Number.isFinite(weight)) continue;
            choices.push({ move: item.move, weight });
            total += weight;
        }
        if (!choices.length) {
            return { move: scored[0].move, delay: 650 + Math.round(Math.random() * 350) };
        }

        let ticket = Math.random() * total;
        let chosen = choices[choices.length - 1].move;
        for (const choice of choices) {
            ticket -= choice.weight;
            if (ticket <= 0) {
                chosen = choice.move;
                break;
            }
        }

        // Thinking time: a little longer when there are many choices or the
        // position is sharp, with natural variation between moves.
        const complexity = Math.min(moves.length, 36);
        let delay = 420 + Math.random() * 480 + complexity * 13;
        if (inTrouble) delay += 320;
        if (forcedMate) delay = 550 + Math.random() * 400;
        if (ply < 4) delay -= 120;
        delay = Math.max(280, Math.round(Math.min(delay, 1650)));

        return { move: chosen, delay };
    }

    function perft(s, depth) {
        if (depth === 0) return 1;
        const moves = legalMoves(s, s.turn);
        let nodes = 0;
        for (const m of moves) nodes += perft(applyMove(s, m), depth - 1);
        return nodes;
    }

    const Engine = {
        FILES,
        startState,
        applyMove,
        legalMoves,
        inCheck,
        findKing,
        getStatus,
        evaluate,
        pickBotMove,
        pickHumanMove,
        moveToSan,
        toFen,
        squareName,
        perft
    };

    if (typeof module !== 'undefined' && module.exports) {
        module.exports = Engine;
    }
    if (typeof document === 'undefined') return;

    // =========================================================
    // UI
    // =========================================================
    const PIECE_NAMES = { K: 'king', Q: 'queen', R: 'rook', B: 'bishop', N: 'knight', P: 'pawn' };
    const CAPTURE_VALUE = { P: 1, N: 3, B: 3, R: 5, Q: 9 };
    const SOUND_KEY = 'chess-sound-on';

    const boardEl = document.getElementById('board');
    const squaresEl = document.getElementById('squares');
    const piecesLayer = document.getElementById('pieces-layer');
    const statusCard = document.getElementById('status-card');
    const statusText = document.getElementById('status-text');
    const turnDot = document.getElementById('turn-dot');
    const modeBadge = document.getElementById('mode-badge');
    const playerTop = document.getElementById('player-top');
    const playerBottom = document.getElementById('player-bottom');
    const playerTopName = document.getElementById('player-top-name');
    const playerTopSub = document.getElementById('player-top-sub');
    const playerBottomName = document.getElementById('player-bottom-name');
    const playerBottomSub = document.getElementById('player-bottom-sub');
    const capturedTop = document.getElementById('captured-top');
    const capturedBottom = document.getElementById('captured-bottom');
    const materialTop = document.getElementById('material-top');
    const materialBottom = document.getElementById('material-bottom');
    const moveList = document.getElementById('move-list');
    const moveCount = document.getElementById('move-count');
    const undoBtn = document.getElementById('undo-btn');
    const flipBtn = document.getElementById('flip-btn');
    const newGameBtn = document.getElementById('new-game-btn');
    const changeModeBtn = document.getElementById('change-mode-btn');
    const soundBtn = document.getElementById('sound-btn');
    const resignBtn = document.getElementById('resign-btn');
    const drawBtn = document.getElementById('draw-btn');
    const sideBtn = document.getElementById('side-btn');
    const playerTopAvatar = document.getElementById('player-top-avatar');
    const playerBottomAvatar = document.getElementById('player-bottom-avatar');
    const playerTopAvatarImg = document.getElementById('player-top-avatar-img');
    const playerBottomAvatarImg = document.getElementById('player-bottom-avatar-img');
    const modeOverlay = document.getElementById('mode-overlay');
    const overOverlay = document.getElementById('over-overlay');
    const overIcon = document.getElementById('over-icon');
    const overEyebrow = document.getElementById('over-eyebrow');
    const overTitle = document.getElementById('over-title');
    const overSub = document.getElementById('over-sub');
    const overAgainBtn = document.getElementById('over-again-btn');
    const overModeBtn = document.getElementById('over-mode-btn');
    const overCloseBtn = document.getElementById('over-close-btn');
    const promoOverlay = document.getElementById('promo-overlay');
    const promoOptions = document.getElementById('promo-options');

    const ui = {
        game: { active: false, mode: null },
        state: startState(),
        status: null,
        selected: null,
        selectedMoves: [],
        targets: new Map(),
        lastMove: null,
        history: [],
        capturedByWhite: [],
        capturedByBlack: [],
        flip: false,
        playerColor: 'w',
        botThinking: false,
        botDepth: 0,
        promoMoves: null,
        squareEls: new Map(),
        pieceEls: new Map(),
        drag: null
    };
    ui.status = getStatus(ui.state);

    let gameToken = 0;
    let botTimer = null;
    let resultTimer = null;

    const keyOf = (r, c) => r * 8 + c;
    const pieceImgSrc = (piece) => 'pieces/' + piece + '.svg';

    // ---------------------------------------------------------
    // Sound (small synthesized effects, no files)
    // ---------------------------------------------------------
    const sound = {
        on: true,
        ctx: null
    };
    try {
        const saved = global.localStorage ? global.localStorage.getItem(SOUND_KEY) : null;
        if (saved === 'off') sound.on = false;
    } catch (err) {
        // ignore storage errors
    }

    function audioContext() {
        if (sound.ctx) {
            if (sound.ctx.state === 'suspended') sound.ctx.resume();
            return sound.ctx;
        }
        const AC = global.AudioContext || global.webkitAudioContext;
        if (!AC) return null;
        try {
            sound.ctx = new AC();
        } catch (err) {
            sound.ctx = null;
        }
        return sound.ctx;
    }

    function soundTone(ctx, freq, duration, volume, delay, type, slideTo) {
        const start = ctx.currentTime + delay;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = type || 'triangle';
        osc.frequency.setValueAtTime(freq, start);
        if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, start + duration);
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.exponentialRampToValueAtTime(volume, start + 0.008);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(start);
        osc.stop(start + duration + 0.02);
    }

    function playSound(kind) {
        if (!sound.on) return;
        const ctx = audioContext();
        if (!ctx) return;
        try {
            if (kind === 'move') {
                soundTone(ctx, 190, 0.075, 0.09, 0, 'triangle', 110);
                soundTone(ctx, 420, 0.035, 0.035, 0, 'square', 300);
            } else if (kind === 'capture') {
                soundTone(ctx, 150, 0.11, 0.13, 0, 'triangle', 75);
                soundTone(ctx, 330, 0.05, 0.05, 0, 'square', 200);
                soundTone(ctx, 95, 0.13, 0.08, 0.03, 'triangle', 60);
            } else if (kind === 'castle') {
                soundTone(ctx, 190, 0.07, 0.09, 0, 'triangle', 120);
                soundTone(ctx, 175, 0.08, 0.09, 0.085, 'triangle', 110);
            } else if (kind === 'check') {
                soundTone(ctx, 620, 0.12, 0.075, 0, 'sine', 640);
                soundTone(ctx, 880, 0.16, 0.065, 0.09, 'sine', 900);
            } else if (kind === 'promote') {
                soundTone(ctx, 392, 0.1, 0.06, 0, 'sine');
                soundTone(ctx, 523, 0.1, 0.06, 0.08, 'sine');
                soundTone(ctx, 659, 0.16, 0.07, 0.16, 'sine');
            } else if (kind === 'win') {
                soundTone(ctx, 523, 0.14, 0.07, 0, 'sine');
                soundTone(ctx, 659, 0.14, 0.07, 0.11, 'sine');
                soundTone(ctx, 784, 0.26, 0.075, 0.22, 'sine');
            } else if (kind === 'lose') {
                soundTone(ctx, 392, 0.16, 0.065, 0, 'sine');
                soundTone(ctx, 330, 0.16, 0.065, 0.14, 'sine');
                soundTone(ctx, 262, 0.3, 0.065, 0.28, 'sine');
            } else if (kind === 'draw') {
                soundTone(ctx, 440, 0.16, 0.06, 0, 'sine');
                soundTone(ctx, 440, 0.2, 0.05, 0.16, 'sine');
            } else if (kind === 'sad') {
                // The meme sad trombone: "womp, womp, womp, womppp".
                const notes = [233.08, 220.0, 207.65, 174.61];
                for (let i = 0; i < notes.length; i++) {
                    const isLast = i === notes.length - 1;
                    const start = ctx.currentTime + i * 0.38;
                    const length = isLast ? 0.95 : 0.34;
                    const end = start + length;
                    const osc = ctx.createOscillator();
                    const gain = ctx.createGain();
                    const filter = ctx.createBiquadFilter();
                    osc.type = 'sawtooth';
                    osc.frequency.setValueAtTime(notes[i] * 1.01, start);
                    if (isLast) {
                        osc.frequency.exponentialRampToValueAtTime(notes[i] * 0.68, end);
                    } else {
                        osc.frequency.exponentialRampToValueAtTime(notes[i] * 0.97, end);
                    }
                    filter.type = 'lowpass';
                    filter.frequency.setValueAtTime(1050, start);
                    filter.frequency.exponentialRampToValueAtTime(isLast ? 420 : 700, end);
                    gain.gain.setValueAtTime(0.0001, start);
                    gain.gain.exponentialRampToValueAtTime(0.12, start + 0.03);
                    gain.gain.setValueAtTime(0.09, end - 0.06);
                    gain.gain.exponentialRampToValueAtTime(0.0001, end);
                    osc.connect(filter);
                    filter.connect(gain);
                    gain.connect(ctx.destination);
                    osc.start(start);
                    osc.stop(end + 0.03);
                }
            } else if (kind === 'start') {
                soundTone(ctx, 440, 0.07, 0.05, 0, 'sine', 523);
                soundTone(ctx, 660, 0.11, 0.055, 0.07, 'sine', 784);
            } else if (kind === 'illegal') {
                soundTone(ctx, 120, 0.07, 0.05, 0, 'sawtooth', 90);
            }
        } catch (err) {
            // ignore audio errors
        }
    }

    function updateSoundButton() {
        soundBtn.textContent = sound.on ? '🔊 Sound: On' : '🔇 Sound: Off';
        soundBtn.setAttribute('aria-pressed', sound.on ? 'true' : 'false');
    }

    // ---------------------------------------------------------
    // Stockfish worker (UCI)
    // ---------------------------------------------------------
    const stockfish = (() => {
        let worker = null;
        let ready = false;
        let pending = null;
        let queue = [];

        function failPending(err) {
            if (pending) {
                clearTimeout(pending.timer);
                const p = pending;
                pending = null;
                p.reject(err);
            }
            const waiting = queue;
            queue = [];
            for (const req of waiting) req.reject(err);
        }

        function handleLine(raw) {
            const line = raw.trim();
            if (!line) return;
            if (line === 'uciok') {
                worker.postMessage('setoption name Skill Level value 20');
                worker.postMessage('setoption name Contempt value 0');
                worker.postMessage('isready');
                return;
            }
            if (line === 'readyok') {
                ready = true;
                sendNext();
                return;
            }
            if (line.indexOf('info') === 0) {
                if (pending && pending.onDepth) {
                    const m = /(?:^|\s)depth (\d+)/.exec(line);
                    if (m) pending.onDepth(Number(m[1]));
                }
                return;
            }
            if (line.indexOf('bestmove') === 0) {
                if (!pending) return;
                clearTimeout(pending.timer);
                const p = pending;
                pending = null;
                const uci = line.split(/\s+/)[1];
                p.resolve(uci && uci !== '(none)' ? uci : null);
                sendNext();
            }
        }

        function ensureWorker() {
            if (worker) return;
            ready = false;
            const w = new Worker('stockfish/stockfish.js');
            worker = w;
            w.onmessage = (event) => {
                if (worker !== w) return;
                const data = event.data;
                const text = typeof data === 'string' ? data : (data && typeof data.data === 'string' ? data.data : '');
                if (text) handleLine(text);
            };
            w.onerror = () => {
                if (worker !== w) return;
                try {
                    w.terminate();
                } catch (err) {
                    // ignore
                }
                worker = null;
                ready = false;
                failPending(new Error('Stockfish failed to load'));
            };
            w.postMessage('uci');
        }

        function sendNext() {
            if (!worker || !ready || pending || !queue.length) return;
            const req = queue.shift();
            pending = req;
            worker.postMessage('position fen ' + req.fen);
            worker.postMessage('go movetime ' + req.movetime);
            req.timer = setTimeout(() => {
                if (pending === req) {
                    pending = null;
                    req.reject(new Error('Stockfish timed out'));
                    reset();
                }
            }, 15000);
        }

        function reset() {
            failPending(new Error('cancelled'));
            if (worker) {
                const w = worker;
                worker = null;
                try {
                    w.terminate();
                } catch (err) {
                    // ignore
                }
            }
            ready = false;
            queue = [];
        }

        function getBestMove(fen, onDepth, movetime) {
            return new Promise((resolve, reject) => {
                try {
                    ensureWorker();
                } catch (err) {
                    reject(err);
                    return;
                }
                queue.push({ fen, onDepth, movetime: movetime || 850, resolve, reject, timer: null });
                sendNext();
            });
        }

        return { getBestMove, reset };
    })();

    function parseUciMove(s, uci, moves) {
        if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/i.test(uci || '')) return null;
        const from = [8 - Number(uci[1]), FILES.indexOf(uci[0])];
        const to = [8 - Number(uci[3]), FILES.indexOf(uci[2])];
        const promo = uci.length > 4 ? uci[4].toUpperCase() : null;
        for (const m of moves) {
            if (m.from[0] === from[0] && m.from[1] === from[1] &&
                m.to[0] === to[0] && m.to[1] === to[1] &&
                (m.promo || null) === promo) {
                return m;
            }
        }
        return null;
    }

    // ---------------------------------------------------------
    // Board DOM
    // ---------------------------------------------------------
    function displayCoord(r, c) {
        return ui.flip ? [7 - r, 7 - c] : [r, c];
    }

    function buildSquares() {
        squaresEl.replaceChildren();
        ui.squareEls = new Map();
        const frag = document.createDocumentFragment();
        for (let dr = 0; dr < 8; dr++) {
            for (let dc = 0; dc < 8; dc++) {
                const r = ui.flip ? 7 - dr : dr;
                const c = ui.flip ? 7 - dc : dc;
                const sq = document.createElement('div');
                sq.className = 'square ' + ((r + c) % 2 === 0 ? 'light' : 'dark');
                sq.dataset.r = String(r);
                sq.dataset.c = String(c);
                if (dc === 0) {
                    const span = document.createElement('span');
                    span.className = 'sq-coord rank';
                    span.textContent = String(8 - r);
                    span.setAttribute('aria-hidden', 'true');
                    sq.appendChild(span);
                }
                if (dr === 7) {
                    const span = document.createElement('span');
                    span.className = 'sq-coord file';
                    span.textContent = FILES[c];
                    span.setAttribute('aria-hidden', 'true');
                    sq.appendChild(span);
                }
                const dot = document.createElement('span');
                dot.className = 'target-dot';
                dot.setAttribute('aria-hidden', 'true');
                sq.appendChild(dot);
                ui.squareEls.set(keyOf(r, c), sq);
                frag.appendChild(sq);
            }
        }
        squaresEl.appendChild(frag);
    }

    function placePieceEl(el, r, c) {
        const pos = displayCoord(r, c);
        el.style.setProperty('--r', String(pos[0]));
        el.style.setProperty('--c', String(pos[1]));
    }

    function createPieceEl(piece, r, c) {
        const el = document.createElement('div');
        el.className = 'piece';
        el.dataset.piece = piece;
        const img = document.createElement('img');
        img.src = pieceImgSrc(piece);
        img.alt = '';
        img.draggable = false;
        el.appendChild(img);
        placePieceEl(el, r, c);
        return el;
    }

    function rebuildPieces() {
        piecesLayer.classList.add('no-anim');
        piecesLayer.replaceChildren();
        ui.pieceEls = new Map();
        const frag = document.createDocumentFragment();
        for (let r = 0; r < 8; r++) {
            for (let c = 0; c < 8; c++) {
                const piece = ui.state.board[r][c];
                if (!piece) continue;
                const el = createPieceEl(piece, r, c);
                ui.pieceEls.set(keyOf(r, c), el);
                frag.appendChild(el);
            }
        }
        piecesLayer.appendChild(frag);
        // Force a style flush, then allow transitions again.
        void piecesLayer.offsetWidth;
        piecesLayer.classList.remove('no-anim');
    }

    function applyMoveToDom(move) {
        const fr = move.from[0], fc = move.from[1];
        const tr = move.to[0], tc = move.to[1];
        const fromEl = ui.pieceEls.get(keyOf(fr, fc));

        if (move.captured) {
            const cr = move.ep ? fr : tr;
            const cc = tc;
            const capKey = keyOf(cr, cc);
            const capEl = ui.pieceEls.get(capKey);
            if (capEl) {
                ui.pieceEls.delete(capKey);
                capEl.classList.add('captured');
                setTimeout(() => {
                    if (capEl.parentNode) capEl.parentNode.removeChild(capEl);
                }, 210);
            }
        }

        if (move.castle) {
            const rookFromC = move.castle === 'K' ? 7 : 0;
            const rookToC = move.castle === 'K' ? 5 : 3;
            const rookEl = ui.pieceEls.get(keyOf(fr, rookFromC));
            if (rookEl) {
                ui.pieceEls.delete(keyOf(fr, rookFromC));
                ui.pieceEls.set(keyOf(fr, rookToC), rookEl);
                placePieceEl(rookEl, fr, rookToC);
            }
        }

        if (fromEl) {
            ui.pieceEls.delete(keyOf(fr, fc));
            ui.pieceEls.set(keyOf(tr, tc), fromEl);
            if (move.promo) {
                const promoted = move.piece[0] + move.promo;
                fromEl.dataset.piece = promoted;
                const img = fromEl.querySelector('img');
                if (img) img.src = pieceImgSrc(promoted);
                fromEl.classList.remove('promoted');
                void fromEl.offsetWidth;
                fromEl.classList.add('promoted');
            }
            placePieceEl(fromEl, tr, tc);
        }
    }

    function rebuildTargets() {
        ui.targets.clear();
        if (!ui.selected) return;
        for (const m of ui.selectedMoves) {
            const k = keyOf(m.to[0], m.to[1]);
            if (!ui.targets.has(k)) ui.targets.set(k, m);
        }
    }

    function updateHighlights() {
        const checkKing = ui.status && ui.status.check
            ? findKing(ui.state.board, ui.state.turn)
            : null;
        for (let r = 0; r < 8; r++) {
            for (let c = 0; c < 8; c++) {
                const el = ui.squareEls.get(keyOf(r, c));
                if (!el) continue;
                let cls = 'square ' + ((r + c) % 2 === 0 ? 'light' : 'dark');
                if (ui.selected && ui.selected[0] === r && ui.selected[1] === c) cls += ' selected';
                if (ui.lastMove) {
                    const lm = ui.lastMove;
                    if ((lm.from[0] === r && lm.from[1] === c) || (lm.to[0] === r && lm.to[1] === c)) {
                        cls += ' last-move';
                    }
                }
                if (checkKing && checkKing[0] === r && checkKing[1] === c) cls += ' check';
                const target = ui.targets.get(keyOf(r, c));
                if (target) cls += target.captured ? ' capture-target move-target' : ' move-target';
                el.className = cls;
            }
        }
    }

    // ---------------------------------------------------------
    // HUD: status, players, captured pieces, move list
    // ---------------------------------------------------------
    function resultText() {
        const st = ui.status;
        const mode = ui.game.mode;
        if (st.reason === 'checkmate') {
            if (mode === 'friend') {
                return st.winner === 'w' ? 'Checkmate — White wins!' : 'Checkmate — Black wins!';
            }
            const playerWon = st.winner === ui.playerColor;
            if (mode === 'stockfish') {
                return playerWon ? 'Checkmate — you beat Stockfish!' : 'Checkmate — Stockfish wins.';
            }
            return playerWon ? 'Checkmate — you win!' : 'Checkmate — the bot wins.';
        }
        if (st.reason === 'stalemate') return "Stalemate — it's a draw.";
        if (st.reason === 'fifty') return 'Draw by the 50-move rule.';
        if (st.reason === 'material') return 'Draw by insufficient material.';
        if (st.reason === 'agreed') return 'Draw by agreement.';
        if (st.reason === 'resign') {
            if (mode === 'friend') {
                const side = st.resignedBy === 'w' ? 'White' : 'Black';
                const other = st.resignedBy === 'w' ? 'Black' : 'White';
                return side + ' resigned — ' + other + ' wins!';
            }
            return 'You resigned — ' + (mode === 'stockfish' ? 'Stockfish wins.' : 'the bot wins.');
        }
        return 'Game over.';
    }

    function renderMoveList() {
        const hist = ui.history;
        moveCount.textContent = String(hist.length);
        if (!hist.length) {
            const empty = document.createElement('p');
            empty.className = 'move-empty';
            empty.textContent = 'No moves yet';
            moveList.replaceChildren(empty);
            return;
        }
        const frag = document.createDocumentFragment();
        const lastIndex = hist.length - 1;
        for (let i = 0; i < hist.length; i += 2) {
            const row = document.createElement('div');
            row.className = 'move-row';
            const num = document.createElement('span');
            num.className = 'move-num';
            num.textContent = (i / 2 + 1) + '.';
            row.appendChild(num);
            for (let j = i; j < i + 2; j++) {
                const cell = document.createElement('span');
                if (j < hist.length) {
                    cell.className = 'move-san' + (j === lastIndex ? ' latest' : '');
                    cell.textContent = hist[j].san;
                }
                row.appendChild(cell);
            }
            frag.appendChild(row);
        }
        moveList.replaceChildren(frag);
        moveList.scrollTop = moveList.scrollHeight;
    }

    function renderCaptured() {
        const order = { Q: 0, R: 1, B: 2, N: 3, P: 4 };
        const fillTray = (container, list) => {
            const sorted = list.slice().sort((a, b) => (order[a[1]] ?? 9) - (order[b[1]] ?? 9));
            const frag = document.createDocumentFragment();
            for (const piece of sorted) {
                const img = document.createElement('img');
                img.src = pieceImgSrc(piece);
                img.alt = '';
                img.title = (piece[0] === 'w' ? 'White ' : 'Black ') + PIECE_NAMES[piece[1]];
                frag.appendChild(img);
            }
            container.replaceChildren(frag);
        };
        const topColor = ui.flip ? 'w' : 'b';
        const bottomColor = ui.flip ? 'b' : 'w';
        const trayFor = (color) => (color === 'w' ? ui.capturedByWhite : ui.capturedByBlack);
        // A player's tray holds the enemy pieces that player captured.
        fillTray(capturedTop, trayFor(topColor));
        fillTray(capturedBottom, trayFor(bottomColor));
        capturedTop.setAttribute('aria-label', 'Pieces captured by ' + (topColor === 'w' ? 'White' : 'Black'));
        capturedBottom.setAttribute('aria-label', 'Pieces captured by ' + (bottomColor === 'w' ? 'White' : 'Black'));

        const sum = (list) => list.reduce((acc, p) => acc + (CAPTURE_VALUE[p[1]] || 0), 0);
        const diffFor = (color) => sum(trayFor(color)) - sum(trayFor(color === 'w' ? 'b' : 'w'));
        const topDiff = diffFor(topColor);
        const bottomDiff = diffFor(bottomColor);
        materialTop.textContent = topDiff > 0 ? '+' + topDiff : '';
        materialBottom.textContent = bottomDiff > 0 ? '+' + bottomDiff : '';
    }

    function updateHud() {
        const mode = ui.game.mode;
        const active = ui.game.active;
        const over = ui.status.over;

        if (!active) {
            modeBadge.textContent = 'Choose a mode';
        } else if (mode === 'bot') {
            modeBadge.textContent = 'vs Bot · Human-like';
        } else if (mode === 'friend') {
            modeBadge.textContent = 'vs Friend';
        } else {
            modeBadge.innerHTML = 'vs Stockfish · Elo <span class="infinity" aria-label="infinity">∞</span>';
        }

        const topColor = ui.flip ? 'w' : 'b';
        const bottomColor = ui.flip ? 'b' : 'w';
        const playerInfo = (color) => {
            const colorName = color === 'w' ? 'White' : 'Black';
            if (!active) return { name: colorName, sub: 'Plays ' + colorName.toLowerCase() };
            if (mode === 'friend') {
                return { name: colorName, sub: color === 'w' ? 'Player 1' : 'Player 2' };
            }
            if (color === ui.playerColor) {
                return { name: 'You', sub: 'Plays ' + colorName };
            }
            if (mode === 'stockfish') {
                return { name: 'Stockfish', subHtml: 'Elo <span class="infinity" aria-label="infinity">∞</span>' };
            }
            return { name: 'Bot', sub: 'Human-like · plays ' + colorName };
        };
        const topInfo = playerInfo(topColor);
        const bottomInfo = playerInfo(bottomColor);
        playerTopName.textContent = topInfo.name;
        if (topInfo.subHtml) playerTopSub.innerHTML = topInfo.subHtml;
        else playerTopSub.textContent = topInfo.sub;
        playerBottomName.textContent = bottomInfo.name;
        if (bottomInfo.subHtml) playerBottomSub.innerHTML = bottomInfo.subHtml;
        else playerBottomSub.textContent = bottomInfo.sub;
        playerTopAvatar.className = 'player-avatar ' + (topColor === 'w' ? 'white' : 'black');
        playerBottomAvatar.className = 'player-avatar ' + (bottomColor === 'w' ? 'white' : 'black');
        playerTopAvatarImg.src = pieceImgSrc(topColor + 'K');
        playerBottomAvatarImg.src = pieceImgSrc(bottomColor + 'K');

        const topActive = active && !over && ui.state.turn === topColor;
        const bottomActive = active && !over && ui.state.turn === bottomColor;
        playerTop.classList.toggle('active', topActive);
        playerBottom.classList.toggle('active', bottomActive);

        const engineColor = (mode === 'bot' || mode === 'stockfish')
            ? (ui.playerColor === 'w' ? 'b' : 'w')
            : null;
        playerTop.classList.toggle('thinking', !!(active && !over && ui.botThinking && topColor === engineColor));
        playerBottom.classList.toggle('thinking', !!(active && !over && ui.botThinking && bottomColor === engineColor));

        turnDot.className = 'turn-dot ' + (ui.state.turn === 'w' ? 'white' : 'black') +
            (!active || over ? ' is-hidden' : '');
        statusCard.classList.toggle('is-over', active && over);
        statusCard.classList.toggle('is-check', active && ui.status.check && !over);

        let text;
        if (!active) {
            text = 'Choose a mode to start.';
        } else if (over) {
            text = resultText();
        } else if (mode === 'friend') {
            text = (ui.state.turn === 'w' ? 'White' : 'Black') + ' to move' + (ui.status.check ? ' · Check!' : '');
        } else if (ui.botThinking) {
            if (mode === 'stockfish') {
                text = 'Stockfish is thinking…' + (ui.botDepth ? ' · depth ' + ui.botDepth : '');
            } else {
                text = 'Bot is thinking…';
            }
        } else if (ui.state.turn === ui.playerColor) {
            text = 'Your turn — ' + (ui.playerColor === 'w' ? 'White' : 'Black') + (ui.status.check ? ' · Check!' : '');
        } else {
            text = (mode === 'stockfish' ? 'Stockfish' : 'Bot') + ' to move.';
        }
        if (statusText.textContent !== text) statusText.textContent = text;

        const interactive = active && !ui.promoMoves && !over;
        newGameBtn.disabled = !active;
        changeModeBtn.disabled = !active;
        let canUndo = active && !over && !ui.promoMoves && ui.history.length > 0;
        if (canUndo && mode !== 'friend' && ui.state.turn === ui.playerColor && ui.history.length < 2) {
            canUndo = false;
        }
        undoBtn.disabled = !canUndo;
        resignBtn.disabled = !interactive;
        drawBtn.disabled = !interactive;
        sideBtn.hidden = !active || mode === 'friend';
        sideBtn.textContent = ui.playerColor === 'w' ? 'Play as Black' : 'Play as White';
        sideBtn.disabled = !interactive || ui.history.length > 0;
        flipBtn.disabled = false;
        boardEl.classList.toggle('can-grab', interactive && !ui.botThinking);
    }

    // ---------------------------------------------------------
    // Result overlay
    // ---------------------------------------------------------
    function showResultOverlay() {
        const st = ui.status;
        const mode = ui.game.mode;
        let title = 'Game over';
        let sub = '';
        let icon = '♟';
        let soundKind = 'draw';

                if (st.reason === 'checkmate') {
            const playerWon = st.winner === ui.playerColor && mode !== 'friend';
            if (mode === 'friend') {
                title = st.winner === 'w' ? 'White wins!' : 'Black wins!';
                sub = 'Checkmate.';
            } else if (st.winner === ui.playerColor) {
                title = mode === 'stockfish' ? 'You beat Stockfish!' : 'You win!';
                sub = 'Checkmate. Brilliant play.';
                icon = '🏆';
            } else {
                title = mode === 'stockfish' ? 'Stockfish wins' : 'The bot wins';
                sub = 'Checkmate. Try again — you can do it.';
                icon = mode === 'stockfish' ? '♛' : '🤖';
            }
            soundKind = mode === 'friend' ? 'win' : (playerWon ? 'win' : 'lose');
        } else if (st.reason === 'stalemate') {
            title = 'Stalemate.';
            sub = 'Draw — no legal moves and no check.';
            icon = '🤝';
            soundKind = 'sad';
        } else if (st.reason === 'fifty') {
            title = 'Draw';
            sub = 'Draw by the 50-move rule.';
            icon = '🤝';
            soundKind = 'draw';
        } else if (st.reason === 'material') {
            title = 'Draw';
            sub = 'Draw by insufficient material.';
            icon = '🤝';
            soundKind = 'draw';
        } else if (st.reason === 'agreed') {
            title = 'Draw';
            sub = 'Draw by agreement.';
            icon = '🤝';
            soundKind = 'draw';
        } else if (st.reason === 'resign') {
            icon = '🏳️';
            if (mode === 'friend') {
                title = st.resignedBy === 'w' ? 'Black wins!' : 'White wins!';
                sub = (st.resignedBy === 'w' ? 'White' : 'Black') + ' resigned.';
            } else {
                title = mode === 'stockfish' ? 'Stockfish wins' : 'The bot wins';
                sub = 'You resigned.';
            }
            soundKind = 'lose';
        }

        overIcon.textContent = icon;
        if (mode === 'stockfish') {
            overEyebrow.innerHTML = 'Vs Stockfish · Elo <span class="infinity" aria-label="infinity">∞</span>';
        } else {
            overEyebrow.textContent = 'Game over';
        }
        overTitle.textContent = title;
        overSub.textContent = sub;
        overOverlay.classList.remove('hidden');
        playSound(soundKind);
    }

    function hideResultOverlay() {
        if (resultTimer) {
            clearTimeout(resultTimer);
            resultTimer = null;
        }
        overOverlay.classList.add('hidden');
    }

    // ---------------------------------------------------------
    // Game flow
    // ---------------------------------------------------------
    function selectSquare(r, c) {
        ui.selected = [r, c];
        ui.selectedMoves = ui.status.moves.filter((m) => m.from[0] === r && m.from[1] === c);
        rebuildTargets();
    }

    function clearSelection() {
        ui.selected = null;
        ui.selectedMoves = [];
        ui.targets.clear();
    }

    function canPlayerMove() {
        if (!ui.game.active || ui.status.over || ui.botThinking) return false;
        if (ui.promoMoves) return false;
        if (ui.game.mode !== 'friend' && ui.state.turn !== ui.playerColor) return false;
        return true;
    }

    function openPromotion(candidates) {
        ui.promoMoves = candidates;
        const color = ui.state.turn;
        const colorName = color === 'w' ? 'white' : 'black';
        promoOptions.querySelectorAll('.promo-btn').forEach((btn) => {
            const img = btn.querySelector('img');
            if (img) img.src = pieceImgSrc(color + btn.dataset.promo);
        });
        promoOptions.dataset.color = colorName;
        promoOverlay.classList.remove('hidden');
        updateHud();
    }

    function closePromotion() {
        ui.promoMoves = null;
        promoOverlay.classList.add('hidden');
    }

    function executePlayerMove(matching) {
        if (!matching || !matching.length) return;
        if (matching[0].promo) {
            openPromotion(matching);
            return;
        }
        applyAndFinish(matching[0]);
    }

    function applyAndFinish(move) {
        const san = moveToSan(ui.state, move);
        ui.history.push({
            move,
            san,
            prevState: ui.state,
            prevStatus: ui.status,
            prevLastMove: ui.lastMove,
            capturedByWhite: ui.capturedByWhite.slice(),
            capturedByBlack: ui.capturedByBlack.slice()
        });
        if (move.captured) {
            if (move.captured[0] === 'b') ui.capturedByWhite.push(move.captured);
            else ui.capturedByBlack.push(move.captured);
        }

        ui.state = applyMove(ui.state, move);
        ui.lastMove = move;
        clearSelection();
        ui.promoMoves = null;
        ui.botDepth = 0;

        applyMoveToDom(move);
        ui.status = getStatus(ui.state);

        renderMoveList();
        renderCaptured();
        updateHighlights();
        updateHud();

        let soundKind = 'move';
        if (ui.status.over && ui.status.reason === 'checkmate') soundKind = ui.status.check ? 'check' : 'move';
        else if (ui.status.check) soundKind = 'check';
        else if (move.castle) soundKind = 'castle';
        else if (move.promo) soundKind = 'promote';
        else if (move.captured) soundKind = 'capture';
        playSound(soundKind);

        if (ui.status.over) {
            const token = gameToken;
            if (resultTimer) clearTimeout(resultTimer);
            resultTimer = setTimeout(() => {
                resultTimer = null;
                if (token !== gameToken || !ui.game.active || !ui.status.over) return;
                showResultOverlay();
            }, 480);
            return;
        }

        const botColor = ui.playerColor === 'w' ? 'b' : 'w';
        if ((ui.game.mode === 'bot' || ui.game.mode === 'stockfish') && ui.state.turn === botColor) {
            scheduleBot();
        }
    }

    function scheduleBot() {
        if (!ui.game.active || ui.status.over) return;
        if (ui.game.mode !== 'bot' && ui.game.mode !== 'stockfish') return;
        if (ui.state.turn === ui.playerColor) return;
        const token = gameToken;
        ui.botThinking = true;
        ui.botDepth = 0;
        updateHud();

        if (ui.game.mode === 'stockfish') {
            stockfish.getBestMove(toFen(ui.state), (depth) => {
                if (token !== gameToken || !ui.botThinking) return;
                if (depth !== ui.botDepth) {
                    ui.botDepth = depth;
                    updateHud();
                }
            }).then((uci) => {
                if (token !== gameToken || !ui.game.active || !ui.botThinking) return;
                const move = parseUciMove(ui.state, uci, ui.status.moves);
                if (!move) {
                    // Fallback to the built-in bot if the engine sends something odd.
                    const res = pickHumanMove(ui.state);
                    ui.botThinking = false;
                    if (res && res.move) applyAndFinish(res.move);
                    else updateHud();
                    return;
                }
                ui.botThinking = false;
                applyAndFinish(move);
            }).catch(() => {
                if (token !== gameToken || !ui.game.active || !ui.botThinking) return;
                // Stockfish could not start (for example, blocked worker):
                // keep the game playable with the built-in human-like bot.
                const res = pickHumanMove(ui.state);
                if (!res || !res.move) {
                    ui.botThinking = false;
                    updateHud();
                    return;
                }
                botTimer = setTimeout(() => {
                    botTimer = null;
                    if (token !== gameToken || !ui.game.active || !ui.botThinking) return;
                    ui.botThinking = false;
                    applyAndFinish(res.move);
                }, res.delay);
            });
            return;
        }

        const res = pickHumanMove(ui.state);
        if (!res || !res.move) {
            ui.botThinking = false;
            updateHud();
            return;
        }
        // When the bot opens as White, give the player a moment to switch sides.
        const delay = ui.history.length === 0 ? Math.max(res.delay, 1100) : res.delay;
        botTimer = setTimeout(() => {
            botTimer = null;
            if (token !== gameToken || !ui.game.active || !ui.botThinking) return;
            ui.botThinking = false;
            applyAndFinish(res.move);
        }, delay);
    }

    function cancelPending() {
        gameToken += 1;
        if (botTimer) {
            clearTimeout(botTimer);
            botTimer = null;
        }
        if (resultTimer) {
            clearTimeout(resultTimer);
            resultTimer = null;
        }
        if (ui.botThinking) {
            ui.botThinking = false;
            stockfish.reset();
        }
    }

    function startGame(mode, keepSide) {
        cancelPending();
        stockfish.reset();
        hideResultOverlay();
        ui.game.mode = mode;
        ui.game.active = true;
        if (mode === 'friend') {
            ui.playerColor = 'w';
            ui.flip = false;
        } else {
            if (!keepSide) ui.playerColor = 'w';
            ui.flip = ui.playerColor === 'b';
        }
        ui.botThinking = false;
        ui.botDepth = 0;
        ui.state = startState();
        ui.status = getStatus(ui.state);
        ui.selected = null;
        ui.selectedMoves = [];
        ui.targets.clear();
        ui.lastMove = null;
        ui.history = [];
        ui.capturedByWhite = [];
        ui.capturedByBlack = [];
        ui.promoMoves = null;
        modeOverlay.classList.add('hidden');
        promoOverlay.classList.add('hidden');
        buildSquares();
        rebuildPieces();
        renderMoveList();
        renderCaptured();
        updateHighlights();
        updateHud();
        playSound('start');
        if (mode !== 'friend' && ui.state.turn !== ui.playerColor) scheduleBot();
    }

    function openModeChooser() {
        cancelPending();
        stockfish.reset();
        hideResultOverlay();
        ui.game.active = false;
        ui.playerColor = 'w';
        ui.flip = false;
        ui.botThinking = false;
        ui.botDepth = 0;
        ui.state = startState();
        ui.status = getStatus(ui.state);
        clearSelection();
        ui.lastMove = null;
        ui.history = [];
        ui.capturedByWhite = [];
        ui.capturedByBlack = [];
        ui.promoMoves = null;
        modeOverlay.classList.remove('hidden');
        promoOverlay.classList.add('hidden');
        buildSquares();
        rebuildPieces();
        renderMoveList();
        renderCaptured();
        updateHighlights();
        updateHud();
    }

    function undoMove() {
        if (!ui.game.active || !ui.history.length || ui.promoMoves) return;
        cancelPending();
        stockfish.reset();
        ui.botThinking = false;
        hideResultOverlay();

        let plies = 1;
        if (ui.game.mode !== 'friend') {
            // Take back the bot's last move and your reply, so it is your turn again.
            plies = ui.state.turn === ui.playerColor ? 2 : 1;
        }
        const count = Math.min(plies, ui.history.length);
        for (let i = 0; i < count; i++) {
            const entry = ui.history.pop();
            ui.state = entry.prevState;
            ui.status = entry.prevStatus;
            ui.lastMove = entry.prevLastMove;
            ui.capturedByWhite = entry.capturedByWhite;
            ui.capturedByBlack = entry.capturedByBlack;
        }
        clearSelection();
        ui.promoMoves = null;
        promoOverlay.classList.add('hidden');
        rebuildPieces();
        renderMoveList();
        renderCaptured();
        updateHighlights();
        updateHud();
    }

    function flipBoard() {
        ui.flip = !ui.flip;
        buildSquares();
        piecesLayer.classList.add('no-anim');
        for (let r = 0; r < 8; r++) {
            for (let c = 0; c < 8; c++) {
                const el = ui.pieceEls.get(keyOf(r, c));
                if (el) placePieceEl(el, r, c);
            }
        }
        void piecesLayer.offsetWidth;
        piecesLayer.classList.remove('no-anim');
        updateHighlights();
        renderCaptured();
        updateHud();
    }

    function endGameWith(reason, winner, resignedBy) {
        if (!ui.game.active || ui.status.over || ui.promoMoves) return;
        cancelPending();
        stockfish.reset();
        ui.botThinking = false;
        ui.botDepth = 0;
        ui.promoMoves = null;
        promoOverlay.classList.add('hidden');
        clearSelection();
        ui.status = {
            over: true,
            check: ui.status.check,
            moves: ui.status.moves,
            reason: reason,
            winner: winner || null,
            resignedBy: resignedBy || null
        };
        updateHighlights();
        updateHud();
        const token = gameToken;
        if (resultTimer) clearTimeout(resultTimer);
        resultTimer = setTimeout(() => {
            resultTimer = null;
            if (token !== gameToken || !ui.game.active || !ui.status.over) return;
            showResultOverlay();
        }, 160);
    }

    function resignGame() {
        if (!ui.game.active || ui.status.over || ui.promoMoves) return;
        const resigner = ui.game.mode === 'friend' ? ui.state.turn : ui.playerColor;
        endGameWith('resign', resigner === 'w' ? 'b' : 'w', resigner);
    }

    function agreeDraw() {
        if (!ui.game.active || ui.status.over || ui.promoMoves) return;
        endGameWith('agreed', null, null);
    }

    function setPlayerColor(color) {
        if (!ui.game.active || ui.status.over || ui.promoMoves) return;
        if (ui.game.mode !== 'bot' && ui.game.mode !== 'stockfish') return;
        if (ui.playerColor === color || ui.history.length > 0) return;
        cancelPending();
        stockfish.reset();
        ui.botThinking = false;
        ui.botDepth = 0;
        ui.playerColor = color;
        ui.flip = color === 'b';
        ui.state = startState();
        ui.status = getStatus(ui.state);
        clearSelection();
        ui.lastMove = null;
        buildSquares();
        rebuildPieces();
        renderMoveList();
        renderCaptured();
        updateHighlights();
        updateHud();
        playSound('start');
        if (ui.state.turn !== ui.playerColor) scheduleBot();
    }

    // ---------------------------------------------------------
    // Pointer input: click-to-move + drag-and-drop
    // ---------------------------------------------------------
    function squareFromClient(clientX, clientY, clamp) {
        const rect = boardEl.getBoundingClientRect();
        const size = rect.width / 8;
        let dc = Math.floor((clientX - rect.left) / size);
        let dr = Math.floor((clientY - rect.top) / size);
        if (clamp) {
            dc = Math.max(0, Math.min(7, dc));
            dr = Math.max(0, Math.min(7, dr));
        } else if (dc < 0 || dc > 7 || dr < 0 || dr > 7) {
            return null;
        }
        return ui.flip ? [7 - dr, 7 - dc] : [dr, dc];
    }

    function beginDrag(event, r, c, wasSelected) {
        const el = ui.pieceEls.get(keyOf(r, c));
        if (!el) return;
        ui.drag = {
            pointerId: event.pointerId,
            from: [r, c],
            startX: event.clientX,
            startY: event.clientY,
            el,
            moved: false,
            wasSelected,
            lastHover: null
        };
        try {
            boardEl.setPointerCapture(event.pointerId);
        } catch (err) {
            // ignore
        }
    }

    function endDrag(event, cancelled) {
        const drag = ui.drag;
        if (!drag) return;
        ui.drag = null;
        try {
            boardEl.releasePointerCapture(event.pointerId);
        } catch (err) {
            // ignore
        }
        boardEl.classList.remove('is-dragging');

        if (drag.moved) {
            if (!cancelled) {
                const sq = squareFromClient(event.clientX, event.clientY, true);
                if (sq) {
                    const matching = ui.selectedMoves.filter((m) => m.to[0] === sq[0] && m.to[1] === sq[1]);
                    if (matching.length) {
                        drag.el.style.transform = '';
                        drag.el.classList.remove('dragging');
                        executePlayerMove(matching);
                        updateHighlights();
                        return;
                    }
                    // Dropped on another own piece: switch selection to it.
                    const targetPiece = ui.state.board[sq[0]][sq[1]];
                    if (targetPiece && targetPiece[0] === ui.state.turn &&
                        !(sq[0] === drag.from[0] && sq[1] === drag.from[1])) {
                        drag.el.style.transform = '';
                        drag.el.classList.remove('dragging');
                        selectSquare(sq[0], sq[1]);
                        updateHighlights();
                        return;
                    }
                }
            }
            // Snap back to the original square.
            drag.el.style.transform = '';
            placePieceEl(drag.el, drag.from[0], drag.from[1]);
            requestAnimationFrame(() => drag.el.classList.remove('dragging'));
            updateHighlights();
            return;
        }

        // It was a click, not a drag.
        if (!cancelled && drag.wasSelected) {
            clearSelection();
            updateHighlights();
        }
    }

    boardEl.addEventListener('pointerdown', (event) => {
        if (event.pointerType === 'mouse' && event.button !== 0) return;
        if (!canPlayerMove()) return;
        const sq = squareFromClient(event.clientX, event.clientY, false);
        if (!sq) return;
        const r = sq[0], c = sq[1];
        const piece = ui.state.board[r][c];

        if (piece && piece[0] === ui.state.turn) {
            event.preventDefault();
            const wasSelected = !!(ui.selected && ui.selected[0] === r && ui.selected[1] === c);
            if (!wasSelected) {
                selectSquare(r, c);
                updateHighlights();
            }
            beginDrag(event, r, c, wasSelected);
            return;
        }

        // Click on an empty square or an enemy piece.
        if (ui.selected) {
            const matching = ui.selectedMoves.filter((m) => m.to[0] === r && m.to[1] === c);
            if (matching.length) {
                event.preventDefault();
                executePlayerMove(matching);
                return;
            }
        }
        if (ui.selected) {
            clearSelection();
            updateHighlights();
        }
    });

    boardEl.addEventListener('pointermove', (event) => {
        const drag = ui.drag;
        if (!drag || event.pointerId !== drag.pointerId) return;
        if (!drag.moved) {
            if (Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) < 5) return;
            drag.moved = true;
            drag.el.classList.add('dragging');
            boardEl.classList.add('is-dragging');
        }
        const rect = boardEl.getBoundingClientRect();
        const size = rect.width / 8;
        const x = event.clientX - rect.left - size / 2;
        const y = event.clientY - rect.top - size / 2;
        drag.el.style.transform = 'translate(' + x.toFixed(1) + 'px, ' + y.toFixed(1) + 'px)';
    });

    boardEl.addEventListener('pointerup', (event) => {
        if (!ui.drag || event.pointerId !== ui.drag.pointerId) return;
        endDrag(event, false);
    });

    boardEl.addEventListener('pointercancel', (event) => {
        if (!ui.drag || event.pointerId !== ui.drag.pointerId) return;
        endDrag(event, true);
    });

    boardEl.addEventListener('contextmenu', (event) => event.preventDefault());

    // ---------------------------------------------------------
    // Buttons and overlays
    // ---------------------------------------------------------
    modeOverlay.querySelectorAll('.mode-option').forEach((btn) => {
        btn.addEventListener('click', () => startGame(btn.dataset.mode));
    });

    promoOptions.querySelectorAll('.promo-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
            if (!ui.promoMoves) return;
            const move = ui.promoMoves.find((m) => m.promo === btn.dataset.promo);
            closePromotion();
            if (move) applyAndFinish(move);
        });
    });

    promoOverlay.addEventListener('click', (event) => {
        if (event.target !== promoOverlay) return;
        closePromotion();
        clearSelection();
        updateHighlights();
        updateHud();
    });

    document.addEventListener('keydown', (event) => {
        if (event.key !== 'Escape') return;
        if (ui.promoMoves) {
            closePromotion();
            clearSelection();
            updateHighlights();
            updateHud();
        } else if (!overOverlay.classList.contains('hidden')) {
            hideResultOverlay();
        }
    });

    newGameBtn.addEventListener('click', () => {
        if (ui.game.active && ui.game.mode) startGame(ui.game.mode, true);
    });

    changeModeBtn.addEventListener('click', () => {
        if (ui.game.active) openModeChooser();
    });

    undoBtn.addEventListener('click', undoMove);
    flipBtn.addEventListener('click', flipBoard);
    resignBtn.addEventListener('click', resignGame);
    drawBtn.addEventListener('click', agreeDraw);
    sideBtn.addEventListener('click', () => {
        setPlayerColor(ui.playerColor === 'w' ? 'b' : 'w');
    });

    overAgainBtn.addEventListener('click', () => {
        if (ui.game.mode) startGame(ui.game.mode, true);
    });
    overModeBtn.addEventListener('click', openModeChooser);
    overCloseBtn.addEventListener('click', hideResultOverlay);

    soundBtn.addEventListener('click', () => {
        sound.on = !sound.on;
        try {
            if (global.localStorage) global.localStorage.setItem(SOUND_KEY, sound.on ? 'on' : 'off');
        } catch (err) {
            // ignore storage errors
        }
        updateSoundButton();
        if (sound.on) playSound('start');
    });

    // ---------------------------------------------------------
    // Boot
    // ---------------------------------------------------------
    buildSquares();
    rebuildPieces();
    renderMoveList();
    renderCaptured();
    updateHighlights();
    updateSoundButton();
    updateHud();
})(typeof window !== 'undefined' ? window : globalThis);
