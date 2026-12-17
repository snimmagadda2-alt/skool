(function () {
    'use strict';

    const SVG_NS = 'http://www.w3.org/2000/svg';
    const VIEW = 420;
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
    const BASE_TILT_X = 5;
    const BASE_TILT_Y = 0;

    const scene = document.getElementById('scene');
    const stage = document.getElementById('stage');
    const boardPlane = document.getElementById('board-plane');
    const dartLayer = document.getElementById('dart-layer');
    const aimRing = document.getElementById('aim-ring');
    const svg = document.getElementById('dartboard');
    const totalScoreEl = document.getElementById('total-score');
    const averageLabelEl = document.getElementById('average-label');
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

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    const parallaxOn = !reduceMotion && finePointer;

    let marksLayer = null;
    let perspectivePx = 1100;

    // =========================================================
    // 3D projection helpers
    // The board plane sits at z = 0 inside the stage. The stage is
    // rotated by rotateX(rx) rotateY(ry) around its center, and the
    // parent scene applies perspective with origin at its center.
    // pointerToBoard() inverts that projection exactly, so clicks
    // and the aim ring always match what is drawn on screen.
    // =========================================================
    const currentTilt = { rx: BASE_TILT_X, ry: BASE_TILT_Y };
    const targetTilt = { rx: BASE_TILT_X, ry: BASE_TILT_Y };

    function applyTilt() {
        stage.style.transform =
            'rotateX(' + currentTilt.rx.toFixed(3) + 'deg) rotateY(' + currentTilt.ry.toFixed(3) + 'deg)';
    }

    function readPerspective() {
        const value = parseFloat(window.getComputedStyle(scene).perspective);
        perspectivePx = Number.isFinite(value) && value > 0 ? value : 1100;
    }

    function clamp(v, min, max) {
        return v < min ? min : v > max ? max : v;
    }

    function pointerToBoard(clientX, clientY) {
        const rect = scene.getBoundingClientRect();
        if (!rect.width || !rect.height) return null;
        const sx = rect.width;
        const sy = rect.height;
        const dx = clientX - (rect.left + sx / 2);
        const dy = clientY - (rect.top + sy / 2);

        const rx = (currentTilt.rx * Math.PI) / 180;
        const ry = (currentTilt.ry * Math.PI) / 180;
        const sinX = Math.sin(rx);
        const cosX = Math.cos(rx);
        const tanX = Math.tan(rx);
        const cosY = Math.cos(ry);
        const tanY = Math.tan(ry);

        // Solve for the point (x, y, 0) on the board plane that projects
        // onto the screen offset (dx, dy).
        const a = dy - dx * tanY * sinX;
        const b = a * tanX - dx * tanY * cosX;
        const denom = perspectivePx + b;
        if (Math.abs(denom) < 1e-6) return null;
        const t = perspectivePx / denom;
        if (!Number.isFinite(t) || t <= 0) return null;

        const lx = (dx * t) / cosY;
        const ly = (t * a) / cosX;
        const u = ((lx + sx / 2) / sx) * VIEW;
        const v = ((ly + sy / 2) / sy) * VIEW;
        return {
            x: u,
            y: v,
            inside: u >= 0 && u <= VIEW && v >= 0 && v <= VIEW
        };
    }

    // =========================================================
    // Board drawing
    // =========================================================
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

    // =========================================================
    // 3D darts
    // Each dart is positioned at the landing point on the board plane.
    // Its rig is rotated so the tip sits on the board and the barrel
    // and flights stick out toward the viewer (+Z).
    // =========================================================
    function createDartElement(x, y, dartIdx) {
        const dart = document.createElement('div');
        dart.className = 'dart3d v' + (dartIdx % 3);
        dart.style.left = (x / VIEW * 100).toFixed(3) + '%';
        dart.style.top = (y / VIEW * 100).toFixed(3) + '%';
        dart.style.setProperty('--spin', ((Math.random() * 2 - 1) * 42).toFixed(1) + 'deg');
        dart.style.setProperty('--lean-x', ((Math.random() * 2 - 1) * 3.5).toFixed(1) + 'deg');
        dart.style.setProperty('--lean-y', ((Math.random() * 2 - 1) * 3.5).toFixed(1) + 'deg');

        const pivot = document.createElement('div');
        pivot.className = 'dart-pivot';
        const rig = document.createElement('div');
        rig.className = 'dart-rig';
        for (const part of ['dart-tip', 'dart-shaft', 'dart-barrel', 'dart-flight f-a', 'dart-flight f-b']) {
            const el = document.createElement('span');
            el.className = part;
            rig.appendChild(el);
        }
        pivot.appendChild(rig);
        dart.appendChild(pivot);
        return dart;
    }

    function shakeBoard() {
        if (reduceMotion) return;
        boardPlane.classList.remove('is-hit');
        // Force a reflow so the animation restarts on every dart.
        void boardPlane.offsetWidth;
        boardPlane.classList.add('is-hit');
    }

    function landDart(x, y, dartIdx) {
        const dart = createDartElement(x, y, dartIdx);
        dartLayer.appendChild(dart);
        hideAimRing();

        if (reduceMotion) return;

        game.flying = true;
        dart.classList.add('flying');
        let settled = false;
        const settle = () => {
            if (settled) return;
            settled = true;
            if (!dart.isConnected) return;
            game.flying = false;
            shakeBoard();
        };
        dart.addEventListener('animationend', settle, { once: true });
        setTimeout(settle, 460);
    }

    boardPlane.addEventListener('animationend', (event) => {
        if (event.target === boardPlane) boardPlane.classList.remove('is-hit');
    });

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
        advancing: false,
        flying: false
    };
    let advanceTimer = null;
    let lastAimText = '';

    function ratingTitle(score) {
        if (score >= 600) return 'Legendary darts!';
        if (score >= 420) return 'Superb throwing!';
        if (score >= 280) return 'Great game!';
        if (score >= 150) return 'Nice darts!';
        return 'Good try!';
    }

    function updateUI() {
        totalScoreEl.textContent = String(game.total);
        const avg = game.dartsThrown ? (game.total / game.dartsThrown).toFixed(1) : '0.0';
        averageLabelEl.textContent = avg + ' average per dart';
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
            boardCaptionEl.textContent = 'Click or tap the board to throw dart ' + (game.dartInRound + 1) + ' of ' + DARTS_PER_ROUND + '.';
        }
        lastAimText = '';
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
        game.flying = false;
        marksLayer.replaceChildren();
        dartLayer.replaceChildren();
        resultOverlay.classList.add('hidden');
        hideAimRing();
        updateUI();
    }

    function finishGame() {
        game.over = true;
        game.advancing = false;
        game.flying = false;
        const avg = game.dartsThrown ? (game.total / game.dartsThrown).toFixed(1) : '0.0';
        finalTitleEl.textContent = ratingTitle(game.total);
        finalScoreEl.textContent = String(game.total);
        finalNoteEl.textContent = game.dartsThrown + ' darts thrown · ' + avg + ' average per dart';
        resultOverlay.classList.remove('hidden');
        updateUI();
    }

    function throwDart(event) {
        if (game.over || game.advancing || game.flying) return;
        const pt = pointerToBoard(event.clientX, event.clientY);
        if (!pt || !pt.inside) return;

        const hit = computeHit(pt.x, pt.y);
        const dartIdx = game.dartInRound;
        addMark(pt.x, pt.y);
        landDart(pt.x, pt.y, dartIdx);

        game.total += hit.score;
        game.dartsThrown += 1;
        game.dartInRound += 1;
        game.roundThrows.push({ score: hit.score, label: hit.label });
        game.lastLabel = hit.score > 0 ? hit.label + ' · ' + hit.score : 'Miss';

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
                    game.flying = false;
                    marksLayer.replaceChildren();
                    dartLayer.replaceChildren();
                    updateUI();
                }
            }, 1200);
        } else {
            updateUI();
        }
    }

    // =========================================================
    // Aiming and parallax
    // =========================================================
    function hideAimRing() {
        aimRing.classList.remove('visible', 'miss');
        lastAimText = '';
    }

    function updateAim(event) {
        const pt = pointerToBoard(event.clientX, event.clientY);
        if (!pt || !pt.inside) {
            if (aimRing.classList.contains('visible')) {
                hideAimRing();
                updateUI();
            }
            return;
        }
        const hit = computeHit(pt.x, pt.y);
        aimRing.style.left = (pt.x / VIEW * 100).toFixed(3) + '%';
        aimRing.style.top = (pt.y / VIEW * 100).toFixed(3) + '%';
        aimRing.classList.add('visible');
        aimRing.classList.toggle('miss', hit.score === 0);

        const aimText = 'Aim: ' + hit.label + (hit.score > 0 ? ' · ' + hit.score : '');
        if (aimText !== lastAimText) {
            lastAimText = aimText;
            boardCaptionEl.textContent = aimText;
        }
    }

    scene.addEventListener('pointermove', (event) => {
        if (parallaxOn && event.pointerType !== 'touch') {
            const rect = scene.getBoundingClientRect();
            if (rect.width && rect.height) {
                const nx = clamp(((event.clientX - rect.left) / rect.width) * 2 - 1, -1, 1);
                const ny = clamp(((event.clientY - rect.top) / rect.height) * 2 - 1, -1, 1);
                targetTilt.rx = BASE_TILT_X + ny * 4;
                targetTilt.ry = nx * 8;
            }
        }
        if (!game.over && !game.advancing && !game.flying) updateAim(event);
    });

    scene.addEventListener('pointerleave', () => {
        targetTilt.rx = BASE_TILT_X;
        targetTilt.ry = BASE_TILT_Y;
        hideAimRing();
        if (!game.over && !game.advancing) updateUI();
    });

    function parallaxLoop() {
        const drx = targetTilt.rx - currentTilt.rx;
        const dry = targetTilt.ry - currentTilt.ry;
        if (Math.abs(drx) > 0.002 || Math.abs(dry) > 0.002) {
            currentTilt.rx += drx * 0.1;
            currentTilt.ry += dry * 0.1;
            applyTilt();
        }
        window.requestAnimationFrame(parallaxLoop);
    }

    window.addEventListener('resize', () => {
        readPerspective();
    });

    scene.addEventListener('click', throwDart);
    resetBtn.addEventListener('click', resetGame);
    playAgainBtn.addEventListener('click', resetGame);

    readPerspective();
    applyTilt();
    if (parallaxOn) window.requestAnimationFrame(parallaxLoop);
    buildBoard();
    resetGame();
})();
