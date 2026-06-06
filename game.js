/**
 * 坦克大战 - Tank Battle
 * 完整的HTML5 Canvas游戏
 */

// ============ 游戏常量 ============
const CANVAS_WIDTH = 800;
const CANVAS_HEIGHT = 600;
const TILE_SIZE = 40;
const TANK_SIZE = 36;
const BULLET_SIZE = 6;
const PLAYER_SPEED = 3;
const ENEMY_SPEED = 1.5;
const BULLET_SPEED = 6;
const SHOOT_COOLDOWN = 300; // ms
const ENEMY_SPAWN_INTERVAL = 3000; // ms

// 方向枚举
const Direction = {
    UP: 0,
    RIGHT: 1,
    DOWN: 2,
    LEFT: 3
};

// 地图元素类型
const TileType = {
    EMPTY: 0,
    BRICK: 1,      // 砖墙 - 可摧毁
    STEEL: 2,      // 钢墙 - 不可摧毁
    WATER: 3,      // 水 - 不可通过
    GRASS: 4,      // 草 - 可隐藏
    BASE: 5        // 基地
};

// ============ 游戏状态 ============
const GameState = {
    MENU: 'menu',
    PLAYING: 'playing',
    PAUSED: 'paused',
    GAME_OVER: 'gameover',
    LEVEL_COMPLETE: 'levelComplete'
};

// ============ 音频系统 ============
class AudioSystem {
    constructor() {
        this.enabled = true;
        this.sounds = {};
        this.initSounds();
    }

    initSounds() {
        // 使用 Web Audio API 生成简单的音效
        this.audioContext = new (window.AudioContext || window.webkitAudioContext)();
    }

    play(type) {
        if (!this.enabled || !this.audioContext) return;

        const ctx = this.audioContext;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain);
        gain.connect(ctx.destination);

        switch (type) {
            case 'shoot':
                osc.frequency.setValueAtTime(800, ctx.currentTime);
                osc.frequency.exponentialRampToValueAtTime(200, ctx.currentTime + 0.1);
                gain.gain.setValueAtTime(0.2, ctx.currentTime);
                gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.1);
                osc.start(ctx.currentTime);
                osc.stop(ctx.currentTime + 0.1);
                break;
            case 'explosion':
                osc.type = 'sawtooth';
                osc.frequency.setValueAtTime(100, ctx.currentTime);
                osc.frequency.exponentialRampToValueAtTime(20, ctx.currentTime + 0.3);
                gain.gain.setValueAtTime(0.3, ctx.currentTime);
                gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.3);
                osc.start(ctx.currentTime);
                osc.stop(ctx.currentTime + 0.3);
                break;
            case 'hit':
                osc.frequency.setValueAtTime(400, ctx.currentTime);
                osc.frequency.exponentialRampToValueAtTime(100, ctx.currentTime + 0.1);
                gain.gain.setValueAtTime(0.15, ctx.currentTime);
                gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.1);
                osc.start(ctx.currentTime);
                osc.stop(ctx.currentTime + 0.1);
                break;
            case 'powerup':
                osc.type = 'sine';
                osc.frequency.setValueAtTime(523, ctx.currentTime);
                osc.frequency.setValueAtTime(659, ctx.currentTime + 0.1);
                osc.frequency.setValueAtTime(784, ctx.currentTime + 0.2);
                gain.gain.setValueAtTime(0.2, ctx.currentTime);
                gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.3);
                osc.start(ctx.currentTime);
                osc.stop(ctx.currentTime + 0.3);
                break;
            case 'gameover':
                osc.type = 'sawtooth';
                osc.frequency.setValueAtTime(300, ctx.currentTime);
                osc.frequency.exponentialRampToValueAtTime(50, ctx.currentTime + 0.5);
                gain.gain.setValueAtTime(0.3, ctx.currentTime);
                gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.5);
                osc.start(ctx.currentTime);
                osc.stop(ctx.currentTime + 0.5);
                break;
        }
    }

    toggle() {
        this.enabled = !this.enabled;
        return this.enabled;
    }
}

// ============ 粒子系统 ============
class ParticleSystem {
    constructor() {
        this.particles = [];
    }

    spawn(x, y, color, count = 10, speed = 3) {
        for (let i = 0; i < count; i++) {
            const angle = (Math.PI * 2 * i) / count + Math.random() * 0.5;
            const velocity = speed * (0.5 + Math.random() * 0.5);
            this.particles.push({
                x, y,
                vx: Math.cos(angle) * velocity,
                vy: Math.sin(angle) * velocity,
                life: 1.0,
                decay: 0.02 + Math.random() * 0.03,
                color,
                size: 2 + Math.random() * 4
            });
        }
    }

    update() {
        this.particles = this.particles.filter(p => {
            p.x += p.vx;
            p.y += p.vy;
            p.life -= p.decay;
            p.size *= 0.98;
            return p.life > 0;
        });
    }

    draw(ctx) {
        this.particles.forEach(p => {
            ctx.globalAlpha = p.life;
            ctx.fillStyle = p.color;
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
            ctx.fill();
        });
        ctx.globalAlpha = 1;
    }
}

