import type { GameEngine } from '../game/engine/GameEngine';
import type { InputAction } from '../game/engine/InputManager';
import { WEAPON_ORDER } from '../game/config/weapons';
import type { GameStats, HudSnapshot, MessageTone, WeaponId } from '../types/game';
import type { GestureAction } from '../types/gesture';
import { audio } from '../utils/audio';
import { SNAPSHOT_HZ, type FxEvent, type InputMessage, type SnapshotMessage, type ZombieNet } from './protocol';
import { net, useNet } from './session';

const ACTIONS = new Set<GestureAction>(['shoot_start', 'shoot_end', 'reload', 'shield', 'grenade', 'switch_weapon', 'dodge_left', 'dodge_right', 'ultimate', 'freeze']);
const MAX_FX = 600;
/** Skip snapshots while this much is still waiting in the socket (slow link). */
const MAX_BUFFERED = 512 * 1024;

/** Rounds numbers while serialising: 3 decimals is sub-pixel for world and screen values. */
function round(_key: string, v: unknown): unknown {
  return typeof v === 'number' ? Math.round(v * 1000) / 1000 : v;
}

/** The guest is another browser: never trust its messages. */
function parseActions(raw: unknown): InputAction[] {
  if (!Array.isArray(raw)) return [];
  const out: InputAction[] = [];
  for (const a of raw.slice(0, 20)) {
    if (typeof a === 'string' && ACTIONS.has(a as GestureAction)) out.push(a as GestureAction);
    else if (a && typeof a === 'object' && WEAPON_ORDER.includes((a as { switchTo?: WeaponId }).switchTo as WeaponId)) {
      out.push({ switchTo: (a as { switchTo: WeaponId }).switchTo });
    }
  }
  return out;
}

/**
 * Online host side: feeds the guest's input into player 2 and streams the game
 * (snapshots + one-shot effects + HUD/messages) to the guest.
 */
export class NetHost {
  private pending: FxEvent[] = [];
  private snapTimer = 0;
  private hudTimer = 0;
  private offs: (() => void)[] = [];

  constructor(
    private engine: GameEngine,
    private run: number,
  ) {
    const remote = engine.shooters[1];
    this.offs.push(
      net.on('in', (msg: InputMessage) => {
        const ax = Number(msg.ax);
        const ay = Number(msg.ay);
        if (!Number.isFinite(ax) || !Number.isFinite(ay)) return;
        remote.usesGestures = msg.g === true;
        remote.input.applyRemote({ x: ax, y: ay }, msg.hv === true, parseActions(msg.a));
      }),
      // Teammate gone: stop their gun; the host plays on alone.
      useNet.subscribe((s, prev) => {
        if (prev.status === 'paired' && s.status !== 'paired') {
          remote.input.applyRemote(remote.input.aim, false, ['shoot_end']);
          engine.message(`${remote.style.name} disconnected – you're on your own!`, 'danger');
        }
      }),
    );
    audio.tap = (name, opts) => this.fx({ k: 'sound', name, rate: opts.rate, volume: opts.volume });
  }

  dispose(): void {
    this.offs.forEach((off) => off());
    if (audio.tap) audio.tap = null;
  }

  fx(e: FxEvent): void {
    if (!net.connected) return;
    this.pending.push(e);
    if (this.pending.length > MAX_FX) {
      // Under pressure drop particle bursts first; they're the least important.
      const i = this.pending.findIndex((p) => p.k === 'particles');
      this.pending.splice(i >= 0 ? i : 0, 1);
    }
  }

  message(text: string, tone: MessageTone): void {
    net.send({ t: 'msg', run: this.run, text, tone });
  }

  banner(title: string, subtitle: string | undefined, tone: MessageTone): void {
    net.send({ t: 'banner', run: this.run, title, subtitle, tone });
  }

  /** Sent when it changes, and once a second anyway so a late guest catches up. */
  hud(hud: HudSnapshot, changed: boolean): void {
    if (!changed && this.hudTimer > 0) return;
    this.hudTimer = 1;
    net.send({ t: 'hud', run: this.run, hud });
  }

  gameOver(stats: GameStats): void {
    this.flush();
    net.send({ t: 'over', run: this.run, stats });
  }

  tick(dt: number): void {
    this.hudTimer -= dt;
    this.snapTimer -= dt;
    if (this.snapTimer > 0) return;
    this.snapTimer = 1 / SNAPSHOT_HZ;
    this.flush();
  }

  private flush(): void {
    if (!net.connected || net.buffered > MAX_BUFFERED) return;
    const e = this.engine;
    const vp = e.viewport;
    const zombies: ZombieNet[] = e.zombies.map((z) => ({
      id: z.id,
      type: z.type,
      x: z.x,
      z: z.z,
      hp: z.hp,
      maxHp: z.maxHp,
      size: z.size,
      skin: z.skin,
      shirt: z.shirt,
      pants: z.pants,
      state: z.state,
      animTime: z.animTime,
      attackAnim: z.attackAnim,
      hitFlash: z.hitFlash,
      frozen: z.frozen,
      costume: z.costume,
      sunglasses: z.sunglasses,
      speech: z.speech,
      headPopped: z.headPopped,
      deathTime: z.deathTime,
      deathDir: z.deathDir,
      boss: z.boss ? { name: z.boss.def.name, level: z.boss.level, phase: z.boss.phase, action: z.boss.action, actionTime: z.boss.actionTime } : null,
    }));
    const snap: SnapshotMessage = {
      t: 'snap',
      run: this.run,
      h: vp.height,
      time: e.time,
      zombies,
      spit: e.enemyProjectiles.map((s) => ({ fromX: s.fromX, fromY: s.fromY, toX: s.toX, toY: s.toY, duration: s.duration, t: s.t })),
      pickups: e.pickups.map((p) => ({ kind: p.kind, x: p.x, z: p.z, life: p.life })),
      player: {
        health: e.player.health,
        maxHealth: e.player.maxHealth,
        hurtTimer: e.player.hurtTimer,
        dodgeTimer: e.player.dodgeTimer,
        dodgeDir: e.player.dodgeDir,
      },
      shieldTime: e.abilities.shieldTime,
      freezeTime: e.abilities.freezeTime,
      shooters: e.shooters.map((s) => ({
        ax: s.input.aim.x,
        ay: s.input.aim.y,
        weapon: s.weapons.current,
        reload: s.weapons.reloadProgress,
        switchAnim: s.weapons.switchAnim,
        hitMarker: s.hitMarker,
        hitMarkerHead: s.hitMarkerHead,
        handVisible: s.input.handVisible,
        gestures: s.usesGestures,
      })),
      flash: e.flash,
      acidSplat: e.acidSplat,
      camX: vp.camX / vp.width,
      over: e.over,
      victory: e.victory,
      fx: this.pending,
    };
    this.pending = [];
    net.sendRaw(JSON.stringify(snap, round));
  }
}
