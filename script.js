/* ============================================================
   script.js — 弹球翻倍 · 多图轮换 + 速度渐进
   ============================================================ */

// ===================== 配置 =====================

/**
 * 小球图片数量
 * 对应文件：ball1.png, ball2.png, ..., ballN.png
 * 你有多少张图就改成多少
 */
const BALL_IMAGE_COUNT = 5;

/** 背景音乐文件列表（可无限扩展） */
const BGM_FILES = ['bgm1.mp3', 'bgm2.mp3', 'bgm3.mp3'];

/** 碰墙音效文件 */
const WALL_HIT_FILE = 'bounce.mp3';

/** "网站开发者"按钮跳转链接 */
const DEV_URL = 'https://github.com/preserve2024';

/** 小球尺寸（正方形边长，像素） */
const BALL_SIZE = 36;

/** 初始速度范围（较慢起步） */
const SPEED_MIN = 1.5;
const SPEED_MAX = 3.0;

/** 每次碰墙速度增量（微调，不会疯快） */
const SPEED_INCREMENT = 0.15;

/** 速度上限 */
const MAX_SPEED = 5.0;

/** 碰墙音效池大小 */
const SFX_POOL_SIZE = 8;

// ===================== DOM 元素 =====================

const canvasWrap = document.getElementById('canvasWrap');
const canvas = document.getElementById('mainCanvas');
const ctx = canvas.getContext('2d');

const clickHint = document.getElementById('clickHint');
const ballCountEl = document.getElementById('ballCount');
const modalOverlay = document.getElementById('modalOverlay');
const btnDeveloper = document.getElementById('btnDeveloper');
const btnContact = document.getElementById('btnContact');
const modalClose = document.getElementById('modalClose');

// ===================== 状态 =====================

/** @type {Ball[]} */
let balls = [];
let animationId = null;
let canvasW = 0;
let canvasH = 0;

// 图片池
/** @type {HTMLImageElement[]} */
let ballImages = [];
let imagesReady = 0;

// 音频
let bgmAudio = null;
let bgmIndex = 0;
let bgmStarted = false;
let sfxPool = [];
let sfxPoolIndex = 0;

// 弹窗
let isModalOpen = false;

// ===================== Ball 类 =====================

class Ball {
    /**
     * @param {number} x
     * @param {number} y
     * @param {number} vx
     * @param {number} vy
     * @param {number} imgIndex  当前使用的图片索引
     */
    constructor(x, y, vx, vy, imgIndex) {
        this.x = x;
        this.y = y;
        this.vx = vx;
        this.vy = vy;
        this.size = BALL_SIZE;

        // 图片索引：未指定则随机选一张
        this.imgIndex = (imgIndex !== undefined)
            ? imgIndex % BALL_IMAGE_COUNT
            : Math.floor(Math.random() * BALL_IMAGE_COUNT);
    }

    /** 将当前图片切换到下一张（循环） */
    cycleImage() {
        this.imgIndex = (this.imgIndex + 1) % BALL_IMAGE_COUNT;
    }

    /** 速度微增（不超过上限） */
    increaseSpeed() {
        const cur = Math.sqrt(this.vx * this.vx + this.vy * this.vy);
        if (cur >= MAX_SPEED) return;            // 已达上限，不增
        let next = cur + SPEED_INCREMENT;
        if (next > MAX_SPEED) next = MAX_SPEED;
        const factor = next / cur;
        this.vx *= factor;
        this.vy *= factor;
    }

    update() {
        this.x += this.vx;
        this.y += this.vy;
    }

    /** 检查墙壁碰撞，返回 'none' | 'side' | 'tb' */
    checkWalls() {
        let hit = 'none';

        // ── 左右墙：触发翻倍 ──
        if (this.x <= 0) {
            this.x = 0;
            this.vx = Math.abs(this.vx);
            hit = 'side';
        } else if (this.x + this.size >= canvasW) {
            this.x = canvasW - this.size;
            this.vx = -Math.abs(this.vx);
            hit = 'side';
        }

        // ── 上下墙：普通反弹 ──
        if (this.y <= 0) {
            this.y = 0;
            this.vy = Math.abs(this.vy);
            if (hit === 'none') hit = 'tb';
        } else if (this.y + this.size >= canvasH) {
            this.y = canvasH - this.size;
            this.vy = -Math.abs(this.vy);
            if (hit === 'none') hit = 'tb';
        }

        return hit;
    }