// ============ 坦克类 ============
class Tank {
    constructor(x, y, direction, type, color) {
        this.x = x;
        this.y = y;
        this.width = TANK_SIZE;
        this.height = TANK_SIZE;
        this.direction = direction;
        this.type = type; // 'player1', 'player2', 'enemy'
        this.color = color;
        this.speed = type.startsWith('player') ? PLAYER_SPEED : ENEMY_SPEED;
        this.alive = true;
        this.lastShot = 0;
        this.bullets = [];
        this.maxBullets = type.startsWith('player') ? 2 : 1;
        this.hp = type.startsWith('player') ? 1 : 1;
        this.power = 1; // 子弹威力
        this.invincible = false;
        this.invincibleTimer = 0;
        this.moveTimer = 0;
        this.moveInterval = 500 + Math.random() * 1000;
        this.shootInterval = 1000 + Math.random() * 2000;
        this.lastEnemyShot = 0;
    }

    move(dx, dy, map, tanks) {
        const newX = this.x + dx;
        const newY = this.y + dy;

        // 边界检测
        if (newX < 0 || newX + this.width > CANVAS_WIDTH ||
            newY < 0 || newY + this.height > CANVAS_HEIGHT) {
            return false;
        }

        // 地图碰撞检测
        if (this.checkMapCollision(newX, newY, map)) {
            return false;
        }

        // 坦克间碰撞检测
        for (const tank of tanks) {
            if (tank !== this && tank.alive && this.checkCollision(newX, newY, tank)) {
                return false;
            }
        }

        this.x = newX;
        this.y = newY;

        // 更新方向
        if (dx > 0) this.direction = Direction.RIGHT;
        else if (dx < 0) this.direction = Direction.LEFT;
        else if (dy > 0) this.direction = Direction.DOWN;
        else if (dy < 0) this.direction = Direction.UP;

        return true;
    }

    checkMapCollision(x, y, map) {
        const left = Math.floor(x / TILE_SIZE);
        const right = Math.floor((x + this.width - 1) / TILE_SIZE);
        const top = Math.floor(y / TILE_SIZE);
        const bottom = Math.floor((y + this.height - 1) / TILE_SIZE);

        for (let row = top; row <= bottom; row++) {
            for (let col = left; col <= right; col++) {
                if (row >= 0 && row < map.length && col >= 0 && col < map[0].length) {
                    const tile = map[row][col];
                    if (tile === TileType.BRICK || tile === TileType.STEEL || tile === TileType.WATER || tile === TileType.BASE) {
                        return true;
                    }
                }
            }
        }
        return false;
    }

    checkCollision(x, y, other) {
        return x < other.x + other.width &&
               x + this.width > other.x &&
               y < other.y + other.height &&
               y + this.height > other.y;
    }

    shoot() {
        const now = Date.now();
        if (now - this.lastShot < SHOOT_COOLDOWN) return null;
        if (this.bullets.length >= this.maxBullets) return null;

        this.lastShot = now;
        let bx, by;
        const centerX = this.x + this.width / 2;
        const centerY = this.y + this.height / 2;

        switch (this.direction) {
            case Direction.UP:
                bx = centerX - BULLET_SIZE / 2;
                by = this.y - BULLET_SIZE;
                break;
            case Direction.RIGHT:
                bx = this.x + this.width;
                by = centerY - BULLET_SIZE / 2;
                break;
            case Direction.DOWN:
                bx = centerX - BULLET_SIZE / 2;
                by = this.y + this.height;
                break;
            case Direction.LEFT:
                bx = this.x - BULLET_SIZE;
                by = centerY - BULLET_SIZE / 2;
                break;
        }

        const bullet = new Bullet(bx, by, this.direction, this.type, this.power);
        this.bullets.push(bullet);
        return bullet;
    }

    updateInvincible() {
        if (this.invincible) {
            this.invincibleTimer--;
            if (this.invincibleTimer <= 0) {
                this.invincible = false;
            }
        }
    }

    // 敌人AI
    aiUpdate(map, players, game) {
        if (!this.alive) return;

        const now = Date.now();

        // 随机移动
        if (now - this.moveTimer > this.moveInterval) {
            this.moveTimer = now;
            this.moveInterval = 500 + Math.random() * 1500;
            this.aiDirection = Math.floor(Math.random() * 4);
        }

        // 朝玩家方向移动
        if (players.length > 0 && Math.random() < 0.02) {
            const target = players[Math.floor(Math.random() * players.length)];
            const dx = target.x - this.x;
            const dy = target.y - this.y;
            if (Math.abs(dx) > Math.abs(dy)) {
                this.aiDirection = dx > 0 ? Direction.RIGHT : Direction.LEFT;
            } else {
                this.aiDirection = dy > 0 ? Direction.DOWN : Direction.UP;
            }
        }

        // 执行移动
        let mx = 0, my = 0;
        switch (this.aiDirection) {
            case Direction.UP: my = -this.speed; break;
            case Direction.RIGHT: mx = this.speed; break;
            case Direction.DOWN: my = this.speed; break;
            case Direction.LEFT: mx = -this.speed; break;
        }

        if (!this.move(mx, my, map, game.tanks)) {
            // 撞墙了，随机换方向
            this.aiDirection = Math.floor(Math.random() * 4);
        }

        // 随机射击
        if (now - this.lastEnemyShot > this.shootInterval) {
            this.lastEnemyShot = now;
            this.shootInterval = 800 + Math.random() * 2000;
            if (Math.random() < 0.7) {
                this.shoot();
            }
        }
    }

