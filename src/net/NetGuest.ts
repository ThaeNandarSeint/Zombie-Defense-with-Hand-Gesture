import { WEAPONS } from '../game/config/weapons';
import { BOSSES } from '../game/config/zombies';
import type { EngineCallbacks, GameEngine } from '../game/engine/GameEngine';
import type { InputAction } from '../game/engine/InputManager';
import { EnemyProjectile, Projectile } from '../game/entities/Projectile';
import { Explosion } from '../game/entities/Explosion';
import { Zombie } from '../game/entities/Zombie';
import type { SoundName } from '../utils/audio';
import { audio } from '../utils/audio';
import { INPUT_HZ, type FxEvent, type SnapshotMessage, type ZombieNet } from './protocol';
import { net } from './session';

/** How quickly mirrored positions catch up with the latest snapshot (per second). */
const FOLLOW_RATE = 14;

/**
 * Online guest side: the engine stops simulating and instead mirrors the host's
 * snapshots, replays its effects and sends this player's input back.
 */
export class NetGuest {
  private latest: SnapshotMessage | null = null;
  private targets = new Map<number, { x: number; z: number }>();
  private remoteAim: { x: number; y: number } | null = null;
  private inputTimer = 0;
  private queued: InputAction[] = [];
  private lastSent = '';
  private offs: (() => void)[] = [];

  constructor(
    private engine: GameEngine,
    private run: number,
    callbacks: EngineCallbacks,
  ) {
    const mine = (m: { run: number }) => m.run === this.run;
    this.offs.push(
      net.on('snap', (m) => {
        if (!mine(m)) return;
        // Effects must never be skipped even if two snapshots land in one frame.
        if (this.latest) m.fx = [...this.latest.fx, ...m.fx];
        this.latest = m;
      }),
      net.on('hud', (m) => mine(m) && callbacks.onHud(m.hud)),
      net.on('msg', (m) => mine(m) && callbacks.onMessage(String(m.text), m.tone)),
      net.on('banner', (m) => mine(m) && callbacks.onBanner(String(m.title), m.subtitle, m.tone)),
      net.on('over', (m) => {
        if (!mine(m)) return;
        this.apply(); // final effects (achievements) first
        engine.mirrorGameOver(m.stats.victory);
        // Achievements are per device: show the ones *this* player unlocked.
        callbacks.onGameOver({ ...m.stats, achievements: [...engine.achievements.thisRun] });
      }),
    );
  }

  dispose(): void {
    this.offs.forEach((off) => off());
  }

  update(dt: number): void {
    const e = this.engine;
    const me = e.localShooter;
    me.input.update(dt);
    if (!e.over) this.sendInput(dt, me.input.drain());
    else me.input.drain();

    this.apply();
    this.follow(dt);
    e.updateMirror(dt);
  }

  private sendInput(dt: number, actions: InputAction[]): void {
    this.queued.push(...actions);
    this.inputTimer -= dt;
    if (!this.queued.length && this.inputTimer > 0) return;
    const input = this.engine.localShooter.input;
    const msg = {
      t: 'in' as const,
      ax: Math.round(input.aim.x * 10000) / 10000,
      ay: Math.round(input.aim.y * 10000) / 10000,
      hv: input.handVisible,
      g: this.engine.localShooter.usesGestures,
      a: this.queued,
    };
    this.queued = [];
    this.inputTimer = 1 / INPUT_HZ;
    // A still crosshair with nothing to do needn't be resent every tick.
    const key = `${msg.ax},${msg.ay},${msg.hv}`;
    if (!msg.a.length && key === this.lastSent) return;
    this.lastSent = key;
    net.send(msg);
  }

  /** Smoothly move mirrored zombies and the teammate's crosshair toward the latest snapshot. */
  private follow(dt: number): void {
    const k = Math.min(1, dt * FOLLOW_RATE);
    for (const z of this.engine.zombies) {
      z.animTime += dt;
      const t = this.targets.get(z.id);
      if (!t) continue;
      z.x += (t.x - z.x) * k;
      z.z += (t.z - z.z) * k;
    }
    const other = this.engine.shooters[0];
    if (this.remoteAim) {
      other.input.aim = {
        x: other.input.aim.x + (this.remoteAim.x - other.input.aim.x) * k,
        y: other.input.aim.y + (this.remoteAim.y - other.input.aim.y) * k,
      };
    }
  }

