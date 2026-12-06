import type { HandTracker } from '../../computer-vision/handTracker';
import { NetGuest } from '../../net/NetGuest';
import { NetHost } from '../../net/NetHost';
import type { GameModeId, GameStats, HudSnapshot, MessageTone, PlayerHud } from '../../types/game';
import { audio } from '../../utils/audio';
import { chance, pick, rand } from '../../utils/math';
import { ABILITIES, COOP, DIFFICULTY, GAME_MODES, type Difficulty, type GameModeConfig } from '../config/gameModes';
import { COOP_KEYS, PLAYER_STYLES, SOLO_KEYS } from '../config/controls';
import { FUNNY } from '../config/zombies';
import { HEADSHOT_LINES, RELOAD_TAUNTS, ZOMBIE_SPEECH } from '../config/messages';
import type { WeaponConfig } from '../config/weapons';
import type { FlyingHead, FloatText, Particle, ParticleKind, Pickup } from '../entities/Effects';
import { Explosion } from '../entities/Explosion';
import { Player } from '../entities/Player';
import { EnemyProjectile, Projectile } from '../entities/Projectile';
import { Shooter } from '../entities/Shooter';
import type { Zombie } from '../entities/Zombie';
import { Renderer } from '../render/Renderer';
import { updateHitbox } from '../render/zombieArt';
import { AbilitySystem } from '../systems/AbilitySystem';
import { AchievementSystem } from '../systems/AchievementSystem';
import { updateBoss } from '../systems/BossAI';
import { HealthSystem } from '../systems/HealthSystem';
import { ScoreSystem } from '../systems/ScoreSystem';
import { WaveSystem } from '../systems/WaveSystem';
import { CollisionManager } from './CollisionManager';
import { GameLoop } from './GameLoop';
import type { InputAction } from './InputManager';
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
  /** 1 = solo, 2 = local co-op on one screen. Ignored online (always two players). */
  players: 1 | 2;
  /**
   * Online co-op: the host simulates the game for both players; the guest only
   * renders the host's snapshots and sends its input. `run` tags the messages.
   */
  net: { role: 'host' | 'guest'; run: number } | null;
}

type KillCause = 'bullet' | 'explosion' | 'ultimate';

interface PendingExplosion {
  x: number;
  z: number;
  delay: number;
  radius: number;
  damage: number;
  hurtsPlayer: number;
  by: Shooter | null;
}

const MAX_PARTICLES = 700;

export class GameEngine {
  readonly viewport = new Viewport();
  readonly mode: GameModeConfig;
  readonly difficulty: (typeof DIFFICULTY)[Difficulty];
  readonly usingGestures: boolean;
  readonly coop: boolean;
  /** Online role, or null for a local game. */
  readonly online: 'host' | 'guest' | null;
  /** The shooter this machine controls (online guest: P2). */
  readonly localShooter: Shooter;
  /** Shared by the team: one health pool, one dodge. */
  readonly player = new Player();
  /** One per player: input, crosshair, weapons. */
  readonly shooters: Shooter[];

  zombies: Zombie[] = [];
  projectiles: Projectile[] = [];
  enemyProjectiles: EnemyProjectile[] = [];
  explosions: Explosion[] = [];
  particles: Particle[] = [];
  floatTexts: FloatText[] = [];
  pickups: Pickup[] = [];
  heads: FlyingHead[] = [];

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
  paused = false;
  over = false;
  victory = false;

  private netHost: NetHost | null = null;
  private netGuest: NetGuest | null = null;
  private overTimer = -1;
  private finished = false;
  private shotSeq = 0;
  private shotTracker = new Map<number, { pending: number; hit: boolean; by: Shooter }>();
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
    this.online = opts.net?.role ?? null;
    this.coop = opts.players === 2 || this.online !== null;
    const diff = DIFFICULTY[opts.difficulty];
    this.difficulty = this.coop ? { ...diff, hp: diff.hp * COOP.hpMul, spawn: diff.spawn * COOP.spawnMul } : diff;
    this.usingGestures = !!opts.tracker?.ready;
    if (this.coop) this.player.maxHealth = this.player.health = COOP.maxHealth;