    draw(ctx) {
        if (!this.alive) return;

        // 无敌闪烁效果
        if (this.invincible && Math.floor(Date.now() / 100) % 2 === 0) {
            ctx.globalAlpha = 0.5;
        }

        ctx.save();
        ctx.translate(this.x + this.width / 2, this.y + this.height / 2);

        // 根据方向旋转
        let angle = 0;
        switch (this.direction) {
            case Direction.RIGHT: angle = Math.PI / 2; break;
            case Direction.DOWN: angle = Math.PI; break;
            case Direction.LEFT: angle = -Math.PI / 2; break;
        }
        ctx.rotate(angle);

        // 绘制坦克主体
        ctx.fillStyle = this.color;
        ctx.fillRect(-this.width / 2, -this.height / 2, this.width, this.height);

        // 绘制坦克细节
        ctx.fillStyle = 'rgba(0,0,0,0.3)';
        ctx.fillRect(-this.width / 2 + 4, -this.height / 2 + 4, this.width - 8, this.height - 8);

        // 绘制炮塔
        ctx.fillStyle = this.color;
        ctx.beginPath();
        ctx.arc(0, 0, 10, 0, Math.PI * 2);
        ctx.fill();

        // 绘制炮管
        ctx.fillStyle = '#333';
        ctx.fillRect(0, -4, 20, 8);

        // 绘制履带
        ctx.fillStyle = '#222';
        ctx.fillRect(-this.width / 2 + 2, -this.height / 2, 6, this.height);
        ctx.fillRect(this.width / 2 - 8, -this.height / 2, 6, this.height);

        ctx.restore();
        ctx.globalAlpha = 1;
    }
}

// ============ 子弹类 ============
class Bullet {
    constructor(x, y, direction, owner, power) {
        this.x = x;
        this.y = y;
        this.width = BULLET_SIZE;
        this.height = BULLET_SIZE;
        this.direction = direction;
        this.owner = owner;
        this.power = power;
        this.speed = BULLET_SPEED;
        this.alive = true;
    }

    update() {
        switch (this.direction) {
            case Direction.UP: this.y -= this.speed; break;
            case Direction.RIGHT: this.x += this.speed; break;
            case Direction.DOWN: this.y += this.speed; break;
            case Direction.LEFT: this.x -= this.speed; break;
        }

        // 边界检测
        if (this.x < 0 || this.x > CANVAS_WIDTH || this.y < 0 || this.y > CANVAS_HEIGHT) {
            this.alive = false;
        }
    }

    draw(ctx) {
        ctx.fillStyle = this.owner.startsWith('player') ? '#ffeb3b' : '#ff5722';
        ctx.shadowColor = ctx.fillStyle;
        ctx.shadowBlur = 10;
        ctx.beginPath();
        ctx.arc(this.x + this.width / 2, this.y + this.height / 2, this.width / 2, 0, Math.PI * 2);
        ctx.fill();
        ctx.shadowBlur = 0;
    }

    checkCollision(rect) {
        return this.x < rect.x + rect.width &&
               this.x + this.width > rect.x &&
               this.y < rect.y + rect.height &&
               this.y + this.height > rect.y;
    }
}

// ============ 爆炸效果 ============
class Explosion {
    constructor(x, y, size = 40) {
        this.x = x;
        this.y = y;
        this.size = size;
        this.life = 1.0;
        this.decay = 0.05;
        this.alive = true;
    }

    update() {
        this.life -= this.decay;
        if (this.life <= 0) {
            this.alive = false;
        }
    }

    draw(ctx) {
        const alpha = this.life;
        const currentSize = this.size * (2 - this.life);

        ctx.globalAlpha = alpha;

        // 外圈
        ctx.fillStyle = '#ff5722';
        ctx.beginPath();
        ctx.arc(this.x, this.y, currentSize, 0, Math.PI * 2);
        ctx.fill();

        // 中圈
        ctx.fillStyle = '#ff9800';
        ctx.beginPath();
        ctx.arc(this.x, this.y, currentSize * 0.7, 0, Math.PI * 2);
        ctx.fill();

        // 内圈
        ctx.fillStyle = '#ffeb3b';
        ctx.beginPath();
        ctx.arc(this.x, this.y, currentSize * 0.4, 0, Math.PI * 2);
        ctx.fill();

        ctx.globalAlpha = 1;
    }
}

// ============ 道具类 ============
class PowerUp {
    constructor(x, y, type) {
        this.x = x;
        this.y = y;
        this.width = 30;
        this.height = 30;
        this.type = type; // 'life', 'power', 'speed', 'shield'
        this.alive = true;
        this.bobOffset = 0;
    }

    update() {
        this.bobOffset += 0.1;
    }

    draw(ctx) {
        const bob = Math.sin(this.bobOffset) * 3;
        const colors = {
            life: '#f44336',
            power: '#ff9800',
            speed: '#2196f3',
            shield: '#9c27b0'
        };
        const icons = {
            life: '❤',
            power: '⚡',
            speed: '»',
            shield: '🛡'
        };

        ctx.fillStyle = colors[this.type] || '#fff';
        ctx.shadowColor = colors[this.type];
        ctx.shadowBlur = 15;
        ctx.fillRect(this.x, this.y + bob, this.width, this.height);

        ctx.fillStyle = '#fff';
        ctx.font = 'bold 18px Arial';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(icons[this.type], this.x + this.width / 2, this.y + this.height / 2 + bob);
        ctx.shadowBlur = 0;
    }
}

