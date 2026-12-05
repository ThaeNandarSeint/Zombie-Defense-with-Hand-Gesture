import { pick } from '../../utils/math';
import { KILL_STREAK_LINES, MISS_TAUNTS } from '../config/messages';
import type { GameEngine } from '../engine/GameEngine';
import type { Zombie } from '../entities/Zombie';

export class ScoreSystem {
  score = 0;
  kills = 0;
  headshots = 0;
  combo = 0;
  bestCombo = 0;
  shotsFired = 0;
  shotsHit = 0;
  missStreak = 0;
  private comboTimer = 0;

  constructor(
    private engine: GameEngine,
    private comboWindow: number,
  ) {}

  get multiplier(): number {
    return Math.min(4, 1 + Math.floor(this.combo / 5) * 0.5);
  }

  get accuracy(): number {
    return this.shotsFired ? this.shotsHit / this.shotsFired : 0;
  }

  add(points: number): void {
    this.score += Math.round(points);
  }

  addKill(z: Zombie, headshot: boolean, viaExplosion: boolean): number {
    this.kills++;
    if (headshot) this.headshots++;
    this.combo = this.comboTimer > 0 ? this.combo + 1 : 1;
    this.comboTimer = this.comboWindow;
    this.bestCombo = Math.max(this.bestCombo, this.combo);

    let pts = z.points + (headshot ? 75 : 0) + (viaExplosion ? 25 : 0);
    if (this.engine.mode.id === 'time_attack') pts += 20 * Math.min(this.combo, 25);
    pts *= this.multiplier;
    this.add(pts);

    const line = KILL_STREAK_LINES[this.combo];
    if (line) this.engine.message(`${this.combo}x COMBO – ${line}`, 'good');
    return Math.round(pts);
  }

  registerShot(hit: boolean): void {
    this.shotsFired++;
    if (hit) {
      this.shotsHit++;
      this.missStreak = 0;
      return;
    }
    this.missStreak++;
    if (this.missStreak === 6 || this.missStreak === 14) this.engine.message(pick(MISS_TAUNTS), 'funny');
  }

  update(dt: number): void {
    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) this.combo = 0;
    }
  }
}