  private apply(): void {
    const snap = this.latest;
    if (!snap) return;
    this.latest = null;
    const e = this.engine;
    const vp = e.viewport;
    const scale = vp.height / Math.max(1, snap.h);

    e.time = snap.time;
    this.applyZombies(snap.zombies);

    e.enemyProjectiles = snap.spit.map((s) => {
      const p = new EnemyProjectile(s.fromX * scale, s.fromY * scale, s.toX * scale, s.toY * scale, s.duration, 0);
      p.t = s.t;
      return p;
    });
    e.pickups = snap.pickups.map((p) => ({ ...p, screenX: 0, screenY: 0, screenR: 0 }));

    Object.assign(e.player, snap.player);
    e.abilities.shieldTime = snap.shieldTime;
    e.abilities.freezeTime = snap.freezeTime;
    e.flash = Math.max(e.flash, snap.flash);
    e.acidSplat = snap.acidSplat;
    vp.camX = snap.camX * vp.width;
    if (!e.over) {
      e.over = snap.over; // red "eaten" overlay during the host's slow-motion ending
      e.victory = snap.victory;
    }

    snap.shooters.forEach((n, i) => {
      const s = e.shooters[i];
      if (!s) return;
      const w = s.weapons;
      w.current = WEAPONS[n.weapon] ? n.weapon : w.current;
      w.reloadTimer = n.reload === null ? 0 : (1 - n.reload) * w.config.reloadTime;
      w.switchAnim = n.switchAnim;
      s.hitMarker = n.hitMarker;
      s.hitMarkerHead = n.hitMarkerHead;
      if (s !== e.localShooter) {
        // Our own crosshair stays local (no lag); the teammate's follows the host.
        this.remoteAim = { x: n.ax, y: n.ay };
        s.input.handVisible = n.handVisible;
        s.usesGestures = n.gestures;
      }
    });

    for (const fx of snap.fx) this.replay(fx, scale);
  }

  private applyZombies(list: ZombieNet[]): void {
    const e = this.engine;
    const existing = new Map(e.zombies.map((z) => [z.id, z]));
    this.targets.clear();
    e.zombies = list.map((n) => {
      let z = existing.get(n.id);
      if (!z) {
        z = new Zombie(
          { type: n.type, name: '', hp: n.maxHp, speed: 0, damage: 0, attackInterval: 1, points: 0, size: n.size, skin: n.skin, shirt: n.shirt, pants: n.pants },
          n.x,
          n.z,
        );
      }
      const { x, z: depth, boss, ...rest } = n;
      Object.assign(z, rest);
      this.targets.set(n.id, { x, z: depth });
      if (boss) {
        const def = BOSSES.find((b) => b.name === boss.name) ?? BOSSES[0];
        z.boss = {
          def,
          level: boss.level,
          phase: boss.phase,
          action: boss.action,
          actionTime: boss.actionTime,
          nextActionIn: 0,
          homeZ: depth,
          spitsLeft: 0,
          spitTimer: 0,
          hitLineCooldown: 0,
        };
      } else z.boss = null;
      return z;
    });
  }

  private replay(fx: FxEvent, k: number): void {
    const e = this.engine;
    switch (fx.k) {
      case 'particles': {
        const o = fx.opts;
        const s = (v: number | undefined) => (v === undefined ? undefined : v * k);
        e.emit(fx.kind, fx.x * k, fx.y * k, Math.min(fx.count, 80), {
          ...o,
          speed: s(o.speed),
          size: s(o.size),
          gravity: s(o.gravity),
          vx: s(o.vx),
          vy: s(o.vy),
          groundY: s(o.groundY),
        });
        break;
      }
      case 'text':
        e.floatText(String(fx.text), fx.x * k, fx.y * k, fx.color, fx.size, fx.life);
        break;
      case 'shake':
        e.shake(fx.amount);
        break;
      case 'explosion':
        e.addExplosion(new Explosion(fx.x * k, fx.y * k, fx.radius * k, fx.kind, fx.duration));
        break;
      case 'head':
        e.addHead({ x: fx.x * k, y: fx.y * k, vx: fx.vx * k, vy: fx.vy * k, rot: 0, vr: fx.vr, r: fx.r * k, skin: fx.skin, life: 2.2, sunglasses: fx.sunglasses });
        break;
      case 'projectile':
        e.addProjectile(new Projectile(fx.kind, fx.fromX * k, fx.fromY * k, fx.toX * k, fx.toY * k, fx.duration, 0, 0, fx.weapon));
        break;
      case 'fired': {
        const w = e.shooters[fx.shooter]?.weapons;
        if (w) {
          w.recoil = 1;
          w.muzzleFlash = 0.06;
        }
        break;
      }
      case 'sound':
        audio.play(fx.name as SoundName, { rate: fx.rate, volume: fx.volume });
        break;
      case 'achievement':
        e.achievements.unlock(String(fx.id));
        break;
    }
  }
}