    /** 绘制 */
    draw(ctx) {
        const img = ballImages[this.imgIndex];

        if (img && img.complete && img.naturalWidth > 0) {
            // ── 使用图片 ──
            ctx.drawImage(img, this.x, this.y, this.size, this.size);

            // 轻微发光边框
            ctx.strokeStyle = 'rgba(255,255,255,0.35)';
            ctx.lineWidth = 1.2;
            ctx.strokeRect(this.x + 0.5, this.y + 0.5, this.size - 1, this.size - 1);
        } else {
            // ── 回退：渐变色方块 ──
            const hues = [
                '#00e5ff', '#2979ff', '#651fff',
                '#ff4081', '#ff6d00', '#00e676',
                '#ffea00', '#d500f9',
            ];
            const c = hues[this.imgIndex % hues.length];
            const grad = ctx.createLinearGradient(this.x, this.y, this.x + this.size, this.y + this.size);
            grad.addColorStop(0, c);
            grad.addColorStop(1, '#1a1a2e');
            ctx.fillStyle = grad;
            ctx.shadowColor = c;
            ctx.shadowBlur = 12;
            ctx.fillRect(this.x, this.y, this.size, this.size);
            ctx.shadowBlur = 0;

            ctx.strokeStyle = 'rgba(255,255,255,0.5)';
            ctx.lineWidth = 1.5;
            ctx.strokeRect(this.x + 0.5, this.y + 0.5, this.size - 1, this.size - 1);
        }
    }
}

// ===================== 工厂函数 =====================

function randomSpeed() {
    const speed = SPEED_MIN + Math.random() * (SPEED_MAX - SPEED_MIN);
    const angle = Math.random() * Math.PI * 2;
    let vx = Math.cos(angle) * speed;
    let vy = Math.sin(angle) * speed;
    // 保证至少有些水平分量（才能碰到左右墙）
    if (Math.abs(vx) < 0.8) {
        vx = (vx >= 0 ? 1 : -1) * 0.8;
    }
    return { vx, vy };
}

function createBall(x, y, imgIndex) {
    const { vx, vy } = randomSpeed();
    const cx = Math.max(BALL_SIZE / 2, Math.min(x, canvasW - BALL_SIZE / 2));
    const cy = Math.max(BALL_SIZE / 2, Math.min(y, canvasH - BALL_SIZE / 2));
    return new Ball(cx - BALL_SIZE / 2, cy - BALL_SIZE / 2, vx, vy, imgIndex);
}

function spawnBallAt(x, y) {
    balls.push(createBall(x, y));
    updateBallCount();
    hideHint();
    ensureBGMStarted();
}

// ===================== 翻倍逻辑（核心） =====================

/**
 * 碰左右墙 → 小球翻倍
 * - 切换图片
 * - 速度微增
 * - 生成 2 个新球，方向略不同
 */
function doubleBall(ball) {
    const cx = ball.x + ball.size / 2;
    const cy = ball.y + ball.size / 2;

    // 计算当前速率 & 新速率
    const curSpeed = Math.sqrt(ball.vx * ball.vx + ball.vy * ball.vy);
    let newSpeed = Math.min(curSpeed + SPEED_INCREMENT, MAX_SPEED);
    const factor = newSpeed / Math.max(curSpeed, 0.001);

    const baseVx = ball.vx * factor;
    const baseVy = ball.vy * factor;

    // 切换到下一张图片
    const nextImg = (ball.imgIndex + 1) % BALL_IMAGE_COUNT;

    // 生成两个新球：一个同向、一个反向（带微小角度偏移）
    const offset = 0.15;
    const b1 = new Ball(
        cx - BALL_SIZE / 2, cy - BALL_SIZE / 2,
        baseVx + offset, baseVy + offset,
        nextImg
    );
    const b2 = new Ball(
        cx - BALL_SIZE / 2, cy - BALL_SIZE / 2,
        -(baseVx - offset), -(baseVy - offset),
        nextImg
    );

    balls.push(b1, b2);
    playWallHitSFX();
}

// ===================== 音频系统 =====================

function ensureBGMStarted() {
    if (bgmStarted) return;
    bgmStarted = true;
    playNextBGM();
}

function playNextBGM() {
    if (BGM_FILES.length === 0) return;
    if (bgmAudio) {
        bgmAudio.pause();
        bgmAudio.removeEventListener('ended', onBGMEnded);
        bgmAudio = null;
    }
    const src = BGM_FILES[bgmIndex];
    bgmAudio = new Audio(src);
    bgmAudio.volume = 0.35;
    bgmAudio.addEventListener('ended', onBGMEnded);
    bgmAudio.play().catch(() => {});
    bgmIndex = (bgmIndex + 1) % BGM_FILES.length;
}

function onBGMEnded() {
    playNextBGM();
}

function initSFXPool() {
    sfxPool = [];
    for (let i = 0; i < SFX_POOL_SIZE; i++) {
        const a = new Audio(WALL_HIT_FILE);
        a.volume = 0.65;
        sfxPool.push(a);
    }
}

function playWallHitSFX() {
    if (sfxPool.length === 0) return;
    const a = sfxPool[sfxPoolIndex];
    a.currentTime = 0;
    a.play().catch(() => {});
    sfxPoolIndex = (sfxPoolIndex + 1) % sfxPool.length;
}

// ===================== 图片预加载 =====================

