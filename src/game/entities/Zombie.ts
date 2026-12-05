import type { BossDefinition, Costume, ZombieConfig, ZombieHitbox, ZombieState, ZombieType } from '../../types/zombie';
import { rand } from '../../utils/math';

let nextId = 1;

export type BossAction = 'enter' | 'idle' | 'spit' | 'summon' | 'charge' | 'retreat' | 'roar';

export interface BossState {
  def: BossDefinition;
  level: number;
  phase: number;
  action: BossAction;
  actionTime: number;
  nextActionIn: number;
  homeZ: number;
  spitsLeft: number;
  spitTimer: number;
  hitLineCooldown: number;
}

export interface Speech {
  text: string;
  time: number;
  duration: number;
}

export class Zombie {
  readonly id = nextId++;
  readonly type: ZombieType;
  x: number;
  z: number;
  hp: number;
  maxHp: number;
  speed: number;
  damage: number;
  attackInterval: number;
  points: number;
  size: number;
  skin: string;
  shirt: string;
  pants: string;

  state: ZombieState = 'walk';
  stateTime = 0;
  stateDuration = 0;
  animTime = rand(0, 10);
  attackTimer = 0;
  attackAnim = 0;
  hitFlash = 0;
  knock = 0;
  frozen = 0;
  targetX: number;
  wobbleAmp: number;
  wobbleFreq: number;
  behaviorTimer = rand(1.5, 5);

  costume: Costume = 'none';
  sunglasses = false;
  speech: Speech | null = null;

  headPopped = false;
  deathTime = 0;
  deathDir = Math.random() < 0.5 ? -1 : 1;
  /** What the zombie was doing when killed (for achievements). */
  killedWhile: ZombieState | null = null;

  boss: BossState | null = null;
  hitbox: ZombieHitbox = { headX: 0, headY: 0, headR: 0, bodyX: 0, bodyY: 0, bodyW: 0, bodyH: 0, footX: 0, footY: 0, scale: 0 };

  constructor(cfg: ZombieConfig, x: number, z: number) {
    this.type = cfg.type;
    this.x = x;
    this.z = z;
    this.hp = cfg.hp;
    this.maxHp = cfg.hp;
    this.speed = cfg.speed * rand(0.9, 1.1);
    this.damage = cfg.damage;
    this.attackInterval = cfg.attackInterval;
    this.points = cfg.points;
    this.size = cfg.size * rand(0.95, 1.05);
    this.skin = cfg.skin;
    this.shirt = cfg.shirt;
    this.pants = cfg.pants;
    // Zombies converge loosely toward the barricade, fast ones zig-zag.
    this.targetX = Math.max(-0.9, Math.min(0.9, x * 0.55 + rand(-0.35, 0.35)));
    this.wobbleAmp = cfg.type === 'fast' ? rand(0.25, 0.4) : rand(0.02, 0.08);
    this.wobbleFreq = cfg.type === 'fast' ? rand(2.2, 3.2) : rand(0.6, 1.2);
  }

  get alive(): boolean {
    return this.state !== 'dying' && this.state !== 'dead';
  }

  get isBoss(): boolean {
    return this.type === 'boss';
  }

  setState(state: ZombieState, duration = 0): void {
    this.state = state;
    this.stateTime = 0;
    this.stateDuration = duration;
  }

  say(text: string, duration = 1.4): void {
    this.speech = { text, time: 0, duration };
  }
}
