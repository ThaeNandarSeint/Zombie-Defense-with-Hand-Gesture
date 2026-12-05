import { audio } from '../../utils/audio';
import { chance, pick } from '../../utils/math';
import { HURT_TAUNTS } from '../config/messages';
import type { GameEngine } from '../engine/GameEngine';
import type { Player } from '../entities/Player';

export class HealthSystem {
  constructor(
    private engine: GameEngine,
    private player: Player,
  ) {}

  /** Returns the damage actually applied. */
  damage(amount: number, sourceX: number, sourceY: number): number {
    const eng = this.engine;
    if (eng.abilities.shieldActive) {
      eng.shieldBlock(sourceX, sourceY);
      return 0;
    }
    if (this.player.dodgeTimer > 0) {
      eng.floatText('DODGED!', sourceX, sourceY - 40, '#38bdf8', 26);
      return 0;
    }
    const dmg = Math.round(amount * eng.difficulty.damage);
    this.player.health = Math.max(0, this.player.health - dmg);
    this.player.hurtTimer = 0.45;
    eng.shake(10);
    audio.play('hurt');
    if (chance(0.15)) eng.message(pick(HURT_TAUNTS), 'funny');
    if (this.player.health <= 0) eng.endGame(false);
    return dmg;
  }
}
