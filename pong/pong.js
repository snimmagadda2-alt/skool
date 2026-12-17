(function () {
    'use strict';

    const canvas = document.getElementById('court');
    const ctx = canvas.getContext('2d');
    const W = 900;
    const H = 580;

    // 1. Easy, 2. Medium, 3. Hard, 4. Insane, 5. Masters
    const DIFFICULTIES = [
        { name: 'Easy', aiSpeed: 300, error: 80, reaction: 0.34, ballSpeed: 310, speedUp: 1.035, maxSpeed: 620 },
        { name: 'Medium', aiSpeed: 395, error: 50, reaction: 0.22, ballSpeed: 340, speedUp: 1.04, maxSpeed: 680 },
        { name: 'Hard', aiSpeed: 505, error: 28, reaction: 0.13, ballSpeed: 370, speedUp: 1.045, maxSpeed: 740 },
        { name: 'Insane', aiSpeed: 640, error: 14, reaction: 0.06, ballSpeed: 400, speedUp: 1.05, maxSpeed: 800 },
        { name: 'Masters', aiSpeed: 860, error: 3, reaction: 0.02, ballSpeed: 440, speedUp: 1.055, maxSpeed: 880 }
    ];

    const WIN_SCORE = 7;
    const PADDLE = { w: 14, h: 92, margin: 30 };
    const BALL_R = 9;
    const MAX_BOUNCE_ANGLE = Math.PI / 3;

    const youScoreEl = document.getElementById('you-score');
    const botScoreEl = document.getElementById('bot-score');
    const difficultyLabel = document.getElementById('difficulty-label');
    const menuOverlay = document.getElementById('menu-overlay');
    const resultOverlay = document.getElementById('result-overlay');
    const resultEyebrow = document.getElementById('result-eyebrow');
    const resultTitle = document.getElementById('result-title');
    const resultScore = document.getElementById('result-score');
    const difficultyList = document.getElementById('difficulty-list');
    const againBtn = document.getElementById('again-btn');
    const changeDiffBtn = document.getElementById('change-diff-btn');

    const state = {
        running: false,
        level: 0,
        difficulty: null,
        playerY: H / 2,
        playerTarget: H / 2,
        botY: H / 2,
        keys: { up: false, down: false },
        playerScore: 0,
        botScore: 0,
        serving: false,
        serveTimer: 0,
        serveDir: 1,
        aiTimer: 0,
        aiError: 0,
        aiDir: 0,
        hitFlash: { player: 0, bot: 0 },
        ball: { x: W / 2, y: H / 2, vx: 0, vy: 0, speed: 0, trail: [] }
    };

    function clamp(v, min, max) {
        return v < min ? min : v > max ? max : v;
    }

    function updateScores() {
        youScoreEl.textContent = String(state.playerScore);
        botScoreEl.textContent = String(state.botScore);
    }

    function centerBall() {
        const b = state.ball;
        b.x = W / 2;
        b.y = H / 2;
        b.vx = 0;
        b.vy = 0;
        b.trail = [];
    }

    function prepareServe(dir) {
        state.serving = true;
        state.serveTimer = 0.95;
        state.serveDir = dir;
        state.aiTimer = 0;
        state.aiDir = 0;
        state.aiError = 0;
        centerBall();
    }

    function launchServe() {
        const d = state.difficulty;
        const b = state.ball;
        const speed = d.ballSpeed;
        const angle = Math.random() * 0.7 - 0.35;
        b.speed = speed;
        b.vx = Math.cos(angle) * speed * state.serveDir;
        b.vy = Math.sin(angle) * speed;
        state.serving = false;
    }

    function predictBallY() {
        const b = state.ball;
        const targetX = W - PADDLE.margin - PADDLE.w - BALL_R;
        if (b.vx <= 0) return b.y;
        const t = (targetX - b.x) / b.vx;
        let y = b.y + b.vy * t;
        const minY = BALL_R;
        const maxY = H - BALL_R;
        const span = maxY - minY;
        y -= minY;
        const period = span * 2;
        y = ((y % period) + period) % period;
        if (y > span) y = period - y;
        return y + minY;
    }

    function bounceOffPaddle(paddleCenterY, dir) {
        const b = state.ball;
        const d = state.difficulty;
        const rel = clamp((b.y - paddleCenterY) / (PADDLE.h / 2), -1, 1);
        const angle = rel * MAX_BOUNCE_ANGLE;
        const newSpeed = Math.min(b.speed * d.speedUp + 8, d.maxSpeed);
        b.speed = newSpeed;
        b.vx = dir * Math.cos(angle) * newSpeed;
        b.vy = Math.sin(angle) * newSpeed;
        if (dir === 1) state.hitFlash.player = 1;
        else state.hitFlash.bot = 1;
    }

    function onPoint(playerScored) {
        updateScores();
        if (state.playerScore >= WIN_SCORE || state.botScore >= WIN_SCORE) {
            endGame();
            return;
        }
        prepareServe(playerScored ? 1 : -1);
    }

    function endGame() {
        state.running = false;
        state.serving = false;
        const won = state.playerScore > state.botScore;
        resultEyebrow.textContent = 'Difficulty: ' + state.difficulty.name;
        resultTitle.textContent = won ? 'You win!' : 'The bot wins!';
        resultScore.textContent = state.playerScore + ' : ' + state.botScore;
        resultOverlay.classList.remove('hidden');
    }

    function startGame(level) {
        state.level = level;
        state.difficulty = DIFFICULTIES[level];
        state.playerScore = 0;
        state.botScore = 0;
        state.playerY = H / 2;
        state.playerTarget = H / 2;
        state.botY = H / 2;
        state.keys.up = false;
        state.keys.down = false;
        state.hitFlash.player = 0;
        state.hitFlash.bot = 0;
        state.running = true;
        menuOverlay.classList.add('hidden');
        resultOverlay.classList.add('hidden');
        difficultyLabel.textContent = 'Difficulty ' + (level + 1) + ' · ' + state.difficulty.name;
        updateScores();
        prepareServe(Math.random() < 0.5 ? 1 : -1);
        lastTime = performance.now();
    }

    function openMenu() {
        state.running = false;
        state.serving = false;
        state.playerScore = 0;
        state.botScore = 0;
        state.difficulty = null;
        state.playerY = H / 2;
        state.playerTarget = H / 2;
        state.botY = H / 2;
        centerBall();
        updateScores();
        resultOverlay.classList.add('hidden');
        menuOverlay.classList.remove('hidden');
        difficultyLabel.textContent = 'Choose a difficulty';
    }

    function update(dt) {
        const d = state.difficulty;
        const b = state.ball;

        // ---- Player paddle ----
        if (state.keys.up) {
            state.playerTarget -= 680 * dt;
            state.playerY -= 680 * dt;
        }
        if (state.keys.down) {
            state.playerTarget += 680 * dt;
            state.playerY += 680 * dt;
        }
        state.playerTarget = clamp(state.playerTarget, PADDLE.h / 2 + 6, H - PADDLE.h / 2 - 6);
        state.playerY = clamp(state.playerY, PADDLE.h / 2 + 6, H - PADDLE.h / 2 - 6);
        const pDiff = state.playerTarget - state.playerY;
        const pStep = 1400 * dt;
        if (Math.abs(pDiff) <= pStep) state.playerY = state.playerTarget;
        else state.playerY += Math.sign(pDiff) * pStep;

        // ---- Bot paddle ----
        if (b.vx > 0 && !state.serving) {
            if (state.aiDir !== 1) {
                state.aiDir = 1;
                state.aiTimer = d.reaction;
                state.aiError = (Math.random() * 2 - 1) * d.error;
            }
            if (state.aiTimer > 0) state.aiTimer = Math.max(0, state.aiTimer - dt);
        } else if (b.vx < 0) {
            state.aiDir = -1;
        }

        let botTarget;
        if (state.serving) {
            botTarget = H / 2;
        } else if (b.vx > 0 && state.aiTimer <= 0) {
            botTarget = predictBallY() + state.aiError;
        } else if (b.vx > 0) {
            botTarget = state.botY;
        } else {
            botTarget = H / 2 + Math.sin(performance.now() / 900) * 50;
        }
        botTarget = clamp(botTarget, PADDLE.h / 2 + 6, H - PADDLE.h / 2 - 6);
        const botDiff = botTarget - state.botY;
        const botStep = d.aiSpeed * dt;
        if (Math.abs(botDiff) <= botStep) state.botY = botTarget;
        else state.botY += Math.sign(botDiff) * botStep;
        state.botY = clamp(state.botY, PADDLE.h / 2 + 6, H - PADDLE.h / 2 - 6);

        state.hitFlash.player = Math.max(0, state.hitFlash.player - dt * 3.4);
        state.hitFlash.bot = Math.max(0, state.hitFlash.bot - dt * 3.4);

        // ---- Serve countdown ----
        if (state.serving) {
            state.serveTimer -= dt;
            if (state.serveTimer <= 0) launchServe();
            return;
        }

        // ---- Ball movement ----
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        b.trail.push({ x: b.x, y: b.y });
        if (b.trail.length > 14) b.trail.shift();

        if (b.y - BALL_R < 0) {
            b.y = BALL_R;
            b.vy = Math.abs(b.vy);
        } else if (b.y + BALL_R > H) {
            b.y = H - BALL_R;
            b.vy = -Math.abs(b.vy);
        }

        // Player paddle (left)
        const playerX = PADDLE.margin;
        const pTop = state.playerY - PADDLE.h / 2;
        const pBottom = state.playerY + PADDLE.h / 2;
        if (b.vx < 0 && b.x - BALL_R <= playerX + PADDLE.w && b.x + BALL_R >= playerX &&
            b.y + BALL_R >= pTop && b.y - BALL_R <= pBottom) {
            b.x = playerX + PADDLE.w + BALL_R;
            bounceOffPaddle(state.playerY, 1);
        }

        // Bot paddle (right)
        const botX = W - PADDLE.margin - PADDLE.w;
        const bTop = state.botY - PADDLE.h / 2;
        const bBottom = state.botY + PADDLE.h / 2;
        if (b.vx > 0 && b.x + BALL_R >= botX && b.x - BALL_R <= botX + PADDLE.w &&
            b.y + BALL_R >= bTop && b.y - BALL_R <= bBottom) {
            b.x = botX - BALL_R;
            bounceOffPaddle(state.botY, -1);
        }

        // ---- Scoring ----
        if (b.x + BALL_R < 0) {
            state.botScore += 1;
            onPoint(false);
        } else if (b.x - BALL_R > W) {
            state.playerScore += 1;
            onPoint(true);
        }
    }

    // =========================================================
    // Rendering
    // =========================================================
    function roundRectPath(c, x, y, w, h, r) {
        c.beginPath();
        c.moveTo(x + r, y);
        c.arcTo(x + w, y, x + w, y + h, r);
        c.arcTo(x + w, y + h, x, y + h, r);
        c.arcTo(x, y + h, x, y, r);
        c.arcTo(x, y, x + w, y, r);
        c.closePath();
    }

    function drawPaddle(x, centerY, color, dark, flash) {
        const y = centerY - PADDLE.h / 2;
        const r = PADDLE.w / 2;
        ctx.save();
        ctx.shadowColor = color;
        ctx.shadowBlur = 16 + flash * 26;
        const g = ctx.createLinearGradient(x, 0, x + PADDLE.w, 0);
        g.addColorStop(0, color);
        g.addColorStop(1, dark);
        ctx.fillStyle = g;
        roundRectPath(ctx, x, y, PADDLE.w, PADDLE.h, r);
        ctx.fill();
        ctx.restore();
        if (flash > 0.01) {
            ctx.save();
            ctx.globalAlpha = flash * 0.75;
            ctx.fillStyle = '#ffffff';
            roundRectPath(ctx, x, y, PADDLE.w, PADDLE.h, r);
            ctx.fill();
            ctx.restore();
        }
    }

    function resizeCanvas() {
        const rect = canvas.getBoundingClientRect();
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const w = Math.max(1, Math.round(rect.width * dpr));
        const h = Math.max(1, Math.round(rect.height * dpr));
        if (canvas.width !== w || canvas.height !== h) {
            canvas.width = w;
            canvas.height = h;
        }
    }

    function draw() {
        const sx = canvas.width / W;
        const sy = canvas.height / H;
        ctx.setTransform(sx, 0, 0, sy, 0, 0);
        ctx.clearRect(0, 0, W, H);

        // Background
        const bg = ctx.createLinearGradient(0, 0, 0, H);
        bg.addColorStop(0, '#071430');
        bg.addColorStop(0.5, '#0a1c44');
        bg.addColorStop(1, '#050d24');
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, W, H);

        // Side glows
        let glow = ctx.createRadialGradient(0, H / 2, 20, 0, H / 2, 420);
        glow.addColorStop(0, 'rgba(56, 189, 248, 0.22)');
        glow.addColorStop(1, 'rgba(56, 189, 248, 0)');
        ctx.fillStyle = glow;
        ctx.fillRect(0, 0, W, H);
        glow = ctx.createRadialGradient(W, H / 2, 20, W, H / 2, 420);
        glow.addColorStop(0, 'rgba(192, 100, 255, 0.2)');
        glow.addColorStop(1, 'rgba(192, 100, 255, 0)');
        ctx.fillStyle = glow;
        ctx.fillRect(0, 0, W, H);

        // Center net
        ctx.save();
        ctx.strokeStyle = 'rgba(120, 200, 255, 0.32)';
        ctx.lineWidth = 3;
        ctx.setLineDash([12, 16]);
        ctx.beginPath();
        ctx.moveTo(W / 2, 18);
        ctx.lineTo(W / 2, H - 18);
        ctx.stroke();
        ctx.restore();

        // Center circle
        ctx.strokeStyle = 'rgba(120, 200, 255, 0.18)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(W / 2, H / 2, 70, 0, Math.PI * 2);
        ctx.stroke();

        // Inner frame
        ctx.strokeStyle = 'rgba(90, 190, 255, 0.24)';
        ctx.lineWidth = 2;
        ctx.strokeRect(1, 1, W - 2, H - 2);

        // Paddles
        drawPaddle(PADDLE.margin, state.playerY, '#4cd7ff', '#0a5bd6', state.hitFlash.player);
        drawPaddle(W - PADDLE.margin - PADDLE.w, state.botY, '#d07bff', '#6a1fb8', state.hitFlash.bot);

        // Ball trail
        const b = state.ball;
        if (b.trail.length > 1 && state.running && !state.serving) {
            for (let i = 0; i < b.trail.length; i++) {
                const t = b.trail[i];
                const k = i / b.trail.length;
                ctx.beginPath();
                ctx.fillStyle = 'rgba(110, 226, 255, ' + (0.04 + k * 0.22) + ')';
                ctx.arc(t.x, t.y, BALL_R * (0.35 + k * 0.65), 0, Math.PI * 2);
                ctx.fill();
            }
        }

        // Ball
        let radius = BALL_R;
        if (state.serving && state.running) {
            radius = BALL_R * (1 + Math.sin(performance.now() / 120) * 0.18);
        }
        ctx.save();
        ctx.shadowColor = '#38e8ff';
        ctx.shadowBlur = 22;
        ctx.fillStyle = '#eafcff';
        ctx.beginPath();
        ctx.arc(b.x, b.y, radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        ctx.fillStyle = 'rgba(56, 189, 248, 0.85)';
        ctx.beginPath();
        ctx.arc(b.x, b.y, radius * 0.45, 0, Math.PI * 2);
        ctx.fill();
    }

    // =========================================================
    // Input and loop
    // =========================================================
    function pointerY(event) {
        const rect = canvas.getBoundingClientRect();
        return ((event.clientY - rect.top) / rect.height) * H;
    }

    canvas.addEventListener('pointermove', (event) => {
        state.playerTarget = pointerY(event);
    });
    canvas.addEventListener('pointerdown', (event) => {
        state.playerTarget = pointerY(event);
    });

    const KEY_MAP = { ArrowUp: 'up', w: 'up', W: 'up', ArrowDown: 'down', s: 'down', S: 'down' };
    window.addEventListener('keydown', (event) => {
        const dir = KEY_MAP[event.key];
        if (!dir) return;
        if (state.running) event.preventDefault();
        state.keys[dir] = true;
    });
    window.addEventListener('keyup', (event) => {
        const dir = KEY_MAP[event.key];
        if (!dir) return;
        state.keys[dir] = false;
    });

    difficultyList.querySelectorAll('.difficulty-btn').forEach((btn) => {
        btn.addEventListener('click', () => startGame(Number(btn.dataset.level)));
    });

    againBtn.addEventListener('click', () => startGame(state.level));

    changeDiffBtn.addEventListener('click', openMenu);

    let lastTime = performance.now();
    function frame(now) {
        const dt = Math.min((now - lastTime) / 1000, 0.033);
        lastTime = now;
        resizeCanvas();
        if (state.running) update(dt);
        draw();
        requestAnimationFrame(frame);
    }

    resizeCanvas();
    requestAnimationFrame(frame);
})();
