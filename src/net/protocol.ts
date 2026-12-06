import type { GameModeId, GameStats, HudSnapshot, MessageTone, WeaponId } from '../types/game';
import type { Costume, ZombieState, ZombieType } from '../types/zombie';
import type { BossAction } from '../game/entities/Zombie';
import type { ExplosionKind } from '../game/entities/Explosion';
import type { ParticleKind, PickupKind } from '../game/entities/Effects';
import type { ProjectileKind } from '../game/entities/Projectile';
import type { InputAction } from '../game/engine/InputManager';

/**
 * Online co-op wire protocol. The host's browser runs the real game and streams
 * snapshots + one-shot effects to the guest, who renders them and sends back
 * only their input. Both sides must run the same build: the relay refuses to
 * pair clients whose PROTOCOL_VERSION differs.
 *
 * Screen-space values (particles, texts, explosions…) are in the host's pixels;
 * both canvases are locked to 16:9 online, so the guest just scales by its height.
 */
export const PROTOCOL_VERSION = 'zd-1';

/** Online play forces this canvas aspect ratio on both machines. */
export const ONLINE_ASPECT = 16 / 9;

/** Snapshots per second from the host. */
export const SNAPSHOT_HZ = 20;
/** Guest input messages per second (plus immediately on any discrete action). */
export const INPUT_HZ = 30;

// ---- relay control (server <-> client) ----------------------------------------
export type ServerMessage =
  | { t: 'hosted'; code: string }
  | { t: 'joined'; code: string; peer: string }
  | { t: 'peer_joined'; peer: string }
  | { t: 'peer_left' }
  | { t: 'error'; message: string };

// ---- lobby (peer <-> peer) -------------------------------------------------------
export type ControlChoice = 'gesture' | 'keyboard';

export type LobbyMessage =
  /** Host -> guest: the mode that will be played. */
  | { t: 'lobby'; mode: GameModeId }
  /** Guest -> host: ready (with how they'll play) or not. */
  | { t: 'ready'; ready: boolean }
  /** Host -> guest: a run starts (also sent on "play again"). */
  | { t: 'start'; mode: GameModeId; run: number };

// ---- in game -----------------------------------------------------------------------
/** Guest -> host. */
export interface InputMessage {
  t: 'in';
  /** Normalised aim 0..1. */
  ax: number;
  ay: number;
  /** Hand currently tracked. */
  hv: boolean;
  /** Playing with gestures (else mouse & keyboard). */
  g: boolean;
  a: InputAction[];
}

export interface ZombieNet {
  id: number;
  type: ZombieType;
  x: number;
  z: number;
  hp: number;
  maxHp: number;
  size: number;
  skin: string;
  shirt: string;
  pants: string;
  state: ZombieState;
  animTime: number;
  attackAnim: number;
  hitFlash: number;
  frozen: number;
  costume: Costume;
  sunglasses: boolean;
  speech: { text: string; time: number; duration: number } | null;
  headPopped: boolean;
  deathTime: number;
  deathDir: number;
  boss: { name: string; level: number; phase: number; action: BossAction; actionTime: number } | null;
}

export interface SpitNet {
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  duration: number;
  t: number;
}

export interface PickupNet {
  kind: PickupKind;
  x: number;
  z: number;
  life: number;
}

export interface ShooterNet {
  /** Normalised aim. */
  ax: number;
  ay: number;
  weapon: WeaponId;
  reload: number | null;
  switchAnim: number;
  hitMarker: number;
  hitMarkerHead: boolean;
  handVisible: boolean;
  gestures: boolean;
}

/** One-shot effects, replayed by the guest. Positions are host pixels. */
export type FxEvent =
  | { k: 'particles'; kind: ParticleKind; x: number; y: number; count: number; opts: ParticleOpts }
  | { k: 'text'; text: string; x: number; y: number; color: string; size: number; life: number }
  | { k: 'shake'; amount: number }
  | { k: 'explosion'; x: number; y: number; radius: number; kind: ExplosionKind; duration: number }
  | { k: 'head'; x: number; y: number; vx: number; vy: number; vr: number; r: number; skin: string; sunglasses: boolean }
  | { k: 'projectile'; kind: ProjectileKind; fromX: number; fromY: number; toX: number; toY: number; duration: number; weapon: WeaponId | null }
  | { k: 'fired'; shooter: number }
  | { k: 'sound'; name: string; rate?: number; volume?: number }
  | { k: 'achievement'; id: string };

export interface ParticleOpts {
  speed?: number;
  colors?: string[];
  color?: string;
  life?: number;
  size?: number;
  gravity?: number;
  vx?: number;
  vy?: number;
  groundY?: number;
}

/** Host -> guest, SNAPSHOT_HZ times a second. */
export interface SnapshotMessage {
  t: 'snap';
  run: number;
  /** Host viewport height (px), to scale screen-space values. */
  h: number;
  time: number;
  zombies: ZombieNet[];
  spit: SpitNet[];
  pickups: PickupNet[];
  player: { health: number; maxHealth: number; hurtTimer: number; dodgeTimer: number; dodgeDir: number };
  shieldTime: number;
  freezeTime: number;
  shooters: ShooterNet[];
  flash: number;
  acidSplat: number;
  /** Camera swing, as a fraction of host width. */
  camX: number;
  over: boolean;
  victory: boolean;
  fx: FxEvent[];
}

export type GameMessage =
  | InputMessage
  | SnapshotMessage
  | { t: 'hud'; run: number; hud: HudSnapshot }
  | { t: 'msg'; run: number; text: string; tone: MessageTone }
  | { t: 'banner'; run: number; title: string; subtitle?: string; tone: MessageTone }
  | { t: 'over'; run: number; stats: GameStats };

export type PeerMessage = LobbyMessage | GameMessage;
