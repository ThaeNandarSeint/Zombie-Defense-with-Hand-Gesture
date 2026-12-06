import type { WeaponId } from '../../types/game';
import type { Shooter } from './Shooter';

export type ProjectileKind = 'bullet' | 'grenade';

export class Projectile {
  t = 0;
  done = false;

  constructor(
    public kind: ProjectileKind,
    public fromX: number,
    public fromY: number,
    public toX: number,
    public toY: number,
    public duration: number,
    public damage: number,
    public shotId: number,
    public weapon: WeaponId | null,
    /** Damage multiplier applied to far targets (shotgun falloff). */
    public farDamageMul = 1,
    /** Explosion target in world space (grenades). */
    public world: { x: number; z: number } | null = null,
    /** Who fired it (kills and pickups are credited to them). */
    public owner: Shooter | null = null,
  ) {}

  get progress(): number {
    return Math.min(1, this.t / this.duration);
  }
}

/** Boss acid spit flying toward the player – can be shot down. */
export class EnemyProjectile {
  t = 0;
  dead = false;
  x: number;
  y: number;
  radius = 10;

  constructor(
    public fromX: number,
    public fromY: number,
    public toX: number,
    public toY: number,
    public duration: number,
    public damage: number,
  ) {
    this.x = fromX;
    this.y = fromY;
  }

  get progress(): number {
    return Math.min(1, this.t / this.duration);
  }
}
