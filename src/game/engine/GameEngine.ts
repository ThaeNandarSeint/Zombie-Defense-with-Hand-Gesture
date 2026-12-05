import type { HandTracker } from '../../computer-vision/handTracker';
import type { GameModeId, GameStats, HudSnapshot, MessageTone } from '../../types/game';
import { audio } from '../../utils/audio';
import { chance, pick, rand } from '../../utils/math';
import { ABILITIES, DIFFICULTY, GAME_MODES, type Difficulty, type GameModeConfig } from '../config/gameModes';
import { FUNNY } from '../config/zombies';
import { HEADSHOT_LINES, RELOAD_TAUNTS, ZOMBIE_SPEECH } from '../config/messages';
import type { WeaponConfig } from '../config/weapons';
import type { FlyingHead, FloatText, Particle, ParticleKind, Pickup } from '../entities/Effects';
import { Explosion } from '../entities/Explosion';
import { Player } from '../entities/Player';
import { EnemyProjectile, Projectile } from '../entities/Projectile';
import type { Zombie } from '../entities/Zombie';
import { Renderer } from '../render/Renderer';
import { updateHitbox } from '../render/zombieArt';
import { AbilitySystem } from '../systems/AbilitySystem';
import { AchievementSystem } from '../systems/AchievementSystem';
import { updateBoss } from '../systems/BossAI';
import { HealthSystem } from '../systems/HealthSystem';
import { ScoreSystem } from '../systems/ScoreSystem';
import { WaveSystem } from '../systems/WaveSystem';
import { WeaponSystem } from '../systems/WeaponSystem';
import { CollisionManager } from './CollisionManager';
import { GameLoop } from './GameLoop';
import { InputManager, type InputAction } from './InputManager';
import { SpawnManager } from './SpawnManager';
import { Viewport } from './Viewport';

export interface EngineCallbacks {
  onHud(snapshot: HudSnapshot): void;
  onMessage(text: string, tone: MessageTone): void;
  onBanner(title: string, subtitle: string | undefined, tone: MessageTone): void;
  onAchievement(id: string): void;
  onGameOver(stats: GameStats): void;
}

export interface EngineOptions {
  mode: GameModeId;
  difficulty: Difficulty;
  tracker: HandTracker | null;
}

type KillCause = 'bullet' | 'explosion' | 'ultimate';

interface PendingExplosion {
  x: number;
  z: number;
  delay: number;
  radius: number;
  damage: number;
  hurtsPlayer: number;
}

const MAX_PARTICLES = 700;

export class GameEngine {
  readonly viewport = new Viewport();
  readonly mode: GameModeConfig;
  readonly difficulty: (typeof DIFFICULTY)[Difficulty];
  readonly usingGestures: boolean;
  readonly player = new Player();
  readonly input = new InputManager();

  zombies: Zombie[] = [];
  projectiles: Projectile[] = [];
  enemyProjectiles: EnemyProjectile[] = [];
  explosions: Explosion[] = [];
  particles: Particle[] = [];
  floatTexts: FloatText[] = [];
  pickups: Pickup[] = [];
  heads: FlyingHead[] = [];

  readonly weapons: WeaponSystem;
  readonly health: HealthSystem;
  readonly score: ScoreSystem;
  readonly abilities: AbilitySystem;
  readonly waves: WaveSystem;
  readonly spawner: SpawnManager;
  readonly collisions: CollisionManager;
  readonly achievements: AchievementSystem;
  readonly renderer: Renderer;

  time = 0;
  speedMul = 1;
  waveHpScale = 1;
  shakeAmount = 0;
  flash = 0;
  acidSplat = 0;
  hitMarker = 0;
  hitMarkerHead = false;
  aimTarget: Zombie | null = null;
  aimTargetHead = false;
  paused = false;
  over = false;
  victory = false;

  private overTimer = -1;
  private finished = false;
  private shotSeq = 0;
  private shotTracker = new Map<number, { pending: number; hit: boolean }>();
  private pendingExplosions: PendingExplosion[] = [];
  private hudTimer = 0;
  private lastHudJson = '';
  private groanTimer = 2;
  private emberTimer = 0;
  private loop: GameLoop;
  private ctx: CanvasRenderingContext2D;
  private resizeObserver: ResizeObserver;