function loadBallImages() {
    for (let i = 1; i <= BALL_IMAGE_COUNT; i++) {
        const img = new Image();
        img.onload = () => {
            imagesReady++;
            console.log(`✅ 加载成功 (${imagesReady}/${BALL_IMAGE_COUNT}): ball${i}.png`);
        };
        img.onerror = () => {
            imagesReady++;
            console.warn(`⚠️  未找到 ball${i}.png，将用程序方块代替`);
        };
        img.src = `ball${i}.png`;
        ballImages.push(img);
    }
}

// ===================== Canvas 尺寸适配 =====================

function resizeCanvas() {
    const rect = canvasWrap.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    const w = rect.width;
    const h = rect.height;
    if (canvasW === w && canvasH === h) return;
    canvasW = w;
    canvasH = h;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    canvas.style.width = w + 'px';
    canvas.style.height = h + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

// ===================== 主循环 =====================

function gameLoop() {
    if (isModalOpen) {
        animationId = requestAnimationFrame(gameLoop);
        drawAll();
        return;
    }

    resizeCanvas();

    // ---- 物理更新 ----
    const toDouble = [];

    for (const ball of balls) {
        ball.update();
        const hit = ball.checkWalls();

        if (hit === 'side') {
            // 左右墙 → 放入翻倍队列
            toDouble.push(ball);
        } else if (hit === 'tb') {
            // 上下墙 → 切图 + 加速 + 音效
            ball.cycleImage();
            ball.increaseSpeed();
            playWallHitSFX();
        }
    }

    // ---- 翻倍处理 ----
    if (toDouble.length > 0) {
        const removeSet = new Set(toDouble);
        for (const ball of toDouble) {
            doubleBall(ball);
        }
        balls = balls.filter(b => !removeSet.has(b));
        updateBallCount();
    }

    // ---- 渲染 ----
    drawAll();

    animationId = requestAnimationFrame(gameLoop);
}

function drawAll() {
    ctx.clearRect(0, 0, canvasW, canvasH);

    // 网格背景
    ctx.strokeStyle = 'rgba(255,255,255,0.02)';
    ctx.lineWidth = 0.5;
    const gs = 50;
    for (let x = gs; x < canvasW; x += gs) {
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, canvasH); ctx.stroke();
    }
    for (let y = gs; y < canvasH; y += gs) {
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(canvasW, y); ctx.stroke();
    }

    // 小球
    for (const ball of balls) {
        ball.draw(ctx);
    }
}

// ===================== UI 辅助 =====================

function updateBallCount() {
    ballCountEl.textContent = balls.length;
    if (balls.length === 0) clickHint.classList.remove('hidden');
}

function hideHint() {
    clickHint.classList.add('hidden');
}

// ===================== 弹窗 =====================

function openContactModal() {
    balls = [];
    updateBallCount();
    isModalOpen = true;
    modalOverlay.classList.add('active');
}

function closeContactModal() {
    isModalOpen = false;
    modalOverlay.classList.remove('active');
    clickHint.classList.remove('hidden');
}

// ===================== 事件 =====================

canvas.addEventListener('click', (e) => {
    if (isModalOpen) return;
    const rect = canvas.getBoundingClientRect();
    spawnBallAt(e.clientX - rect.left, e.clientY - rect.top);
});

canvas.addEventListener('touchstart', (e) => {
    if (isModalOpen) return;
    e.preventDefault();
    const rect = canvas.getBoundingClientRect();
    const t = e.touches[0];
    spawnBallAt(t.clientX - rect.left, t.clientY - rect.top);
}, { passive: false });

btnDeveloper.addEventListener('click', () => {
    window.open(DEV_URL, '_blank');
});

btnContact.addEventListener('click', () => {
    openContactModal();
});

modalClose.addEventListener('click', () => {
    closeContactModal();
});

modalOverlay.addEventListener('click', (e) => {
    if (e.target === modalOverlay) closeContactModal();
});

document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && isModalOpen) closeContactModal();
});

window.addEventListener('resize', () => resizeCanvas());

// ===================== 启动 =====================

function init() {
    resizeCanvas();
    loadBallImages();
    initSFXPool();
    updateBallCount();
    animationId = requestAnimationFrame(gameLoop);
}

init();

console.log('🚀 弹球翻倍已就绪');
console.log('   🖼️  小球图片：ball1.png ~ ball' + BALL_IMAGE_COUNT + '.png（共 ' + BALL_IMAGE_COUNT + ' 张，碰墙自动切换）');
console.log('   🔊 碰墙音效：bounce.mp3');
console.log('   🎵 背景音乐：bgm1.mp3, bgm2.mp3, bgm3.mp3 ...（循环播放）');
console.log('   ⚡ 速度机制：初始 ' + SPEED_MIN + '~' + SPEED_MAX + '，每次碰墙 +' + SPEED_INCREMENT + '，上限 ' + MAX_SPEED);