// ============ 关卡地图 ============
const LEVELS = [
    // 第1关
    [
        [2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2],
        [2,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,2],
        [2,0,1,1,0,1,1,0,0,0,0,0,0,1,1,0,1,1,0,2],
        [2,0,1,1,0,1,1,0,0,0,0,0,0,1,1,0,1,1,0,2],
        [2,0,0,0,0,0,0,0,1,1,1,1,0,0,0,0,0,0,0,2],
        [2,0,1,0,1,1,0,0,1,0,0,1,0,0,1,1,0,1,0,2],
        [2,0,1,0,1,1,0,0,1,0,0,1,0,0,1,1,0,1,0,2],
        [2,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,2],
        [2,0,0,0,1,1,1,0,0,0,0,0,0,1,1,1,0,0,0,2],
        [2,0,1,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1,0,2],
        [2,0,1,0,0,0,0,0,0,5,0,0,0,0,0,0,0,1,0,2],
        [2,0,0,0,1,1,0,0,0,0,0,0,0,0,1,1,0,0,0,2],
        [2,0,0,0,1,1,0,0,1,1,1,1,0,0,1,1,0,0,0,2],
        [2,0,1,0,0,0,0,0,1,0,0,1,0,0,0,0,0,1,0,2],
        [2,0,1,0,0,0,0,0,1,0,0,1,0,0,0,0,0,1,0,2],
        [2,0,0,0,1,1,1,0,0,0,0,0,0,1,1,1,0,0,0,2],
        [2,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,2],
        [2,0,1,1,0,1,1,0,0,0,0,0,0,1,1,0,1,1,0,2],
        [2,0,1,1,0,1,1,0,0,0,0,0,0,1,1,0,1,1,0,2],
        [2,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,2],
        [2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2],
    ],
    // 第2关
    [
        [2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2],
        [2,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,2],
        [2,0,1,0,1,0,1,0,1,2,2,1,0,1,0,1,0,1,0,2],
        [2,0,1,0,1,0,1,0,1,2,2,1,0,1,0,1,0,1,0,2],
        [2,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,2],
        [2,0,1,2,1,1,2,0,0,1,1,0,0,2,1,1,2,1,0,2],
        [2,0,1,2,1,1,2,0,0,1,1,0,0,2,1,1,2,1,0,2],
        [2,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,2],
        [2,0,1,1,0,0,1,1,1,0,0,1,1,1,0,0,1,1,0,2],
        [2,0,1,1,0,0,0,0,0,0,0,0,0,0,0,0,1,1,0,2],
        [2,0,0,0,0,0,0,0,0,5,0,0,0,0,0,0,0,0,0,2],
        [2,0,1,1,0,0,0,0,0,0,0,0,0,0,0,0,1,1,0,2],
        [2,0,1,1,0,0,1,1,1,0,0,1,1,1,0,0,1,1,0,2],
        [2,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,2],
        [2,0,1,2,1,1,2,0,0,1,1,0,0,2,1,1,2,1,0,2],
        [2,0,1,2,1,1,2,0,0,1,1,0,0,2,1,1,2,1,0,2],
        [2,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,2],
        [2,0,1,0,1,0,1,0,1,2,2,1,0,1,0,1,0,1,0,2],
        [2,0,1,0,1,0,1,0,1,2,2,1,0,1,0,1,0,1,0,2],
        [2,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,2],
        [2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2],
    ],
    // 第3关
    [
        [2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2],
        [2,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,2],
        [2,0,1,1,1,0,0,1,1,2,2,1,1,0,0,1,1,1,0,2],
        [2,0,1,0,1,0,0,1,0,0,0,0,1,0,0,1,0,1,0,2],
        [2,0,1,0,1,0,0,1,0,0,0,0,1,0,0,1,0,1,0,2],
        [2,0,0,0,0,0,0,0,0,1,1,0,0,0,0,0,0,0,0,2],
        [2,0,0,2,2,0,0,0,0,1,1,0,0,0,0,2,2,0,0,2],
        [2,0,0,2,2,0,1,1,0,0,0,0,1,1,0,2,2,0,0,2],
        [2,0,0,0,0,0,1,1,0,0,0,0,1,1,0,0,0,0,0,2],
        [2,0,1,1,0,0,0,0,0,3,3,0,0,0,0,0,1,1,0,2],
        [2,0,1,1,0,0,0,0,0,5,0,0,0,0,0,0,1,1,0,2],
        [2,0,1,1,0,0,0,0,0,3,3,0,0,0,0,0,1,1,0,2],
        [2,0,0,0,0,0,1,1,0,0,0,0,1,1,0,0,0,0,0,2],
        [2,0,0,2,2,0,1,1,0,0,0,0,1,1,0,2,2,0,0,2],
        [2,0,0,2,2,0,0,0,0,1,1,0,0,0,0,2,2,0,0,2],
        [2,0,0,0,0,0,0,0,0,1,1,0,0,0,0,0,0,0,0,2],
        [2,0,1,0,1,0,0,1,0,0,0,0,1,0,0,1,0,1,0,2],
        [2,0,1,0,1,0,0,1,0,0,0,0,1,0,0,1,0,1,0,2],
        [2,0,1,1,1,0,0,1,1,2,2,1,1,0,0,1,1,1,0,2],
        [2,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,2],
        [2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2],
    ]
];

// ============ 主游戏类 ============
class Game {
    constructor() {
        this.canvas = document.getElementById('gameCanvas');
        this.ctx = this.canvas.getContext('2d');
        this.state = GameState.MENU;
        this.score = 0;
        this.level = 1;
        this.lives = 3;
        this.maxLives = 5;
        this.enemyCount = 0;
        this.maxEnemies = 5;
        this.enemiesSpawned = 0;
        this.enemiesKilled = 0;
        this.totalEnemies = 5;

        this.map = [];
        this.tanks = [];
        this.bullets = [];
        this.explosions = [];
        this.powerUps = [];
        this.particles = new ParticleSystem();
        this.audio = new AudioSystem();

        this.players = [];
        this.player1 = null;
        this.player2 = null;
        this.twoPlayerMode = false;

        this.lastTime = 0;
        this.enemySpawnTimer = 0;

        // 按键状态
        this.keys = {};

        this.setupInput();
        this.setupUI();

        // 游戏循环
        this.gameLoop = this.gameLoop.bind(this);
        requestAnimationFrame(this.gameLoop);
    }