  constructor(
    private canvas: HTMLCanvasElement,
    opts: EngineOptions,
    private callbacks: EngineCallbacks,
  ) {
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('Canvas 2D context unavailable');
    this.ctx = ctx;
    this.mode = GAME_MODES[opts.mode];
    this.difficulty = DIFFICULTY[opts.difficulty];
    this.usingGestures = !!opts.tracker?.ready;

    this.weapons = new WeaponSystem(this);
    this.health = new HealthSystem(this, this.player);
    this.score = new ScoreSystem(this, this.mode.id === 'time_attack' ? 1.6 : 2.5);
    this.abilities = new AbilitySystem(this);
    this.spawner = new SpawnManager(this);
    this.collisions = new CollisionManager(this);
    this.achievements = new AchievementSystem((id) => callbacks.onAchievement(id));
    this.waves = new WaveSystem(this);
    this.renderer = new Renderer(this);

    this.input.attach(canvas, opts.tracker?.ready ? opts.tracker : null);
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(canvas);
    this.resize();
    this.loop = new GameLoop(
      (dt) => this.update(dt),
      () => this.renderer.render(this.ctx),
    );
  }

  // ---- lifecycle ---------------------------------------------------------------
  start(): void {
    audio.setAmbience(true);
    this.loop.start();
  }

  destroy(): void {
    this.loop.stop();
    this.input.detach();
    this.resizeObserver.disconnect();
    audio.setAmbience(false);
  }

  setPaused(p: boolean): void {
    this.paused = p;
    this.weapons.setTrigger(false);
    this.input.clear();
  }

  private resize(): void {
    const rect = this.canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(320, rect.width);
    const h = Math.max(240, rect.height);
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.viewport.resize(w, h, dpr);
    this.renderer.invalidate();
  }

  // ---- accessors ---------------------------------------------------------------
  get aim(): { x: number; y: number } {
    return { x: this.input.aim.x * this.viewport.width, y: this.input.aim.y * this.viewport.height };
  }

  get infiniteAmmo(): boolean {
    return this.mode.infiniteAmmo;
  }

  // ---- feedback helpers --------------------------------------------------------
  message(text: string, tone: MessageTone = 'info'): void {
    this.callbacks.onMessage(text, tone);
  }

  banner(title: string, subtitle: string | undefined, tone: MessageTone): void {
    this.callbacks.onBanner(title, subtitle, tone);
  }

  floatText(text: string, x: number, y: number, color = '#fff', size = 20, life = 1): void {
    this.floatTexts.push({ text, x, y, color, size, life, maxLife: life, vy: -50 });
    if (this.floatTexts.length > 60) this.floatTexts.shift();
  }

  shake(amount: number): void {
    this.shakeAmount = Math.max(this.shakeAmount, amount);
  }

