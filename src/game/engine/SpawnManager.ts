import type { BossDefinition, ZombieType } from '../../types/zombie';
import { chance, pick, rand } from '../../utils/math';
import { COSTUMES, FUNNY, ZOMBIES } from '../config/zombies';
import { Zombie } from '../entities/Zombie';
import type { GameEngine } from './GameEngine';

export interface SpawnOptions {
  x?: number;
  z?: number;
  boss?: BossDefinition;
  bossLevel?: number;
  hpScale?: number;
}

export class SpawnManager {
  constructor(private engine: GameEngine) {}

  spawn(type: ZombieType, opts: SpawnOptions = {}): Zombie {
    const eng = this.engine;
    let x = opts.x;
    let z = opts.z;
    if (x === undefined || z === undefined) {
      if (type !== 'boss' && chance(0.28)) {
        // Shamble in from the side streets.
        x = (chance(0.5) ? -1 : 1) * rand(1.5, 1.8);
        z = rand(0.45, 0.8);
      } else {
        x = rand(-1.25, 1.25);
        z = rand(1.0, 1.08);
      }
    }

    const zombie = new Zombie(ZOMBIES[type], x, z);
    const hpScale = (opts.hpScale ?? 1) * eng.difficulty.hp;
    zombie.maxHp = Math.round(zombie.maxHp * hpScale);
    zombie.hp = zombie.maxHp;
    zombie.speed *= eng.difficulty.speed;

    if (type === 'boss' && opts.boss) {
      const def = opts.boss;
      zombie.maxHp = Math.round(def.hp * hpScale);
      zombie.hp = zombie.maxHp;
      zombie.skin = def.skin;
      zombie.shirt = def.shirt;
      zombie.costume = def.costume;
      zombie.targetX = 0;
      zombie.boss = {
        def,
        level: opts.bossLevel ?? 1,
        phase: 1,
        action: 'enter',
        actionTime: 0,
        nextActionIn: 2,
        homeZ: 0.42,
        spitsLeft: 0,
        spitTimer: 0,
        hitLineCooldown: 0,
      };
    } else {
      if (chance(FUNNY.costumeChance)) zombie.costume = pick(COSTUMES);
      if (chance(FUNNY.sunglassesChance)) zombie.sunglasses = true;
    }

    eng.zombies.push(zombie);
    return zombie;
  }
}