    setupInput() {
        document.addEventListener('keydown', (e) => {
            this.keys[e.key.toLowerCase()] = true;
            this.keys[e.code] = true;

            // 防止方向键滚动页面
            if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
                e.preventDefault();
            }

            // 射击键
            if (this.state === GameState.PLAYING) {
                if (e.key.toLowerCase() === 'j' && this.player1?.alive) {
                    const bullet = this.player1.shoot();
                    if (bullet) {
                        this.bullets.push(bullet);
                        this.audio.play('shoot');
                    }
                }
                if (e.key === 'Enter' && this.player2?.alive) {
                    const bullet = this.player2.shoot();
                    if (bullet) {
                        this.bullets.push(bullet);
                        this.audio.play('shoot');
                    }
                }
            }
        });

        document.addEventListener('keyup', (e) => {
            this.keys[e.key.toLowerCase()] = false;
            this.keys[e.code] = false;
        });
    }

    setupUI() {
        document.getElementById('startBtn').addEventListener('click', () => this.startGame());
        document.getElementById('pauseBtn').addEventListener('click', () => this.togglePause());
        document.getElementById('resetBtn').addEventListener('click', () => this.resetGame());
        document.getElementById('soundBtn').addEventListener('click', () => {
            const enabled = this.audio.toggle();
            document.getElementById('soundBtn').textContent = enabled ? '🔊 音效' : '🔇 音效';
        });
        document.getElementById('restartBtn').addEventListener('click', () => {
            document.getElementById('gameOverScreen').classList.add('hidden');
            this.resetGame();
        });
        document.getElementById('singlePlayerBtn').addEventListener('click', () => {
            this.twoPlayerMode = false;
            document.getElementById('startScreen').classList.add('hidden');
            this.startGame();
        });
        document.getElementById('twoPlayerBtn').addEventListener('click', () => {
            this.twoPlayerMode = true;
            document.getElementById('startScreen').classList.add('hidden');
            this.startGame();
        });
    }

    loadLevel(levelNum) {
        const levelIndex = (levelNum - 1) % LEVELS.length;
        const levelData = LEVELS[levelIndex];

        this.map = [];
        for (let row = 0; row < levelData.length; row++) {
            this.map[row] = [];
            for (let col = 0; col < levelData[row].length; col++) {
                this.map[row][col] = levelData[row][col];
            }
        }

        // 增加难度
        this.totalEnemies = 5 + levelNum * 3;
        this.maxEnemies = Math.min(3 + levelNum, 8);
        this.enemiesSpawned = 0;
        this.enemiesKilled = 0;
        this.enemyCount = 0;

        this.updateUI();
    }

    startGame() {
        this.score = 0;
        this.level = 1;
        this.lives = 3;
        this.state = GameState.PLAYING;

        this.loadLevel(1);
        this.spawnPlayers();

        this.enemySpawnTimer = Date.now();
        this.updateUI();
    }

    resetGame() {
        this.state = GameState.MENU;
        this.score = 0;
        this.level = 1;
        this.lives = 3;
        this.tanks = [];
        this.bullets = [];
        this.explosions = [];
        this.powerUps = [];
        this.players = [];
        this.player1 = null;
        this.player2 = null;
        document.getElementById('gameOverScreen').classList.add('hidden');
        document.getElementById('startScreen').classList.remove('hidden');
        this.updateUI();
    }

    spawnPlayers() {
        this.tanks = [];
        this.players = [];

        // 玩家1 - 左下角
        this.player1 = new Tank(80, CANVAS_HEIGHT - 120, Direction.UP, 'player1', '#4caf50');
        this.player1.invincible = true;
        this.player1.invincibleTimer = 180;
        this.tanks.push(this.player1);
        this.players.push(this.player1);

        if (this.twoPlayerMode) {
            // 玩家2 - 右下角
            this.player2 = new Tank(CANVAS_WIDTH - 120, CANVAS_HEIGHT - 120, Direction.UP, 'player2', '#2196f3');
            this.player2.invincible = true;
            this.player2.invincibleTimer = 180;
            this.tanks.push(this.player2);
            this.players.push(this.player2);
        }
    }

    spawnEnemy() {
        if (this.enemiesSpawned >= this.totalEnemies) return;
        if (this.enemyCount >= this.maxEnemies) return;

        // 随机选择出生点
        const spawnPoints = [
            { x: 80, y: 80 },
            { x: CANVAS_WIDTH / 2 - 20, y: 80 },
            { x: CANVAS_WIDTH - 120, y: 80 }
        ];
        const spawn = spawnPoints[Math.floor(Math.random() * spawnPoints.length)];

        const enemy = new Tank(spawn.x, spawn.y, Direction.DOWN, 'enemy', '#f44336');
        enemy.aiDirection = Direction.DOWN;

        // 检查是否与其他坦克重叠
        let canSpawn = true;
        for (const tank of this.tanks) {
            if (tank.alive && enemy.checkCollision(enemy.x, enemy.y, tank)) {
                canSpawn = false;
                break;
            }
        }

        if (canSpawn) {
            this.tanks.push(enemy);
            this.enemiesSpawned++;
            this.enemyCount++;
            this.updateUI();
        }
    }

    spawnPowerUp() {
        if (Math.random() > 0.3) return;

        const types = ['life', 'power', 'speed', 'shield'];
        const type = types[Math.floor(Math.random() * types.length)];

        // 找到空地
        let attempts = 0;
        while (attempts < 20) {
            const col = Math.floor(Math.random() * (this.map[0].length - 2)) + 1;
            const row = Math.floor(Math.random() * (this.map.length - 2)) + 1;

            if (this.map[row][col] === TileType.EMPTY) {
                const x = col * TILE_SIZE + 5;
                const y = row * TILE_SIZE + 5;
                this.powerUps.push(new PowerUp(x, y, type));
                break;
            }
            attempts++;
        }
    }

    updatePlayerMovement() {
        if (this.player1?.alive) {
            let dx = 0, dy = 0;
            if (this.keys['w'] || this.keys['arrowup']) dy -= this.player1.speed;
            if (this.keys['s'] || this.keys['arrowdown']) dy += this.player1.speed;
            if (this.keys['a'] || this.keys['arrowleft']) dx -= this.player1.speed;
            if (this.keys['d'] || this.keys['arrowright']) dx += this.player1.speed;

            if (dx !== 0 || dy !== 0) {
                this.player1.move(dx, dy, this.map, this.tanks);
            }
        }

        if (this.player2?.alive) {
            let dx = 0, dy = 0;
            if (this.keys['arrowup']) dy -= this.player2.speed;
            if (this.keys['arrowdown']) dy += this.player2.speed;
            if (this.keys['arrowleft']) dx -= this.player2.speed;
            if (this.keys['arrowright']) dx += this.player2.speed;

            if (dx !== 0 || dy !== 0) {
                this.player2.move(dx, dy, this.map, this.tanks);
            }
        }
    }

    updateBullets() {
        // 更新所有子弹
        for (const bullet of this.bullets) {
            bullet.update();
        }

        // 检查子弹碰撞
        for (const bullet of this.bullets) {
            if (!bullet.alive) continue;

            // 检查与地图碰撞
            const bx = Math.floor((bullet.x + bullet.width / 2) / TILE_SIZE);
            const by = Math.floor((bullet.y + bullet.height / 2) / TILE_SIZE);

            if (by >= 0 && by < this.map.length && bx >= 0 && bx < this.map[0].length) {
                const tile = this.map[by][bx];
                if (tile === TileType.BRICK) {
                    this.map[by][bx] = TileType.EMPTY;
                    bullet.alive = false;
                    this.audio.play('hit');
                    this.particles.spawn(bx * TILE_SIZE + TILE_SIZE / 2, by * TILE_SIZE + TILE_SIZE / 2, '#8d6e63', 8);
                    this.score += 10;
                } else if (tile === TileType.STEEL) {
                    bullet.alive = false;
                    this.audio.play('hit');
                    this.particles.spawn(bx * TILE_SIZE + TILE_SIZE / 2, by * TILE_SIZE + TILE_SIZE / 2, '#90a4ae', 5);
                } else if (tile === TileType.BASE) {
                    this.map[by][bx] = TileType.EMPTY;
                    bullet.alive = false;
                    this.explosions.push(new Explosion(bx * TILE_SIZE + TILE_SIZE / 2, by * TILE_SIZE + TILE_SIZE / 2, 60));
                    this.audio.play('explosion');
                    this.gameOver();
                    return;
                }
            }

            // 检查与坦克碰撞
            for (const tank of this.tanks) {
                if (!tank.alive) continue;
                if (bullet.owner.startsWith('player') && tank.type === 'enemy') {
                    if (bullet.checkCollision(tank)) {
                        bullet.alive = false;
                        tank.alive = false;
                        this.enemyCount--;
                        this.enemiesKilled++;
                        this.score += 100;
                        this.explosions.push(new Explosion(tank.x + tank.width / 2, tank.y + tank.height / 2));
                        this.particles.spawn(tank.x + tank.width / 2, tank.y + tank.height / 2, '#ff5722', 20);
                        this.audio.play('explosion');

                        // 随机掉落道具
                        if (Math.random() < 0.2) {
                            this.spawnPowerUp();
                        }

                        // 检查是否过关
                        if (this.enemiesKilled >= this.totalEnemies && this.enemyCount === 0) {
                            this.levelComplete();
                        }
                        break;
                    }
                } else if (bullet.owner === 'enemy' && tank.type.startsWith('player')) {
                    if (bullet.checkCollision(tank) && !tank.invincible) {
                        bullet.alive = false;
                        this.killPlayer(tank);
                        break;
                    }
                }
            }
        }

        // 移除死亡子弹
        this.bullets = this.bullets.filter(b => b.alive);
    }

    killPlayer(player) {
        player.alive = false;
        this.explosions.push(new Explosion(player.x + player.width / 2, player.y + player.height / 2));
        this.particles.spawn(player.x + player.width / 2, player.y + player.height / 2, '#4caf50', 20);
        this.audio.play('explosion');

        // 移除玩家的子弹
        this.bullets = this.bullets.filter(b => {
            for (const p of this.players) {
                if (p.bullets.includes(b) && p === player) return false;
            }
            return true;
        });
        player.bullets = [];

        this.lives--;
        this.updateUI();

        if (this.lives <= 0) {
            this.gameOver();
        } else {
            // 复活玩家
            setTimeout(() => {
                if (this.state === GameState.PLAYING && this.lives > 0) {
                    const spawnX = player === this.player1 ? 80 : CANVAS_WIDTH - 120;
                    player.x = spawnX;
                    player.y = CANVAS_HEIGHT - 120;
                    player.direction = Direction.UP;
                    player.alive = true;
                    player.invincible = true;
                    player.invincibleTimer = 180;
                }
            }, 1500);
        }
    }

    checkPowerUps() {
        for (const pu of this.powerUps) {
            if (!pu.alive) continue;

            for (const player of this.players) {
                if (!player.alive) continue;

                if (player.x < pu.x + pu.width &&
                    player.x + player.width > pu.x &&
                    player.y < pu.y + pu.height &&
                    player.y + player.height > pu.y) {

                    pu.alive = false;
                    this.audio.play('powerup');
                    this.particles.spawn(pu.x + pu.width / 2, pu.y + pu.height / 2, '#ffd700', 15);

                    switch (pu.type) {
                        case 'life':
                            this.lives = Math.min(this.lives + 1, this.maxLives);
                            this.score += 500;
                            break;
                        case 'power':
                            player.power = Math.min(player.power + 1, 3);
                            this.score += 300;
                            break;
                        case 'speed':
                            player.speed = Math.min(player.speed + 1, 6);
                            this.score += 200;
                            break;
                        case 'shield':
                            player.invincible = true;
                            player.invincibleTimer = 300;
                            this.score += 200;
                            break;
                    }
                    this.updateUI();
                }
            }
        }

        this.powerUps = this.powerUps.filter(pu => pu.alive);
    }

    levelComplete() {
        this.state = GameState.LEVEL_COMPLETE;
        this.score += 500;

        setTimeout(() => {
            this.level++;
            this.bullets = [];
            this.explosions = [];
            this.powerUps = [];
            this.loadLevel(this.level);
            this.spawnPlayers();
            this.enemySpawnTimer = Date.now();
            this.state = GameState.PLAYING;
            this.updateUI();
        }, 2000);
    }

    gameOver() {
        this.state = GameState.GAME_OVER;
        this.audio.play('gameover');

        document.getElementById('gameOverTitle').textContent = '游戏结束';
        document.getElementById('gameOverScore').textContent = `最终得分: ${this.score}`;
        document.getElementById('gameOverScreen').classList.remove('hidden');
    }

    togglePause() {
        if (this.state === GameState.PLAYING) {
            this.state = GameState.PAUSED;
            document.getElementById('pauseBtn').textContent = '▶️ 继续';
        } else if (this.state === GameState.PAUSED) {
            this.state = GameState.PLAYING;
            document.getElementById('pauseBtn').textContent = '⏸️ 暂停';
        }
    }

    updateUI() {
        document.getElementById('score').textContent = this.score;
        document.getElementById('lives').textContent = this.lives;
        document.getElementById('level').textContent = this.level;
        document.getElementById('enemies').textContent = `${this.enemiesKilled}/${this.totalEnemies}`;
    }

    // ============ 渲染 ============
    drawMap() {
        for (let row = 0; row < this.map.length; row++) {
            for (let col = 0; col < this.map[row].length; col++) {
                const tile = this.map[row][col];
                const x = col * TILE_SIZE;
                const y = row * TILE_SIZE;

                switch (tile) {
                    case TileType.BRICK:
                        this.ctx.fillStyle = '#8d6e63';
                        this.ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);
                        this.ctx.fillStyle = '#6d4c41';
                        this.ctx.fillRect(x + 2, y + 2, TILE_SIZE - 4, TILE_SIZE - 4);
                        // 砖块纹理
                        this.ctx.strokeStyle = '#5d4037';
                        this.ctx.lineWidth = 1;
                        this.ctx.beginPath();
                        this.ctx.moveTo(x + TILE_SIZE / 2, y);
                        this.ctx.lineTo(x + TILE_SIZE / 2, y + TILE_SIZE);
                        this.ctx.moveTo(x, y + TILE_SIZE / 2);
                        this.ctx.lineTo(x + TILE_SIZE, y + TILE_SIZE / 2);
                        this.ctx.stroke();
                        break;
                    case TileType.STEEL:
                        this.ctx.fillStyle = '#78909c';
                        this.ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);
                        this.ctx.fillStyle = '#607d8b';
                        this.ctx.fillRect(x + 3, y + 3, TILE_SIZE - 6, TILE_SIZE - 6);
                        // 金属光泽
                        this.ctx.fillStyle = 'rgba(255,255,255,0.1)';
                        this.ctx.fillRect(x + 5, y + 5, TILE_SIZE / 3, TILE_SIZE / 3);
                        break;
                    case TileType.WATER:
                        this.ctx.fillStyle = '#0277bd';
                        this.ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);
                        this.ctx.fillStyle = '#039be5';
                        this.ctx.fillRect(x + 2, y + 2, TILE_SIZE - 4, TILE_SIZE - 4);
                        // 波纹
                        this.ctx.strokeStyle = 'rgba(255,255,255,0.2)';
                        this.ctx.lineWidth = 1;
                        const waveOffset = Math.sin(Date.now() / 500 + col) * 3;
                        this.ctx.beginPath();
                        this.ctx.moveTo(x + 5, y + TILE_SIZE / 2 + waveOffset);
                        this.ctx.lineTo(x + TILE_SIZE - 5, y + TILE_SIZE / 2 + waveOffset);
                        this.ctx.stroke();
                        break;
                    case TileType.GRASS:
                        this.ctx.fillStyle = '#33691e';
                        this.ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);
                        this.ctx.fillStyle = '#558b2f';
                        this.ctx.fillRect(x + 2, y + 2, TILE_SIZE - 4, TILE_SIZE - 4);
                        break;
                    case TileType.BASE:
                        // 基地
                        this.ctx.fillStyle = '#c62828';
                        this.ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);
                        this.ctx.fillStyle = '#e53935';
                        this.ctx.fillRect(x + 5, y + 5, TILE_SIZE - 10, TILE_SIZE - 10);
                        // 鹰徽
                        this.ctx.fillStyle = '#ffd700';
                        this.ctx.beginPath();
                        this.ctx.moveTo(x + TILE_SIZE / 2, y + 8);
                        this.ctx.lineTo(x + TILE_SIZE - 8, y + TILE_SIZE - 8);
                        this.ctx.lineTo(x + 8, y + TILE_SIZE - 8);
                        this.ctx.closePath();
                        this.ctx.fill();
                        break;
                }
            }
        }
    }

    drawGrid() {
        this.ctx.strokeStyle = 'rgba(255,255,255,0.03)';
        this.ctx.lineWidth = 1;
        for (let x = 0; x <= CANVAS_WIDTH; x += TILE_SIZE) {
            this.ctx.beginPath();
            this.ctx.moveTo(x, 0);
            this.ctx.lineTo(x, CANVAS_HEIGHT);
            this.ctx.stroke();
        }
        for (let y = 0; y <= CANVAS_HEIGHT; y += TILE_SIZE) {
            this.ctx.beginPath();
            this.ctx.moveTo(0, y);
            this.ctx.lineTo(CANVAS_WIDTH, y);
            this.ctx.stroke();
        }
    }

    drawUI() {
        if (this.state === GameState.PAUSED) {
            this.ctx.fillStyle = 'rgba(0,0,0,0.7)';
            this.ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
            this.ctx.fillStyle = '#fff';
            this.ctx.font = 'bold 48px Arial';
            this.ctx.textAlign = 'center';
            this.ctx.textBaseline = 'middle';
            this.ctx.fillText('⏸️ 游戏暂停', CANVAS_WIDTH / 2, CANVAS_HEIGHT / 2);
        }

        if (this.state === GameState.LEVEL_COMPLETE) {
            this.ctx.fillStyle = 'rgba(0,0,0,0.7)';
            this.ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
            this.ctx.fillStyle = '#00e676';
            this.ctx.font = 'bold 48px Arial';
            this.ctx.textAlign = 'center';
            this.ctx.textBaseline = 'middle';
            this.ctx.fillText(`🎉 关卡 ${this.level} 完成!`, CANVAS_WIDTH / 2, CANVAS_HEIGHT / 2 - 30);
            this.ctx.fillStyle = '#fff';
            this.ctx.font = '24px Arial';
            this.ctx.fillText(`得分: ${this.score}`, CANVAS_WIDTH / 2, CANVAS_HEIGHT / 2 + 30);
        }
    }

    // ============ 游戏循环 ============
    gameLoop(timestamp) {
        const deltaTime = timestamp - this.lastTime;
        this.lastTime = timestamp;

        // 清空画布
        this.ctx.fillStyle = '#1a1a1a';
        this.ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

        // 绘制网格背景
        this.drawGrid();

        // 绘制地图
        this.drawMap();

        if (this.state === GameState.PLAYING) {
            // 生成敌人
            if (Date.now() - this.enemySpawnTimer > ENEMY_SPAWN_INTERVAL) {
                this.spawnEnemy();
                this.enemySpawnTimer = Date.now();
            }

            // 更新玩家移动
            this.updatePlayerMovement();

            // 更新敌人AI
            for (const tank of this.tanks) {
                if (tank.type === 'enemy' && tank.alive) {
                    tank.aiUpdate(this.map, this.players, this);
                    // 敌人射击
                    const now = Date.now();
                    if (now - tank.lastEnemyShot > tank.shootInterval) {
                        tank.lastEnemyShot = now;
                        tank.shootInterval = 800 + Math.random() * 2000;
                        if (Math.random() < 0.6) {
                            const bullet = tank.shoot();
                            if (bullet) {
                                this.bullets.push(bullet);
                                this.audio.play('shoot');
                            }
                        }
                    }
                }
                tank.updateInvincible();
            }

            // 更新子弹
            this.updateBullets();

            // 检查道具
            this.checkPowerUps();

            // 更新爆炸
            for (const exp of this.explosions) {
                exp.update();
            }
            this.explosions = this.explosions.filter(e => e.alive);

            // 更新粒子
            this.particles.update();

            // 更新道具
            for (const pu of this.powerUps) {
                pu.update();
            }
        }

        // 绘制道具
        for (const pu of this.powerUps) {
            pu.draw(this.ctx);
        }

        // 绘制坦克
        for (const tank of this.tanks) {
            tank.draw(this.ctx);
        }

        // 绘制子弹
        for (const bullet of this.bullets) {
            bullet.draw(this.ctx);
        }

        // 绘制爆炸
        for (const exp of this.explosions) {
            exp.draw(this.ctx);
        }

        // 绘制粒子
        this.particles.draw(this.ctx);

        // 绘制UI覆盖层
        this.drawUI();

        requestAnimationFrame(this.gameLoop);
    }
}

// ============ 启动游戏 ============
window.addEventListener('DOMContentLoaded', () => {
    const game = new Game();
    console.log('🎮 坦克大战已加载! 按按钮开始游戏');
});