    this.shooters = this.coop
      ? [new Shooter(this, 0, PLAYER_STYLES[0], { x: 0.35, y: 0.5 }), new Shooter(this, 1, PLAYER_STYLES[1], { x: 0.65, y: 0.5 })]
      : [new Shooter(this, 0, PLAYER_STYLES[0], { x: 0.5, y: 0.5 })];
    this.localShooter = this.shooters[this.online === 'guest' ? 1 : 0];
    this.health = new HealthSystem(this, this.player);
    this.score = new ScoreSystem(this, this.mode.id === 'time_attack' ? 1.6 : 2.5);
    this.abilities = new AbilitySystem(this);
    this.spawner = new SpawnManager(this);
    this.collisions = new CollisionManager(this);
    this.achievements = new AchievementSystem(
      (id) => callbacks.onAchievement(id),
      (id) => this.netHost?.fx({ k: 'achievement', id }),
    );
    this.waves = new WaveSystem(this);
    this.renderer = new Renderer(this);

    const tracker = opts.tracker?.ready ? opts.tracker : null;
    if (this.online) {
      // One person per machine: the local player gets the whole keyboard, mouse and camera.
      tracker?.setPlayers(1);
      this.localShooter.input.attach(canvas, tracker, { player: 0, mouse: true, keys: SOLO_KEYS });
      this.localShooter.usesGestures = this.usingGestures;
    } else {
      tracker?.setPlayers(opts.players);
      for (const s of this.shooters) {
        s.input.attach(canvas, tracker, {
          player: s.index,
          mouse: s.index === 0,
          keys: this.coop ? COOP_KEYS[s.index] : SOLO_KEYS,
        });
        s.usesGestures = this.usingGestures;
      }
    }
    if (opts.net?.role === 'host') this.netHost = new NetHost(this, opts.net.run);
    if (opts.net?.role === 'guest') this.netGuest = new NetGuest(this, opts.net.run, callbacks);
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
    for (const s of this.shooters) s.input.detach();
    this.netHost?.dispose();
    this.netGuest?.dispose();
    this.resizeObserver.disconnect();
    audio.setAmbience(false);
  }

  setPaused(p: boolean): void {
    if (this.online) return; // the other player keeps playing; the pause menu is just an overlay
    this.paused = p;
    for (const s of this.shooters) {
      s.weapons.setTrigger(false);
      s.input.clear();
    }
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
  get infiniteAmmo(): boolean {
    return this.mode.infiniteAmmo;
  }

  /** "P2: " prefix for messages about one player in co-op, empty in solo. */
  who(s: Shooter | null): string {
    return this.coop && s ? `${s.style.name}: ` : '';
  }

  // ---- feedback helpers --------------------------------------------------------
  message(text: string, tone: MessageTone = 'info'): void {
    this.callbacks.onMessage(text, tone);
    this.netHost?.message(text, tone);
  }

  banner(title: string, subtitle: string | undefined, tone: MessageTone): void {
    this.callbacks.onBanner(title, subtitle, tone);
    this.netHost?.banner(title, subtitle, tone);
  }

  // Every one-shot visual goes through these helpers so the online host can replay them on the guest.
  addExplosion(e: Explosion): void {
    this.explosions.push(e);
    this.netHost?.fx({ k: 'explosion', x: e.x, y: e.y, radius: e.radius, kind: e.kind, duration: e.duration });
  }

  addHead(h: FlyingHead): void {
    this.heads.push(h);
    this.netHost?.fx({ k: 'head', x: h.x, y: h.y, vx: h.vx, vy: h.vy, vr: h.vr, r: h.r, skin: h.skin, sunglasses: h.sunglasses });
  }

  addProjectile(p: Projectile): void {
    this.projectiles.push(p);
    this.netHost?.fx({ k: 'projectile', kind: p.kind, fromX: p.fromX, fromY: p.fromY, toX: p.toX, toY: p.toY, duration: p.duration, weapon: p.weapon });
  }

  floatText(text: string, x: number, y: number, color = '#fff', size = 20, life = 1): void {
    this.netHost?.fx({ k: 'text', text, x, y, color, size, life });
    this.floatTexts.push({ text, x, y, color, size, life, maxLife: life, vy: -50 });
    if (this.floatTexts.length > 60) this.floatTexts.shift();
  }

  shake(amount: number): void {
    this.netHost?.fx({ k: 'shake', amount });
    this.shakeAmount = Math.max(this.shakeAmount, amount);
  }

  emit(kind: ParticleKind, x: number, y: number, count: number, opts: Partial<Particle> & { speed?: number; colors?: string[] } = {}): void {
    if (kind !== 'ember') {
      // Embers are ambient: the guest makes its own.
      const { speed: sp, colors, color, life, size, gravity, vx, vy, groundY } = opts;
      this.netHost?.fx({ k: 'particles', kind, x, y, count, opts: { speed: sp, colors, color, life, size, gravity, vx, vy, groundY } });
    }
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
    if (this.netGuest) {
      this.netGuest.update(dt);
      return;
    }
    for (const s of this.shooters) s.input.update(dt);
    if (this.paused || this.finished) {
      for (const s of this.shooters) s.input.drain();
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

    for (const s of this.shooters) {
      const actions = s.input.drain();
      if (!this.over) for (const a of actions) this.handleAction(a, s);
    }

    for (const s of this.shooters) s.weapons.update(sdt);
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
    for (const s of this.shooters) {
      const a = s.aim;
      const target = this.collisions.zombieAt(a.x, a.y);
      s.aimTarget = target?.zombie ?? null;
      s.aimTargetHead = target?.headshot ?? false;
      s.hitMarker = Math.max(0, s.hitMarker - dt);
    }

    this.shakeAmount *= Math.exp(-8 * dt);
    this.flash = Math.max(0, this.flash - dt * 1.5);
    this.acidSplat = Math.max(0, this.acidSplat - dt);

    this.ambient(sdt);

    this.hudTimer -= dt;
    if (this.hudTimer <= 0) {
      this.hudTimer = 0.1;
      this.publishHud();
    }
    this.netHost?.tick(dt);
  }

  /**
   * Online guest: advance only what is purely visual between host snapshots
   * (the host owns every gameplay decision).
   */
  updateMirror(dt: number): void {
    this.time += dt;
    this.player.update(dt);
    this.abilities.shieldTime = Math.max(0, this.abilities.shieldTime - dt);
    this.abilities.freezeTime = Math.max(0, this.abilities.freezeTime - dt);
    for (const s of this.shooters) s.weapons.updateVisuals(dt);

    for (const p of this.projectiles) {
      p.t += dt;
      if (p.t >= p.duration) p.done = true;
    }
    this.projectiles = this.projectiles.filter((p) => !p.done);

    const H = this.viewport.height;
    const frozen = this.abilities.freezeActive;
    for (const s of this.enemyProjectiles) {
      if (!frozen) s.t += dt;
      const p = s.progress;
      s.x = s.fromX + (s.toX - s.fromX) * p;
      s.y = s.fromY + (s.toY - s.fromY) * p - Math.sin(Math.PI * p) * H * 0.12;
      s.radius = (8 + 44 * Math.pow(p, 1.5)) * (H / 900);
      if (p >= 1) s.dead = true;
    }
    this.enemyProjectiles = this.enemyProjectiles.filter((s) => !s.dead);

    this.updateEffects(dt);
    this.updateHitboxes();
    for (const s of this.shooters) {
      const a = s.aim;
      const target = this.collisions.zombieAt(a.x, a.y);
      s.aimTarget = target?.zombie ?? null;
      s.aimTargetHead = target?.headshot ?? false;
      s.hitMarker = Math.max(0, s.hitMarker - dt);
    }
    this.shakeAmount *= Math.exp(-8 * dt);
    this.flash = Math.max(0, this.flash - dt * 1.5);
    this.acidSplat = Math.max(0, this.acidSplat - dt);
    this.ambient(dt, false);
  }

  /** Online guest: the host's run ended. */
  mirrorGameOver(victory: boolean): void {
    this.over = true;
    this.victory = victory;
    this.finished = true;
    audio.setAmbience(false);
  }

  private handleAction(a: InputAction, s: Shooter): void {
    if (typeof a === 'object') {
      s.weapons.switchTo(a.switchTo);
      return;
    }
    switch (a) {
      case 'shoot_start':
        s.weapons.setTrigger(true);
        break;
      case 'shoot_end':
        s.weapons.setTrigger(false);
        break;
      case 'reload':
        s.weapons.reload(true);
        break;
      case 'shield':
        this.abilities.shield(s);
        break;
      case 'grenade':
        this.abilities.grenade(s);
        break;
      case 'switch_weapon':
        s.weapons.switchNext();
        break;
      case 'dodge_left':
        this.abilities.dodge(-1);
        break;
      case 'dodge_right':
        this.abilities.dodge(1);
        break;
      case 'freeze':
        this.abilities.freeze(s);
        break;
      case 'ultimate':
        this.abilities.ultimate(s);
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
      this.killZombie(z, false, 'explosion', false, null);
      return;
    }
    z.attackAnim = 1;
    this.health.damage(z.damage, hb.headX, hb.bodyY + hb.bodyH * 0.3);
  }

  shieldBlock(x: number, y: number): void {
    this.floatText('BLOCKED!', x, y - 30, '#7dd3fc', 24, 0.8);
    this.addExplosion(new Explosion(x, y, 90, 'shield', 0.5));
    audio.play('shield', { rate: 1.6, volume: 0.5 });
    for (const z of this.zombies) if (z.alive && z.z < 0.12 && !z.isBoss) z.knock = Math.max(z.knock, 0.6);
  }

  damageZombie(z: Zombie, dmg: number, headshot: boolean, x: number, y: number, cause: KillCause, by: Shooter | null): boolean {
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
      this.killZombie(z, headshot, cause, true, by);
      return true;
    }
    return false;
  }

  /** `by` is the player credited with the kill (null: nobody, e.g. a zombie blowing itself up). */
  killZombie(z: Zombie, headshot: boolean, cause: KillCause, award: boolean, by: Shooter | null): void {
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
      if (by) {
        by.kills++;
        if (headshot) by.headshots++;
        by.points += pts;
      }
      const ptsColor = this.coop && by ? by.style.color : '#a3e635';
      this.floatText(`+${pts}`, hb.headX, hb.headY - 36 * Math.max(0.6, hb.scale), ptsColor, headshot ? 28 : 22, 1.1);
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
      this.addHead({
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
      if (by) by.hitMarkerHead = true;
    }

    if (z.type === 'exploding') {
      // Chain kills from the blast go to whoever popped the exploder.
      this.pendingExplosions.push({ x: z.x, z: z.z, delay: 0.12, radius: 0.36, damage: 100, hurtsPlayer: z.z < 0.2 ? z.damage : 0, by: award ? by : null });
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

  collectPickup(p: Pickup, by: Shooter | null): void {
    this.pickups = this.pickups.filter((pk) => pk !== p);
    audio.play('pickup');
    if (p.kind === 'ammo') {
      // Ammo goes to whoever shot the crate; health is shared anyway.
      for (const s of by ? [by] : this.shooters) s.weapons.addAmmo();
      this.floatText(`${this.who(by)}+AMMO`, p.screenX, p.screenY - 30, '#facc15', 24);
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
  fireWeapon(cfg: WeaponConfig, s: Shooter): void {
    const id = ++this.shotSeq;
    const origin = s.muzzle;
    const a = s.aim;
    const spread = cfg.spread * (this.viewport.height / 1080);
    this.shotTracker.set(id, { pending: cfg.pellets, hit: false, by: s });
    for (let i = 0; i < cfg.pellets; i++) {
      const ang = Math.random() * Math.PI * 2;
      const rad = cfg.pellets > 1 ? Math.sqrt(Math.random()) * spread : Math.random() * spread * 0.5;
      const tx = a.x + Math.cos(ang) * rad;
      const ty = a.y + Math.sin(ang) * rad;
      const dist = Math.hypot(tx - origin.x, ty - origin.y);
      this.addProjectile(new Projectile('bullet', origin.x, origin.y, tx, ty, 0.04 + dist / 9000, cfg.damage, id, cfg.id, cfg.farDamageMul, null, s));
    }
    this.netHost?.fx({ k: 'fired', shooter: s.index });
    this.shake(cfg.shake * 0.5);
    this.emit('shell', origin.x + 20, origin.y + 40, 1, { color: '#d4a541', speed: 120, vx: 220, vy: -260, size: 6, life: 0.7, gravity: 1400 });
  }

  throwGrenade(s: Shooter): void {
    const a = s.aim;
    const hit = this.collisions.zombieAt(a.x, a.y);
    const world = hit ? { x: hit.zombie.x, z: hit.zombie.z } : this.viewport.groundToWorld(a.x, Math.max(a.y, this.viewport.horizonY + 2));
    const o = s.muzzle;
    this.addProjectile(new Projectile('grenade', o.x, o.y, a.x, a.y, 0.5, ABILITIES.grenade.damage, 0, null, 1, world, s));
    this.floatText(`${this.who(s)}FIRE IN THE HOLE!`, a.x, a.y - 60, '#facc15', 22);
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
    this.addExplosion(new Explosion(this.viewport.width / 2, this.viewport.height / 2, Math.max(this.viewport.width, this.viewport.height) * 0.7, 'ice', 0.8));
    this.floatText(n ? `FROZE ${n} ZOMBIE${n > 1 ? 'S' : ''}!` : 'BRRR… nobody to freeze', this.viewport.width / 2, this.viewport.height * 0.35, '#7dd3fc', 34, 1.4);
  }

  ultimateExplosion(by: Shooter): void {
    const W = this.viewport.width;
    const H = this.viewport.height;
    this.flash = 1.2;
    this.shake(40);
    this.addExplosion(new Explosion(W / 2, H * 0.55, Math.max(W, H), 'ultimate', 1.4));
    // The co-op ultimate is a team move (both players raise a hand): nobody gets personal credit.
    const credit = this.coop ? null : by;
    let killed = 0;
    for (const z of this.zombies) {
      if (!z.alive) continue;
      const hb = z.hitbox;
      if (z.isBoss) this.damageZombie(z, z.maxHp * 0.22, false, hb.bodyX, hb.bodyY + hb.bodyH / 2, 'ultimate', credit);
      else {
        this.killZombie(z, false, 'ultimate', true, credit);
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

  destroySpit(s: EnemyProjectile, by: Shooter | null): void {
    s.dead = true;
    this.addExplosion(new Explosion(s.x, s.y, s.radius * 2.5, 'acid', 0.4));
    this.emit('blood', s.x, s.y, 14, { colors: ['#a3e635', '#d9f99d'], speed: 260 });
    this.floatText('SPLAT! +25', s.x, s.y - 20, '#a3e635', 20);
    this.score.add(25);
    if (by) by.points += 25;
  }

  explodeAt(wx: number, wz: number, radius: number, damage: number, hurtsPlayer: number, by: Shooter | null): void {
    const vp = this.viewport;
    const pr = vp.project(wx, wz);
    const pix = radius * vp.unit * Math.max(0.25, pr.scale) * 1.6;
    this.addExplosion(new Explosion(pr.x, pr.y - pix * 0.35, pix, 'fire', 0.75));
    this.emit('smoke', pr.x, pr.y - pix * 0.3, 10, { color: 'rgba(60,55,60,0.5)', speed: 90, gravity: -40, size: pix * 0.25, life: 1.2 });
    this.emit('spark', pr.x, pr.y - pix * 0.3, 24, { colors: ['#fde047', '#fb923c'], speed: 600, gravity: 500, size: 3 });
    audio.play('explosion', { rate: rand(0.9, 1.1) });
    this.shake(16);

    let kills = 0;
    for (const { zombie, falloff } of this.collisions.zombiesInRadius(wx, wz, radius)) {
      if (!zombie.alive) continue;
      const hb = zombie.hitbox;
      if (this.damageZombie(zombie, damage * falloff, false, hb.bodyX, hb.bodyY + hb.bodyH * 0.4, 'explosion', by)) kills++;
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
    for (const p of ready) this.explodeAt(p.x, p.z, p.radius, p.damage, p.hurtsPlayer, p.by);
  }

  private updateProjectiles(dt: number): void {
    for (const p of this.projectiles) {
      p.t += dt;
      if (p.t < p.duration || p.done) continue;
      p.done = true;
      if (p.kind === 'grenade') {
        if (p.world) this.explodeAt(p.world.x, p.world.z, ABILITIES.grenade.radius, p.damage, 0, p.owner);
        continue;
      }
      const res = this.collisions.resolveBullet(p);
      if (!res) {
        this.emit('spark', p.toX, p.toY, 3, { color: '#d6d3d1', speed: 120, size: 2, life: 0.3 });
      } else if (res.kind === 'zombie' && p.owner) {
        p.owner.hitMarker = 0.15;
        p.owner.hitMarkerHead = res.headshot;
      }
      const tr = this.shotTracker.get(p.shotId);
      if (tr) {
        tr.pending--;
        if (res) tr.hit = true;
        if (tr.pending <= 0) {
          this.score.registerShot(tr.hit);
          tr.by.shotsFired++;
          if (tr.hit) tr.by.shotsHit++;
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
        this.addExplosion(new Explosion(s.x, s.y, s.radius * 3, 'acid', 0.5));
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

  private ambient(dt: number, groans = true): void {
    this.groanTimer -= dt;
    if (groans && this.groanTimer <= 0) {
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
    const players: PlayerHud[] = this.shooters.map((s) => {
      const w = s.weapons;
      const slot = w.ammo[w.current];
      return {
        name: s.style.name,
        color: s.style.color,
        weapon: w.current,
        ammo: slot.ammo,
        magSize: w.config.magSize,
        reserve: Number.isFinite(slot.reserve) ? slot.reserve : -1,
        reloadProgress: w.reloadProgress === null ? null : Math.round(w.reloadProgress * 20) / 20,
        handVisible: s.input.handVisible,
        gestures: s.usesGestures,
        kills: s.kills,
      };
    });
    const bossZ = this.zombies.find((z) => z.isBoss && z.alive);
    const snap: HudSnapshot = {
      health: Math.ceil(this.player.health),
      maxHealth: this.player.maxHealth,
      score: this.score.score,
      wave: this.waves.wave,
      zombiesLeft: this.waves.zombiesLeft,
      combo: this.score.combo,
      multiplier: this.score.multiplier,
      players,
      infiniteAmmo: this.infiniteAmmo,
      abilities: this.abilities.hud(),
      ultimateCharge: Math.floor(this.abilities.ultimateCharge),
      timeLeft: this.waves.timeLeft === null ? null : Math.ceil(this.waves.timeLeft),
      boss: bossZ?.boss
        ? { name: bossZ.boss.def.name, title: bossZ.boss.def.title, hpPct: Math.max(0, Math.round((bossZ.hp / bossZ.maxHp) * 200) / 200), phase: bossZ.boss.phase }
        : null,
      countdown: this.waves.countdown,
    };
    const json = JSON.stringify(snap);
    if (json !== this.lastHudJson) {
      this.lastHudJson = json;
      this.callbacks.onHud(snap);
      this.netHost?.hud(snap, true);
    } else {
      this.netHost?.hud(snap, false);
    }
  }

  // ---- game over ---------------------------------------------------------------
  endGame(victory: boolean, delay = 1.6): void {
    if (this.over) return;
    this.over = true;
    this.victory = victory;
    this.overTimer = delay;
    for (const s of this.shooters) s.weapons.setTrigger(false);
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
      players: this.shooters.map((p) => ({
        name: p.style.name,
        color: p.style.color,
        points: p.points,
        kills: p.kills,
        headshots: p.headshots,
        accuracy: p.accuracy,
      })),
    };
    audio.setAmbience(false);
    this.netHost?.gameOver(stats);
    this.callbacks.onGameOver(stats);
  }
}