  emit(kind: ParticleKind, x: number, y: number, count: number, opts: Partial<Particle> & { speed?: number; colors?: string[] } = {}): void {
    const speed = opts.speed ?? 200;
    for (let i = 0; i < count && this.particles.length < MAX_PARTICLES; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = speed * (0.3 + Math.random() * 0.7);
      const life = opts.life ?? rand(0.4, 0.9);
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * v + (opts.vx ?? 0),
        vy: Math.sin(a) * v + (opts.vy ?? 0),
        life,
        maxLife: life,
        size: opts.size ?? rand(2, 5),
        color: opts.colors ? pick(opts.colors) : opts.color ?? '#7cff4f',
        gravity: opts.gravity ?? 600,
        kind,
        rot: Math.random() * 6,
        vr: rand(-10, 10),
        groundY: opts.groundY ?? 0,
      });
    }
  }

  // ---- main update -------------------------------------------------------------
  private update(dt: number): void {
    this.input.update(dt);
    if (this.paused || this.finished) {
      this.input.drain();
      return;
    }

    let sdt = dt;
    if (this.overTimer >= 0) {
      sdt = dt * 0.3; // dramatic slow motion
      this.overTimer -= dt;
      if (this.overTimer < 0) {
        this.finish();
        return;
      }
    }
    this.time += sdt;

    if (!this.over) for (const a of this.input.drain()) this.handleAction(a);
    else this.input.drain();

    this.weapons.update(sdt);
    this.abilities.update(sdt);
    this.player.update(sdt);
    this.score.update(sdt);
    if (!this.over) this.waves.update(sdt);

    for (const z of this.zombies) this.updateZombie(z, sdt);
    this.updatePendingExplosions(sdt);
    this.updateProjectiles(sdt);
    this.updateSpit(sdt);
    this.updateEffects(sdt);
    this.zombies = this.zombies.filter((z) => z.state !== 'dead');

    // Dodge camera swing
    const dodge = this.player.dodgeTimer;
    this.viewport.camX = dodge > 0 ? -this.player.dodgeDir * this.viewport.width * 0.11 * Math.sin(Math.PI * (1 - dodge / ABILITIES.dodge.duration)) : 0;

    this.updateHitboxes();
    const a = this.aim;
    const target = this.collisions.zombieAt(a.x, a.y);
    this.aimTarget = target?.zombie ?? null;
    this.aimTargetHead = target?.headshot ?? false;

    this.shakeAmount *= Math.exp(-8 * dt);
    this.flash = Math.max(0, this.flash - dt * 1.5);
    this.acidSplat = Math.max(0, this.acidSplat - dt);
    this.hitMarker = Math.max(0, this.hitMarker - dt);

    this.ambient(sdt);

    this.hudTimer -= dt;
    if (this.hudTimer <= 0) {
      this.hudTimer = 0.1;
      this.publishHud();
    }
  }

  private handleAction(a: InputAction): void {
    if (typeof a === 'object') {
      this.weapons.switchTo(a.switchTo);
      return;
    }
    switch (a) {
      case 'shoot_start':
        this.weapons.setTrigger(true);
        break;
      case 'shoot_end':
        this.weapons.setTrigger(false);
        break;
      case 'reload':
        this.weapons.reload(true);
        break;
      case 'shield':
        this.abilities.shield();
        break;
      case 'grenade':
        this.abilities.grenade();
        break;
      case 'switch_weapon':
        this.weapons.switchNext();
        break;
      case 'dodge_left':
        this.abilities.dodge(-1);
        break;
      case 'dodge_right':
        this.abilities.dodge(1);
        break;
      case 'freeze':
        this.abilities.freeze();
        break;
      case 'ultimate':
        this.abilities.ultimate();
        break;
    }
  }

  // ---- zombies -----------------------------------------------------------------
  private updateZombie(z: Zombie, dt: number): void {
    z.animTime += dt;
    z.stateTime += dt;
    z.hitFlash = Math.max(0, z.hitFlash - dt);
    z.attackAnim = Math.max(0, z.attackAnim - dt * 3);
    if (z.speech) {
      z.speech.time += dt;
      if (z.speech.time > z.speech.duration) z.speech = null;
    }

    if (z.state === 'dying') {
      z.deathTime += dt;
      z.z = Math.min(1.1, z.z + z.knock * dt);
      z.knock *= Math.exp(-5 * dt);
      if (z.deathTime > 1.4) z.setState('dead');
      return;
    }
    if (z.frozen > 0) {
      z.frozen -= dt;
      return;
    }
    if (z.knock) {
      z.z = Math.min(1.1, z.z + z.knock * dt);
      z.knock *= Math.exp(-6 * dt);
      if (Math.abs(z.knock) < 0.005) z.knock = 0;
    }
    if (z.isBoss) {
      updateBoss(z, dt, this);
      return;
    }

    switch (z.state) {
      case 'walk': {
        z.z -= z.speed * this.speedMul * dt;
        const wob = Math.sin(z.animTime * z.wobbleFreq) * z.wobbleAmp;
        z.x += (z.targetX + wob - z.x) * Math.min(1, dt * (z.type === 'fast' ? 2.5 : 0.8));
        z.behaviorTimer -= dt;
        if (z.behaviorTimer <= 0) {
          z.behaviorTimer = rand(4, 8);
          if (z.z > 0.3 && z.z < 0.9 && z.type !== 'exploding') {
            if (chance(FUNNY.danceChance * 1.5)) {
              z.setState('dance', 2.4);
              z.say(pick(ZOMBIE_SPEECH.dance), 1.6);
            } else if (chance(FUNNY.waveChance * 1.5)) {
              z.setState('wave', 1.8);
              z.say(pick(ZOMBIE_SPEECH.wave), 1.5);
            }
          }
        }
        if (z.z <= 0) {
          z.z = 0;
          z.setState('attack');
          z.attackTimer = 0.35;
        }
        break;
      }
      case 'dance':
      case 'wave':
      case 'laugh':
        if (z.stateTime > z.stateDuration) z.setState('walk');
        break;
      case 'attack': {
        if (z.z > 0.03) {
          z.setState('walk');
          break;
        }
        z.attackTimer -= dt;
        if (z.attackTimer <= 0) {
          z.attackTimer = z.attackInterval;
          this.zombieAttack(z);
        }
        break;
      }
      default:
        break;
    }
  }

  private zombieAttack(z: Zombie): void {
    const hb = z.hitbox;
    if (z.type === 'exploding') {
      this.killZombie(z, false, 'explosion', false);
      return;
    }
    z.attackAnim = 1;
    this.health.damage(z.damage, hb.headX, hb.bodyY + hb.bodyH * 0.3);
  }

  shieldBlock(x: number, y: number): void {
    this.floatText('BLOCKED!', x, y - 30, '#7dd3fc', 24, 0.8);
    this.explosions.push(new Explosion(x, y, 90, 'shield', 0.5));
    audio.play('shield', { rate: 1.6, volume: 0.5 });
    for (const z of this.zombies) if (z.alive && z.z < 0.12 && !z.isBoss) z.knock = Math.max(z.knock, 0.6);
  }

  damageZombie(z: Zombie, dmg: number, headshot: boolean, x: number, y: number, cause: KillCause): boolean {
    if (!z.alive) return false;
    const d = headshot ? dmg * (z.isBoss ? 1.5 : 2.2) : dmg;
    z.hp -= d;
    z.hitFlash = 0.08;
    if (!z.isBoss) z.knock += z.type === 'tank' ? 0.04 : cause === 'explosion' ? 0.35 : 0.1;

    const groundY = z.hitbox.footY + rand(-4, 8);
    this.emit('blood', x, y, headshot ? 14 : 7, { colors: ['#7cff4f', '#4caf2a', '#2f6b1a'], speed: 220, groundY, vy: -60 });
    this.floatText(String(Math.round(d)), x + rand(-12, 12), y - 10, headshot ? '#fde047' : '#ffffff', headshot ? 22 : 16, 0.6);
    audio.play('hit', { rate: rand(0.85, 1.2) });

    if (z.isBoss && z.boss) {
      audio.play('honk', { rate: rand(0.8, 1.3) });
      if (z.boss.hitLineCooldown <= 0) {
        z.say(pick(z.boss.def.hitLines), 1);
        z.boss.hitLineCooldown = 1.6;
      }
    } else if (z.hp > 0 && chance(0.06)) {
      z.say(pick(ZOMBIE_SPEECH.hit), 0.7);
    }

    if (z.hp <= 0) {
      this.killZombie(z, headshot, cause, true);
      return true;
    }
    return false;
  }

  killZombie(z: Zombie, headshot: boolean, cause: KillCause, award: boolean): void {
    if (!z.alive) return;
    const hb = z.hitbox;
    z.killedWhile = z.state;
    z.setState('dying');
    z.deathTime = 0;
    z.speech = null;
    z.frozen = 0;
    z.knock = cause === 'bullet' ? 0.15 : 0.4;

    this.emit('blood', hb.bodyX, hb.bodyY + hb.bodyH * 0.3, 16, { colors: ['#7cff4f', '#4caf2a', '#2f6b1a'], speed: 260, groundY: hb.footY + rand(-6, 10), vy: -120 });

    if (award) {
      const pts = this.score.addKill(z, headshot, cause !== 'bullet');
      this.floatText(`+${pts}`, hb.headX, hb.headY - 36 * Math.max(0.6, hb.scale), '#a3e635', headshot ? 28 : 22, 1.1);
      this.abilities.addCharge(ABILITIES.ultimate.chargePerKill + (headshot ? ABILITIES.ultimate.chargePerHeadshot : 0));
      const ach = this.achievements;
      ach.unlock('first_blood');
      if (this.score.headshots >= 10) ach.unlock('headhunter');
      if (this.score.combo >= 10) ach.unlock('combo10');
      if (z.killedWhile === 'dance') {
        ach.unlock('disco');
        this.emit('confetti', hb.headX, hb.headY, 30, { colors: ['#f472b6', '#facc15', '#60a5fa', '#4ade80'], speed: 300, gravity: 300, life: 1.4 });
        this.floatText('THE MUSIC STOPPED', hb.headX, hb.headY - 70, '#f472b6', 18);
      }
      if (z.killedWhile === 'wave') {
        ach.unlock('rude');
        this.floatText('RUDE!', hb.headX, hb.headY - 70, '#fb923c', 22);
      }
      if (z.costume !== 'none' && !z.isBoss && ++ach.costumeKills >= 5) ach.unlock('fashion');
      this.maybeDrop(z);
    }

    if (headshot && !z.isBoss) {
      z.headPopped = true;
      this.heads.push({
        x: hb.headX,
        y: hb.headY,
        vx: rand(-260, 260),
        vy: rand(-700, -500),
        rot: 0,
        vr: rand(-14, 14),
        r: hb.headR,
        skin: z.skin,
        life: 2.2,
        sunglasses: z.sunglasses,
      });
      this.emit('blood', hb.headX, hb.headY, 24, { colors: ['#7cff4f', '#bef264'], speed: 360, vy: -300, groundY: hb.footY });
      this.floatText(pick(HEADSHOT_LINES), hb.headX, hb.headY - 70 * Math.max(0.6, hb.scale), '#fde047', 30, 1.1);
      audio.play('headshot');
      this.hitMarkerHead = true;
    }

    if (z.type === 'exploding') {
      this.pendingExplosions.push({ x: z.x, z: z.z, delay: 0.12, radius: 0.36, damage: 100, hurtsPlayer: z.z < 0.2 ? z.damage : 0 });
    }

    if (z.isBoss) {
      this.flash = 0.6;
      this.shake(30);
      this.emit('confetti', hb.headX, hb.headY, 80, { colors: ['#f472b6', '#facc15', '#60a5fa', '#4ade80', '#f87171'], speed: 500, gravity: 350, life: 2 });
      this.waves.onBossDefeated(z);
    }
  }

  private maybeDrop(z: Zombie): void {
    if (z.isBoss) return;
    const lowHp = this.player.health < 50;
    let kind: Pickup['kind'] | null = null;
    if (!this.infiniteAmmo && chance(0.09)) kind = 'ammo';
    else if (chance(lowHp ? 0.09 : 0.035)) kind = 'medkit';
    if (!kind) return;
    this.pickups.push({ kind, x: z.x, z: Math.max(0.12, z.z), life: 8, screenX: 0, screenY: 0, screenR: 0 });
  }

  collectPickup(p: Pickup): void {
    this.pickups = this.pickups.filter((pk) => pk !== p);
    audio.play('pickup');
    if (p.kind === 'ammo') {
      this.weapons.addAmmo();
      this.floatText('+AMMO', p.screenX, p.screenY - 30, '#facc15', 24);
    } else {
      const healed = this.player.heal(25);
      this.floatText(`+${healed} HP`, p.screenX, p.screenY - 30, '#4ade80', 24);
    }
  }

  onReloadStarted(): void {
    let laughed = 0;
    for (const z of this.zombies) {
      if (laughed >= 3) break;
      if (z.alive && z.state === 'walk' && !z.isBoss && z.z < 0.85 && chance(FUNNY.laughOnReloadChance)) {
        z.setState('laugh', 1.3);
        z.say(pick(ZOMBIE_SPEECH.laugh), 1.2);
        laughed++;
      }
    }
    if (laughed) audio.play('laugh', { rate: rand(0.9, 1.15) });
    if (laughed && chance(0.2)) this.message(pick(RELOAD_TAUNTS), 'funny');
  }

  // ---- weapons & abilities -----------------------------------------------------
  fireWeapon(cfg: WeaponConfig): void {
    const id = ++this.shotSeq;
    const origin = this.renderer.muzzle;
    const a = this.aim;
    const spread = cfg.spread * (this.viewport.height / 1080);
    this.shotTracker.set(id, { pending: cfg.pellets, hit: false });
    for (let i = 0; i < cfg.pellets; i++) {
      const ang = Math.random() * Math.PI * 2;
      const rad = cfg.pellets > 1 ? Math.sqrt(Math.random()) * spread : Math.random() * spread * 0.5;
      const tx = a.x + Math.cos(ang) * rad;
      const ty = a.y + Math.sin(ang) * rad;
      const dist = Math.hypot(tx - origin.x, ty - origin.y);
      this.projectiles.push(new Projectile('bullet', origin.x, origin.y, tx, ty, 0.04 + dist / 9000, cfg.damage, id, cfg.id, cfg.farDamageMul));
    }
    this.shake(cfg.shake * 0.5);
    this.emit('shell', origin.x + 20, origin.y + 40, 1, { color: '#d4a541', speed: 120, vx: 220, vy: -260, size: 6, life: 0.7, gravity: 1400 });
  }

  throwGrenade(): void {
    const a = this.aim;
    const hit = this.collisions.zombieAt(a.x, a.y);
    const world = hit ? { x: hit.zombie.x, z: hit.zombie.z } : this.viewport.groundToWorld(a.x, Math.max(a.y, this.viewport.horizonY + 2));
    const o = this.renderer.muzzle;
    this.projectiles.push(new Projectile('grenade', o.x, o.y, a.x, a.y, 0.5, ABILITIES.grenade.damage, 0, null, 1, world));
    this.floatText('FIRE IN THE HOLE!', a.x, a.y - 60, '#facc15', 22);
  }

  freezeAll(duration: number): void {
    let n = 0;
    for (const z of this.zombies) {
      if (!z.alive) continue;
      z.frozen = z.isBoss ? duration * 0.5 : duration;
      n++;
      this.emit('ice', z.hitbox.bodyX, z.hitbox.bodyY + z.hitbox.bodyH / 2, 8, { colors: ['#e0f2fe', '#7dd3fc'], speed: 180, gravity: 300 });
    }
    for (const s of this.enemyProjectiles) s.dead = true;
    if (n >= 8) this.achievements.unlock('ice_ice');
    this.explosions.push(new Explosion(this.viewport.width / 2, this.viewport.height / 2, Math.max(this.viewport.width, this.viewport.height) * 0.7, 'ice', 0.8));
    this.floatText(n ? `FROZE ${n} ZOMBIE${n > 1 ? 'S' : ''}!` : 'BRRR… nobody to freeze', this.viewport.width / 2, this.viewport.height * 0.35, '#7dd3fc', 34, 1.4);
  }

  ultimateExplosion(): void {
    const W = this.viewport.width;
    const H = this.viewport.height;
    this.flash = 1.2;
    this.shake(40);
    this.explosions.push(new Explosion(W / 2, H * 0.55, Math.max(W, H), 'ultimate', 1.4));
    let killed = 0;
    for (const z of this.zombies) {
      if (!z.alive) continue;
      const hb = z.hitbox;
      if (z.isBoss) this.damageZombie(z, z.maxHp * 0.22, false, hb.bodyX, hb.bodyY + hb.bodyH / 2, 'ultimate');
      else {
        this.killZombie(z, false, 'ultimate', true);
        killed++;
      }
      this.emit('debris', hb.bodyX, hb.bodyY, 6, { colors: ['#fbbf24', '#f97316', '#525252'], speed: 500, gravity: 900 });
    }
    for (const s of this.enemyProjectiles) s.dead = true;
    this.achievements.unlock('ultimate');
    this.floatText('KA-BOOOOOM!', W / 2, H * 0.35, '#fde047', 64, 1.8);
    if (killed >= 3) this.message(`Ultimate obliterated ${killed} zombies!`, 'good');
  }

  bossSpit(z: Zombie): void {
    const hb = z.hitbox;
    const W = this.viewport.width;
    const H = this.viewport.height;
    const phase = z.boss?.phase ?? 1;
    this.enemyProjectiles.push(
      new EnemyProjectile(hb.headX, hb.headY + hb.headR * 0.5, W * rand(0.25, 0.75), H * rand(0.78, 0.92), 1.7 / (phase >= 3 ? 1.3 : 1), 10),
    );
    audio.play('spit');
  }

  destroySpit(s: EnemyProjectile): void {
    s.dead = true;
    this.explosions.push(new Explosion(s.x, s.y, s.radius * 2.5, 'acid', 0.4));
    this.emit('blood', s.x, s.y, 14, { colors: ['#a3e635', '#d9f99d'], speed: 260 });
    this.floatText('SPLAT! +25', s.x, s.y - 20, '#a3e635', 20);
    this.score.add(25);
  }

  explodeAt(wx: number, wz: number, radius: number, damage: number, hurtsPlayer: number): void {
    const vp = this.viewport;
    const pr = vp.project(wx, wz);
    const pix = radius * vp.unit * Math.max(0.25, pr.scale) * 1.6;
    this.explosions.push(new Explosion(pr.x, pr.y - pix * 0.35, pix, 'fire', 0.75));
    this.emit('smoke', pr.x, pr.y - pix * 0.3, 10, { color: 'rgba(60,55,60,0.5)', speed: 90, gravity: -40, size: pix * 0.25, life: 1.2 });
    this.emit('spark', pr.x, pr.y - pix * 0.3, 24, { colors: ['#fde047', '#fb923c'], speed: 600, gravity: 500, size: 3 });
    audio.play('explosion', { rate: rand(0.9, 1.1) });
    this.shake(16);

    let kills = 0;
    for (const { zombie, falloff } of this.collisions.zombiesInRadius(wx, wz, radius)) {
      if (!zombie.alive) continue;
      const hb = zombie.hitbox;
      if (this.damageZombie(zombie, damage * falloff, false, hb.bodyX, hb.bodyY + hb.bodyH * 0.4, 'explosion')) kills++;
    }
    if (kills >= 3) {
      this.achievements.unlock('chain_reaction');
      this.floatText(`${kills}x MULTI-KILL!`, pr.x, pr.y - pix, '#fb923c', 32, 1.4);
    }
    if (hurtsPlayer > 0 && wz < 0.22) this.health.damage(hurtsPlayer, pr.x, pr.y - 60);
  }

  // ---- per-frame updates -------------------------------------------------------
  private updatePendingExplosions(dt: number): void {
    if (!this.pendingExplosions.length) return;
    const ready: PendingExplosion[] = [];
    this.pendingExplosions = this.pendingExplosions.filter((p) => {
      p.delay -= dt;
      if (p.delay <= 0) {
        ready.push(p);
        return false;
      }
      return true;
    });
    for (const p of ready) this.explodeAt(p.x, p.z, p.radius, p.damage, p.hurtsPlayer);
  }

  private updateProjectiles(dt: number): void {
    for (const p of this.projectiles) {
      p.t += dt;
      if (p.t < p.duration || p.done) continue;
      p.done = true;
      if (p.kind === 'grenade') {
        if (p.world) this.explodeAt(p.world.x, p.world.z, ABILITIES.grenade.radius, p.damage, 0);
        continue;
      }
      const res = this.collisions.resolveBullet(p);
      if (!res) {
        this.emit('spark', p.toX, p.toY, 3, { color: '#d6d3d1', speed: 120, size: 2, life: 0.3 });
      } else if (res.kind === 'zombie') {
        this.hitMarker = 0.15;
        this.hitMarkerHead = res.headshot;
      }
      const tr = this.shotTracker.get(p.shotId);
      if (tr) {
        tr.pending--;
        if (res) tr.hit = true;
        if (tr.pending <= 0) {
          this.score.registerShot(tr.hit);
          this.shotTracker.delete(p.shotId);
        }
      }
    }
    this.projectiles = this.projectiles.filter((p) => !p.done);
  }

  private updateSpit(dt: number): void {
    if (!this.enemyProjectiles.length) return;
    const H = this.viewport.height;
    const frozen = this.abilities.freezeActive;
    for (const s of this.enemyProjectiles) {
      if (s.dead) continue;
      if (!frozen) s.t += dt;
      const p = s.progress;
      s.x = s.fromX + (s.toX - s.fromX) * p;
      s.y = s.fromY + (s.toY - s.fromY) * p - Math.sin(Math.PI * p) * H * 0.12;
      s.radius = (8 + 44 * Math.pow(p, 1.5)) * (H / 900);
      if (p >= 1) {
        s.dead = true;
        const dealt = this.health.damage(s.damage, s.x, s.y);
        if (dealt > 0) {
          this.acidSplat = 1.5;
          this.floatText('EWW, ACID!', s.x, s.y - 40, '#a3e635', 24);
        }
        this.explosions.push(new Explosion(s.x, s.y, s.radius * 3, 'acid', 0.5));
      }
    }
    this.enemyProjectiles = this.enemyProjectiles.filter((s) => !s.dead);
  }

  private updateEffects(dt: number): void {
    for (const e of this.explosions) e.t += dt;
    this.explosions = this.explosions.filter((e) => !e.done);

    for (const p of this.particles) {
      p.life -= dt;
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vr * dt;
      if (p.groundY && p.y > p.groundY && p.vy > 0) {
        p.y = p.groundY;
        p.vx = 0;
        p.vy = 0;
        p.gravity = 0;
        p.vr = 0;
      }
    }
    this.particles = this.particles.filter((p) => p.life > 0);

    for (const f of this.floatTexts) {
      f.life -= dt;
      f.y += f.vy * dt;
      f.vy *= Math.exp(-2 * dt);
    }
    this.floatTexts = this.floatTexts.filter((f) => f.life > 0);

    const floor = this.viewport.height * 0.95;
    for (const h of this.heads) {
      h.life -= dt;
      h.vy += 1500 * dt;
      h.x += h.vx * dt;
      h.y += h.vy * dt;
      h.rot += h.vr * dt;
      if (h.y > floor && h.vy > 0) {
        h.y = floor;
        h.vy *= -0.45;
        h.vx *= 0.7;
        h.vr *= 0.7;
      }
    }
    this.heads = this.heads.filter((h) => h.life > 0);

    const vp = this.viewport;
    for (const p of this.pickups) {
      p.life -= dt;
      const pr = vp.project(p.x, p.z);
      p.screenR = Math.max(12, 34 * pr.scale * (vp.height / 900));
      p.screenX = pr.x;
      p.screenY = pr.y - p.screenR * 1.4 - Math.abs(Math.sin(this.time * 3 + p.x * 5)) * p.screenR * 0.4;
    }
    this.pickups = this.pickups.filter((p) => p.life > 0);
  }

  private updateHitboxes(): void {
    for (const z of this.zombies) updateHitbox(z, this.viewport, this.time);
  }

  private ambient(dt: number): void {
    this.groanTimer -= dt;
    if (this.groanTimer <= 0) {
      this.groanTimer = rand(2, 5);
      if (this.zombies.some((z) => z.alive)) audio.play('groan', { rate: rand(0.7, 1.25), volume: rand(0.5, 1) });
    }
    this.emberTimer -= dt;
    if (this.emberTimer <= 0) {
      this.emberTimer = 0.12;
      const W = this.viewport.width;
      const H = this.viewport.height;
      this.emit('ember', rand(0, W), H * rand(0.6, 1), 1, { colors: ['#fb923c', '#f87171', '#fde68a'], speed: 30, vy: -60, gravity: -10, size: 2, life: rand(2, 4) });
    }
  }

  private publishHud(): void {
    const w = this.weapons;
    const slot = w.ammo[w.current];
    const bossZ = this.zombies.find((z) => z.isBoss && z.alive);
    const snap: HudSnapshot = {
      health: Math.ceil(this.player.health),
      maxHealth: this.player.maxHealth,
      score: this.score.score,
      wave: this.waves.wave,
      zombiesLeft: this.waves.zombiesLeft,
      combo: this.score.combo,
      multiplier: this.score.multiplier,
      weapon: w.current,
      ammo: slot.ammo,
      magSize: w.config.magSize,
      reserve: Number.isFinite(slot.reserve) ? slot.reserve : -1,
      infiniteAmmo: this.infiniteAmmo,
      reloadProgress: w.reloadProgress === null ? null : Math.round(w.reloadProgress * 20) / 20,
      abilities: this.abilities.hud(),
      ultimateCharge: Math.floor(this.abilities.ultimateCharge),
      timeLeft: this.waves.timeLeft === null ? null : Math.ceil(this.waves.timeLeft),
      boss: bossZ?.boss
        ? { name: bossZ.boss.def.name, title: bossZ.boss.def.title, hpPct: Math.max(0, Math.round((bossZ.hp / bossZ.maxHp) * 200) / 200), phase: bossZ.boss.phase }
        : null,
      handVisible: this.input.handVisible,
      countdown: this.waves.countdown,
    };
    const json = JSON.stringify(snap);
    if (json !== this.lastHudJson) {
      this.lastHudJson = json;
      this.callbacks.onHud(snap);
    }
  }

  // ---- game over ---------------------------------------------------------------
  endGame(victory: boolean, delay = 1.6): void {
    if (this.over) return;
    this.over = true;
    this.victory = victory;
    this.overTimer = delay;
    this.weapons.setTrigger(false);
    if (!victory) {
      audio.play('gameover');
      this.shake(20);
    } else if (this.mode.id === 'time_attack') {
      audio.play('victory');
    }
    this.publishHud();
  }

  private finish(): void {
    this.finished = true;
    const s = this.score;
    if (s.shotsFired >= 30 && s.accuracy >= 0.85) this.achievements.unlock('sharpshooter');
    if (s.shotsFired >= 300) this.achievements.unlock('trigger_happy');
    let wavesSurvived = this.waves.wave;
    if (this.mode.id === 'survival') wavesSurvived = this.waves.phase === 'intermission' ? this.waves.wave : Math.max(0, this.waves.wave - 1);
    if (this.mode.id === 'boss_battle') wavesSurvived = this.waves.bossesDefeated;
    const stats: GameStats = {
      mode: this.mode.id,
      score: s.score,
      kills: s.kills,
      wavesSurvived,
      shotsFired: s.shotsFired,
      shotsHit: s.shotsHit,
      accuracy: s.accuracy,
      headshots: s.headshots,
      bestCombo: s.bestCombo,
      bossesDefeated: this.waves.bossesDefeated,
      timeSurvived: this.time,
      victory: this.victory,
      achievements: [...this.achievements.thisRun],
    };
    audio.setAmbience(false);
    this.callbacks.onGameOver(stats);
  }
}
