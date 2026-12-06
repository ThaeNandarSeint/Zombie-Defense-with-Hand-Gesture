import type { ZombieType } from '../../types/zombie';
import { audio } from '../../utils/audio';
import { lerp, weightedPick } from '../../utils/math';
import { BOSSES } from '../config/zombies';
import type { GameEngine } from '../engine/GameEngine';
import type { Zombie } from '../entities/Zombie';

type Phase = 'countdown' | 'active' | 'intermission' | 'finished';

/**
 * Drives the flow of each game mode: survival waves, the time-attack clock and
 * the boss-battle sequence.
 */
export class WaveSystem {
  wave = 0;
  phase: Phase = 'countdown';
  timer = 3;
  timeLeft: number | null = null;
  bossesDefeated = 0;
  private queue: ZombieType[] = [];
  private spawnTimer = 0;
  private spawnInterval = 1.5;
  private elapsed = 0;
  private bossIndex = 0;
  private minionTimer = 0;
  private waveStartHealth = 100;

  constructor(private engine: GameEngine) {
    this.timeLeft = engine.mode.timeLimit;
  }

  get countdown(): number | null {
    return this.phase === 'countdown' ? Math.ceil(this.timer) : null;
  }

  get zombiesLeft(): number {
    return this.queue.length + this.engine.zombies.filter((z) => z.alive).length;
  }

  update(dt: number): void {
    const eng = this.engine;
    if (this.phase === 'finished') return;

    if (this.phase === 'countdown') {
      const before = Math.ceil(this.timer);
      this.timer -= dt;
      if (Math.ceil(this.timer) !== before && this.timer > 0) audio.play('click');
      if (this.timer <= 0) this.begin();
      return;
    }

    if (this.phase === 'intermission') {
      this.timer -= dt;
      if (this.timer <= 0) {
        if (eng.mode.id === 'boss_battle') this.startBoss(this.bossIndex);
        else this.startWave(this.wave + 1);
      }
      return;
    }

    this.elapsed += dt;
    switch (eng.mode.id) {
      case 'survival':
        this.updateSurvival(dt);
        break;
      case 'time_attack':
        this.updateTimeAttack(dt);
        break;
      case 'boss_battle':
        this.updateBossBattle(dt);
        break;
    }
  }

  private begin(): void {
    const id = this.engine.mode.id;
    if (id === 'survival') this.startWave(1);
    else if (id === 'time_attack') {
      this.phase = 'active';
      this.wave = 1;
      this.engine.banner('GO GO GO!', '60 seconds – unlimited ammo', 'good');
      audio.play('wave');
    } else this.startBoss(0);
  }

  // ---- Survival -------------------------------------------------------------
  private startWave(n: number): void {
    const eng = this.engine;
    this.wave = n;
    this.phase = 'active';
    this.waveStartHealth = eng.player.health;
    eng.speedMul = 1 + (n - 1) * 0.07;
    eng.waveHpScale = 1 + (n - 1) * 0.06;
    this.spawnInterval = Math.max(0.4, 2.0 - n * 0.13) / eng.difficulty.spawn;
    this.spawnTimer = 0.5;

    const count = Math.min(60, 5 + n * 3);
    const weights: Partial<Record<ZombieType, number>> = { normal: 1 };
    if (n >= 2) weights.fast = 0.15 + 0.03 * n;
    if (n >= 3) weights.exploding = 0.12 + 0.01 * n;
    if (n >= 4) weights.tank = 0.08 + 0.015 * n;
    this.queue = Array.from({ length: count }, () => weightedPick(weights));

    const bossWave = n % 5 === 0;
    if (bossWave) {
      const k = n / 5 - 1;
      const def = BOSSES[k % BOSSES.length];
      eng.spawner.spawn('boss', { boss: def, bossLevel: k + 1, hpScale: 1 + k * 0.35, x: 0, z: 1.05 });
      eng.banner(`WAVE ${n}: BOSS INCOMING`, `${def.name}, ${def.title}`, 'danger');
      audio.play('roar');
    } else {
      eng.banner(`WAVE ${n}`, n === 1 ? 'Point to aim · pinch to shoot' : `${count} zombies incoming`, 'info');
      audio.play('wave');
    }
  }

  private updateSurvival(dt: number): void {
    const eng = this.engine;
    const alive = eng.zombies.filter((z) => z.alive).length;
    const cap = Math.min(24, 7 + this.wave * 2);
    this.spawnTimer -= dt;
    if (this.queue.length && this.spawnTimer <= 0 && alive < cap) {
      eng.spawner.spawn(this.queue.shift() as ZombieType, { hpScale: eng.waveHpScale });
      this.spawnTimer = this.spawnInterval * (0.6 + Math.random() * 0.8);
    }
    if (!this.queue.length && alive === 0) this.completeWave();
  }

