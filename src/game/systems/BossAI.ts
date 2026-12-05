import { audio } from '../../utils/audio';
import { chance, pick, rand, weightedPick } from '../../utils/math';
import type { GameEngine } from '../engine/GameEngine';
import type { BossAction, Zombie } from '../entities/Zombie';

/**
 * Boss behaviour: walk in, then cycle through attack patterns. Phase 2 (≤66% HP)
 * adds minion summons, phase 3 (≤33% HP) enrages and adds a ground-pound charge.
 */
export function updateBoss(z: Zombie, dt: number, eng: GameEngine): void {
  const b = z.boss;
  if (!b) return;
  b.actionTime += dt;
  b.hitLineCooldown = Math.max(0, b.hitLineCooldown - dt);
  const pct = z.hp / z.maxHp;

  if (b.phase === 1 && pct < 0.66) enterPhase(z, eng, 2);
  else if (b.phase === 2 && pct < 0.33) enterPhase(z, eng, 3);

  const rage = b.phase === 3 ? 1.5 : 1;
  const setAction = (a: BossAction) => {
    b.action = a;
    b.actionTime = 0;
  };

  switch (b.action) {
    case 'enter': {
      z.z -= z.speed * 2.2 * dt;
      z.x += (0 - z.x) * Math.min(1, dt);
      if (z.z <= b.homeZ) {
        setAction('roar');
        z.say(`I AM ${b.def.name.toUpperCase()}!`, 2);
        audio.play('roar');
        eng.shake(12);
      }
      break;
    }
    case 'roar': {
      if (b.actionTime > 1.6) {
        setAction('idle');
        b.nextActionIn = 1.2;
      }
      break;
    }
    case 'idle': {
      // Lumber side to side so the player has to track it.
      const tx = Math.sin(eng.time * 0.5 * rage) * 0.55;
      z.x += (tx - z.x) * Math.min(1, dt * 1.2);
      z.z += (b.homeZ - z.z) * Math.min(1, dt);
      b.nextActionIn -= dt;
      if (b.nextActionIn <= 0) {
        const next = weightedPick<'spit' | 'summon' | 'charge'>(
          b.phase === 1 ? { spit: 1 } : b.phase === 2 ? { spit: 0.6, summon: 0.4 } : { spit: 0.4, summon: 0.25, charge: 0.35 },
        );
        setAction(next);
        if (next === 'spit') {
          b.spitsLeft = 2 + b.phase;
          b.spitTimer = 0.4;
          z.say(pick(['PTOOEY!', 'SAY AAAH!', 'INCOMING!']), 1.2);
        } else if (next === 'summon') {
          z.say(pick(['MINIONS!', 'GET HIM, BOYS!', 'SQUAD UP!']), 1.4);
          audio.play('roar');
        } else {
          z.say(pick(['CHAAARGE!', 'BELLY FLOP!', 'HUG TIME!']), 1.4);
          audio.play('roar');
        }
      }
      break;
    }
    case 'spit': {
      b.spitTimer -= dt;
      if (b.spitTimer <= 0 && b.spitsLeft > 0) {
        b.spitsLeft--;
        b.spitTimer = 0.55 / rage;
        eng.bossSpit(z);
      }
      if (b.spitsLeft <= 0 && b.spitTimer <= 0) {
        setAction('idle');
        b.nextActionIn = rand(2.2, 3.6) / rage;
      }
      break;
    }
    case 'summon': {
      if (b.actionTime > 0.9) {
        const n = b.phase === 3 ? 3 : 2;
        for (let i = 0; i < n; i++) {
          eng.spawner.spawn(chance(0.35) ? 'fast' : chance(0.2) ? 'exploding' : 'normal', {
            x: z.x + rand(-0.6, 0.6),
            z: Math.min(1, z.z + rand(0.05, 0.2)),
            hpScale: eng.waveHpScale,
          });
        }
        setAction('idle');
        b.nextActionIn = rand(3, 4.5) / rage;
      }
      break;
    }
    case 'charge': {
      if (b.actionTime < 0.6) break; // wind-up (telegraph)
      z.z -= 0.55 * dt * rage;
      if (z.z <= 0.03) {
        z.z = 0.03;
        z.attackAnim = 1;
        eng.health.damage(z.damage * 1.2, z.hitbox.headX, z.hitbox.bodyY + z.hitbox.bodyH * 0.4);
        eng.shake(24);
        audio.play('explosion', { rate: 0.7, volume: 0.6 });
        setAction('retreat');
      }
      break;
    }
    case 'retreat': {
      z.z += 0.3 * dt;
      if (z.z >= b.homeZ) {
        setAction('idle');
        b.nextActionIn = rand(2, 3) / rage;
      }
      break;
    }
  }
}

function enterPhase(z: Zombie, eng: GameEngine, phase: number): void {
  const b = z.boss;
  if (!b) return;
  b.phase = phase;
  b.action = 'roar';
  b.actionTime = 0;
  audio.play('roar');
  eng.shake(16);
  if (phase === 3) {
    z.speed *= 1.3;
    z.say('NOW I’M ANGRY!', 2);
    eng.banner(`${b.def.name} is ENRAGED!`, 'Phase 3 – watch out for the charge!', 'danger');
  } else {
    z.say('THAT TICKLED!', 2);
    eng.banner(`${b.def.name} – Phase ${phase}`, 'Minions incoming!', 'danger');
  }
}
