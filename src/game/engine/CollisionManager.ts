import type { Projectile } from '../entities/Projectile';
import type { Zombie } from '../entities/Zombie';
import type { GameEngine } from './GameEngine';

export type HitResult = { kind: 'zombie'; zombie: Zombie; headshot: boolean } | { kind: 'spit' } | { kind: 'pickup' } | null;

export class CollisionManager {
  constructor(private engine: GameEngine) {}

  /** Which zombie (if any) is under a screen point. Nearest zombies block farther ones. */
  zombieAt(x: number, y: number, headTolerance = 1.15): { zombie: Zombie; headshot: boolean } | null {
    let best: { zombie: Zombie; headshot: boolean } | null = null;
    let bestZ = Infinity;
    for (const z of this.engine.zombies) {
      if (!z.alive || z.z >= bestZ) continue;
      const hb = z.hitbox;
      const headHit = !z.headPopped && Math.hypot(x - hb.headX, y - hb.headY) < hb.headR * headTolerance;
      const bodyHit = Math.abs(x - hb.bodyX) < hb.bodyW / 2 && y >= hb.bodyY && y <= hb.bodyY + hb.bodyH;
      if (headHit || bodyHit) {
        best = { zombie: z, headshot: headHit };
        bestZ = z.z;
      }
    }
    return best;
  }

  /** Resolve a bullet arriving at its target point. */
  resolveBullet(p: Projectile): HitResult {
    const eng = this.engine;
    const { toX: x, toY: y } = p;

    for (const s of eng.enemyProjectiles) {
      if (!s.dead && Math.hypot(x - s.x, y - s.y) < s.radius + 10) {
        eng.destroySpit(s, p.owner);
        return { kind: 'spit' };
      }
    }

    for (const pk of eng.pickups) {
      if (Math.hypot(x - pk.screenX, y - pk.screenY) < pk.screenR * 1.3) {
        eng.collectPickup(pk, p.owner);
        return { kind: 'pickup' };
      }
    }

    const hit = this.zombieAt(x, y);
    if (!hit) return null;
    const falloff = 1 + (p.farDamageMul - 1) * Math.min(1, hit.zombie.z);
    eng.damageZombie(hit.zombie, p.damage * falloff, hit.headshot, x, y, 'bullet', p.owner);
    return { kind: 'zombie', zombie: hit.zombie, headshot: hit.headshot };
  }

  /** Zombies inside a world-space blast radius (ground plane, depth weighted). */
  zombiesInRadius(wx: number, wz: number, radius: number): { zombie: Zombie; falloff: number }[] {
    const out: { zombie: Zombie; falloff: number }[] = [];
    for (const z of this.engine.zombies) {
      if (!z.alive) continue;
      const d = Math.hypot((z.x - wx) * 0.5, z.z - wz);
      if (d < radius) out.push({ zombie: z, falloff: 1 - (d / radius) * 0.5 });
    }
    return out;
  }
}