  private completeWave(): void {
    const eng = this.engine;
    const n = this.wave;
    let bonus = 250 * n;
    const acc = eng.score.accuracy;
    if (acc >= 0.75 && eng.score.shotsFired > 5) bonus += 150 * n;
    eng.score.add(bonus);
    eng.banner(`WAVE ${n} CLEARED`, `+${bonus} bonus${acc >= 0.75 ? ' (sharp eyes!)' : ''}`, 'good');
    audio.play('achievement');
    eng.player.heal(10);
    if (eng.player.health < 15) eng.achievements.unlock('close_call');
    if (n >= 5) eng.achievements.unlock('wave5');
    if (n >= 10) eng.achievements.unlock('wave10');
    if (eng.player.health >= this.waveStartHealth && n >= 3) eng.message('Flawless wave! Not a scratch.', 'good');
    this.phase = 'intermission';
    this.timer = 4;
  }

  // ---- Time attack ------------------------------------------------------------
  private updateTimeAttack(dt: number): void {
    const eng = this.engine;
    if (this.timeLeft === null) return;
    this.timeLeft = Math.max(0, this.timeLeft - dt);
    const progress = 1 - this.timeLeft / (eng.mode.timeLimit ?? 60);
    eng.speedMul = 1 + progress * 0.6;
    this.wave = 1 + Math.floor(progress * 5);
    const alive = eng.zombies.filter((z) => z.alive).length;
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0 && alive < 20) {
      const type = weightedPick<ZombieType>({ normal: 1, fast: 0.5 + progress, exploding: 0.35, tank: 0.12 + progress * 0.2 });
      eng.spawner.spawn(type);
      this.spawnTimer = lerp(0.85, 0.3, progress) / eng.difficulty.spawn;
    }
    if (this.timeLeft <= 10 && this.timeLeft + dt > 10) eng.message('10 seconds left! Make them count!', 'danger');
    if (this.timeLeft <= 0) {
      this.phase = 'finished';
      eng.endGame(true);
    }
  }

  // ---- Boss battle ------------------------------------------------------------
  private startBoss(i: number): void {
    const eng = this.engine;
    const def = BOSSES[i];
    this.bossIndex = i;
    this.wave = i + 1;
    this.phase = 'active';
    eng.speedMul = 1 + i * 0.1;
    eng.waveHpScale = 1 + i * 0.25;
    eng.spawner.spawn('boss', { boss: def, bossLevel: i + 1, x: 0, z: 1.05 });
    eng.spawner.spawn('normal', { x: -0.7, z: 1.02 });
    eng.spawner.spawn('normal', { x: 0.7, z: 1.02 });
    this.minionTimer = 5;
    eng.banner(`BOSS ${i + 1}/${BOSSES.length}: ${def.name.toUpperCase()}`, def.title, 'danger');
    audio.play('roar');
  }

  private updateBossBattle(dt: number): void {
    const eng = this.engine;
    this.minionTimer -= dt;
    const minions = eng.zombies.filter((z) => z.alive && !z.isBoss).length;
    if (this.minionTimer <= 0) {
      if (minions < 4) eng.spawner.spawn(weightedPick<ZombieType>({ normal: 1, fast: 0.5, exploding: 0.3 }), { hpScale: eng.waveHpScale });
      this.minionTimer = Math.max(2.5, 5.5 - this.bossIndex) / eng.difficulty.spawn;
    }
  }

  /** Called by the engine whenever a boss dies (any mode). */
  onBossDefeated(boss: Zombie): void {
    const eng = this.engine;
    this.bossesDefeated++;
    const level = boss.boss?.level ?? 1;
    const reward = 1000 * level;
    eng.score.add(reward);
    eng.player.heal(35);
    for (const s of eng.shooters) s.weapons.refillAll();
    eng.abilities.resetCooldowns();
    eng.abilities.addCharge(50);
    eng.achievements.unlock('boss_slayer');
    eng.banner(`${boss.boss?.def.name ?? 'BOSS'} DEFEATED!`, `+${reward} · full ammo · +35 HP · abilities recharged`, 'good');
    audio.play('victory');

    if (eng.mode.id === 'boss_battle') {
      // Clear remaining minions as a reward.
      for (const z of eng.zombies) if (z.alive) eng.killZombie(z, false, 'explosion', false, null);
      if (this.bossIndex >= BOSSES.length - 1) {
        this.phase = 'finished';
        eng.endGame(true, 2.5);
      } else {
        this.bossIndex++;
        this.phase = 'intermission';
        this.timer = 5;
      }
    }
  }
}
