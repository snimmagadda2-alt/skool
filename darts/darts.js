(function () {
    'use strict';

    const SVG_NS = 'http://www.w3.org/2000/svg';
    const CX = 210;
    const CY = 210;
    const R_DOUBLE_OUT = 170;
    const R_DOUBLE_IN = 162;
    const R_TRIPLE_OUT = 107;
    const R_TRIPLE_IN = 99;
    const R_OUTER_BULL = 15.9;
    const R_INNER_BULL = 6.35;

    // Standard dartboard order, clockwise from the top.
    const ORDER = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];

    const ROUNDS = 5;
    const DARTS_PER_ROUND = 3;

    const svg = document.getElementById('dartboard');
    const totalScoreEl = document.getElementById('total-score');
    const roundLabelEl = document.getElementById('round-label');
    const dartsLeftEl = document.getElementById('darts-left');
    const throwListEl = document.getElementById('throw-list');
    const lastDartEl = document.getElementById('last-dart');
    const boardCaptionEl = document.getElementById('board-caption');
    const resetBtn = document.getElementById('reset-btn');
    const resultOverlay = document.getElementById('result-overlay');
    const finalTitleEl = document.getElementById('final-title');
    const finalScoreEl = document.getElementById('final-score');
    const finalNoteEl = document.getElementById('final-note');
    const playAgainBtn = document.getElementById('play-again-btn');

    let marksLayer = null;

    function createSvg(tag, attrs) {
        const el = document.createElementNS(SVG_NS, tag);
        for (const key in attrs) el.setAttribute(key, attrs[key]);
        return el;
    }

    function polar(r, angleRad) {
        return [CX + r * Math.cos(angleRad), CY + r * Math.sin(angleRad)];
    }

    function annularSector(rInner, rOuter, a0, a1) {
        const p0 = polar(rOuter, a0);
        const p1 = polar(rOuter, a1);
        const p2 = polar(rInner, a1);
        const p3 = polar(rInner, a0);
        const large = a1 - a0 > Math.PI ? 1 : 0;
        return 'M ' + p0[0].toFixed(2) + ' ' + p0[1].toFixed(2) +
            ' A ' + rOuter + ' ' + rOuter + ' 0 ' + large + ' 1 ' + p1[0].toFixed(2) + ' ' + p1[1].toFixed(2) +
            ' L ' + p2[0].toFixed(2) + ' ' + p2[1].toFixed(2) +
            ' A ' + rInner + ' ' + rInner + ' 0 ' + large + ' 0 ' + p3[0].toFixed(2) + ' ' + p3[1].toFixed(2) + ' Z';
    }

    function buildBoard() {
        svg.appendChild(createSvg('circle', { cx: CX, cy: CY, r: 182, class: 'board-plate' }));

        const wedges = createSvg('g', {});
        for (let i = 0; i < 20; i++) {
            const center = ((-90 + i * 18) * Math.PI) / 180;
            const half = (9 * Math.PI) / 180;
            const a0 = center - half;
            const a1 = center + half;
            const isDark = i % 2 === 0;
            const ringColor = isDark ? '#e23c55' : '#1fa55a';
            const baseColor = isDark ? '#141b2e' : '#e9dcc0';

            wedges.appendChild(createSvg('path', {
                d: annularSector(R_OUTER_BULL, R_TRIPLE_IN, a0, a1),
                fill: baseColor,
                class: 'board-path sector'
            }));
            wedges.appendChild(createSvg('path', {
                d: annularSector(R_TRIPLE_IN, R_TRIPLE_OUT, a0, a1),
                fill: ringColor,
                class: 'board-path ring'
            }));
            wedges.appendChild(createSvg('path', {
                d: annularSector(R_TRIPLE_OUT, R_DOUBLE_IN, a0, a1),
                fill: baseColor,
                class: 'board-path sector'
            }));
            wedges.appendChild(createSvg('path', {
                d: annularSector(R_DOUBLE_IN, R_DOUBLE_OUT, a0, a1),
                fill: ringColor,
                class: 'board-path ring'
            }));
        }
        svg.appendChild(wedges);

        svg.appendChild(createSvg('circle', { cx: CX, cy: CY, r: R_OUTER_BULL, class: 'outer-bull' }));
        svg.appendChild(createSvg('circle', { cx: CX, cy: CY, r: R_INNER_BULL, class: 'inner-bull' }));

        const rings = [R_DOUBLE_OUT, R_DOUBLE_IN, R_TRIPLE_OUT, R_TRIPLE_IN, R_OUTER_BULL];
        for (const r of rings) {
            svg.appendChild(createSvg('circle', { cx: CX, cy: CY, r: r, class: 'wire' }));
        }

        const labels = createSvg('g', {});
        for (let i = 0; i < 20; i++) {
            const angle = ((-90 + i * 18) * Math.PI) / 180;
            const pos = polar(191, angle);
            const text = createSvg('text', {
                x: pos[0].toFixed(1),
                y: pos[1].toFixed(1),
                class: 'board-number',
                'text-anchor': 'middle',
                'dominant-baseline': 'central'
            });
            text.textContent = String(ORDER[i]);
            labels.appendChild(text);
        }
        svg.appendChild(labels);

        marksLayer = createSvg('g', { class: 'dart-marks', 'aria-hidden': 'true' });
        svg.appendChild(marksLayer);
    }

    function computeHit(x, y) {
        const dx = x - CX;
        const dy = y - CY;
        const r = Math.hypot(dx, dy);
        if (r > R_DOUBLE_OUT) return { score: 0, label: 'Miss' };
        if (r <= R_INNER_BULL) return { score: 50, label: 'Bullseye' };
        if (r <= R_OUTER_BULL) return { score: 25, label: 'Outer bull' };

        const deg = (Math.atan2(dy, dx) * 180) / Math.PI;
        const rel = (deg + 90 + 9 + 360) % 360;
        const idx = Math.floor(rel / 18) % 20;
        const num = ORDER[idx];

        if (r >= R_TRIPLE_IN && r <= R_TRIPLE_OUT) {
            return { score: num * 3, label: 'Triple ' + num };
        }
        if (r >= R_DOUBLE_IN) {
            return { score: num * 2, label: 'Double ' + num };
        }
        return { score: num, label: 'Single ' + num };
    }

    function addMark(x, y) {
        const g = createSvg('g', { class: 'dart-mark' });
        g.appendChild(createSvg('circle', { cx: x.toFixed(1), cy: y.toFixed(1), r: 6.5, class: 'dart-ring' }));
        g.appendChild(createSvg('circle', { cx: x.toFixed(1), cy: y.toFixed(1), r: 3.2, class: 'dart-dot' }));
        marksLayer.appendChild(g);
    }

    function svgPoint(event) {
        const ctm = svg.getScreenCTM();
        if (!ctm) return null;
        const pt = svg.createSVGPoint();
        pt.x = event.clientX;
        pt.y = event.clientY;
        return pt.matrixTransform(ctm.inverse());
    }

    // =========================================================
    // Game state
    // =========================================================
    const game = {
        round: 1,
        dartInRound: 0,
        total: 0,
        roundThrows: [],
        dartsThrown: 0,
        lastLabel: '—',
        over: false,
        advancing: false
    };
    let advanceTimer = null;

    function ratingTitle(score) {
        if (score >= 600) return 'Legendary darts!';
        if (score >= 420) return 'Superb throwing!';
        if (score >= 280) return 'Great game!';
        if (score >= 150) return 'Nice darts!';
        return 'Good try!';
    }

    function updateUI() {
        totalScoreEl.textContent = String(game.total);
        roundLabelEl.textContent = Math.min(game.round, ROUNDS) + ' / ' + ROUNDS;
        dartsLeftEl.textContent = String(game.over ? 0 : DARTS_PER_ROUND - game.dartInRound);
        lastDartEl.textContent = game.lastLabel;

        if (game.roundThrows.length === 0) {
            const empty = document.createElement('span');
            empty.className = 'throw-empty';
            empty.textContent = 'No darts thrown yet';
            throwListEl.replaceChildren(empty);
        } else {
            const frag = document.createDocumentFragment();
            for (const t of game.roundThrows) {
                const chip = document.createElement('span');
                chip.className = 'throw-chip' + (t.score === 0 ? ' miss' : '');
                chip.textContent = String(t.score);
                chip.title = t.label;
                frag.appendChild(chip);
            }
            throwListEl.replaceChildren(frag);
        }

        if (game.over) {
            boardCaptionEl.textContent = 'Game over. Press Play Again to throw again.';
        } else if (game.advancing) {
            boardCaptionEl.textContent = 'Round complete — next round coming up…';
        } else {
            boardCaptionEl.textContent = 'Aim and click to throw dart ' + (game.dartInRound + 1) + ' of ' + DARTS_PER_ROUND + '.';
        }
    }

    function resetGame() {
        if (advanceTimer) {
            clearTimeout(advanceTimer);
            advanceTimer = null;
        }
        game.round = 1;
        game.dartInRound = 0;
        game.total = 0;
        game.roundThrows = [];
        game.dartsThrown = 0;
        game.lastLabel = '—';
        game.over = false;
        game.advancing = false;
        marksLayer.replaceChildren();
        resultOverlay.classList.add('hidden');
        updateUI();
    }

    function finishGame() {
        game.over = true;
        game.advancing = false;
        const avg = game.dartsThrown ? (game.total / game.dartsThrown).toFixed(1) : '0.0';
        finalTitleEl.textContent = ratingTitle(game.total);
        finalScoreEl.textContent = String(game.total);
        finalNoteEl.textContent = game.dartsThrown + ' darts thrown · ' + avg + ' average per dart';
        resultOverlay.classList.remove('hidden');
        updateUI();
    }

    function throwDart(event) {
        if (game.over || game.advancing) return;
        const pt = svgPoint(event);
        if (!pt) return;

        const hit = computeHit(pt.x, pt.y);
        addMark(pt.x, pt.y);

        game.total += hit.score;
        game.dartsThrown += 1;
        game.dartInRound += 1;
        game.roundThrows.push({ score: hit.score, label: hit.label });
        game.lastLabel = hit.score > 0 ? hit.label + ' · ' + hit.score : 'Miss';
        updateUI();

        if (game.dartInRound >= DARTS_PER_ROUND) {
            game.advancing = true;
            const finished = game.round >= ROUNDS;
            updateUI();
            advanceTimer = setTimeout(() => {
                advanceTimer = null;
                if (finished) {
                    finishGame();
                } else {
                    game.round += 1;
                    game.dartInRound = 0;
                    game.roundThrows = [];
                    game.advancing = false;
                    marksLayer.replaceChildren();
                    updateUI();
                }
            }, 1100);
        }
    }

    svg.addEventListener('click', throwDart);
    resetBtn.addEventListener('click', resetGame);
    playAgainBtn.addEventListener('click', resetGame);

    buildBoard();
    resetGame();
})();
