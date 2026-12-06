import type { AbilityHud, AbilityId } from '../../types/game';
import { audio } from '../../utils/audio';
import { ABILITIES } from '../config/gameModes';
import type { GameEngine } from '../engine/GameEngine';
import type { Shooter } from '../entities/Shooter';

/** Abilities belong to the team: in co-op either player triggers them and they share one cooldown. */
export class AbilitySystem {
  cooldowns: Record<AbilityId, number> = { shield: 0, grenade: 0, freeze: 0, ultimate: 0, dodge: 0 };
  shieldTime = 0;
  freezeTime = 0;
  ultimateCharge = 0;
  private nagCooldown = 0;

  constructor(private engine: GameEngine) {}

  get shieldActive(): boolean {
    return this.shieldTime > 0;
  }

  get freezeActive(): boolean {
    return this.freezeTime > 0;
  }

  private notReady(id: AbilityId, label: string, by: Shooter): boolean {
    if (this.cooldowns[id] <= 0) return false;
    if (this.nagCooldown <= 0) {
      this.engine.floatText(`${label} recharging (${Math.ceil(this.cooldowns[id])}s)`, by.aim.x, by.aim.y - 50, '#9ca3af', 18);
      this.nagCooldown = 0.8;
    }
    return true;
  }

  shield(by: Shooter): void {
    if (this.notReady('shield', 'Shield', by)) return;
    this.shieldTime = ABILITIES.shield.duration;
    this.cooldowns.shield = ABILITIES.shield.cooldown;
    audio.play('shield');
    this.engine.floatText('SHIELD UP!', this.engine.viewport.width / 2, this.engine.viewport.height * 0.75, '#38bdf8', 30);
  }

  grenade(by: Shooter): void {
    if (this.notReady('grenade', 'Grenade', by)) return;
    this.cooldowns.grenade = ABILITIES.grenade.cooldown;
    audio.play('grenade_throw');
    this.engine.throwGrenade(by);
  }

  freeze(by: Shooter): void {
    if (this.notReady('freeze', 'Freeze', by)) return;
    this.cooldowns.freeze = ABILITIES.freeze.cooldown;
    this.freezeTime = ABILITIES.freeze.duration;
    audio.play('freeze');
    this.engine.freezeAll(ABILITIES.freeze.duration);
  }

  dodge(dir: -1 | 1): void {
    if (this.cooldowns.dodge > 0) return;
    this.cooldowns.dodge = ABILITIES.dodge.cooldown;
    this.engine.player.dodgeTimer = ABILITIES.dodge.duration;
    this.engine.player.dodgeDir = dir;
    audio.play('dodge');
  }

  ultimate(by: Shooter): void {
    if (this.ultimateCharge < 100) {
      if (this.nagCooldown <= 0) {
        this.engine.message(`Ultimate charging… ${Math.floor(this.ultimateCharge)}% – keep slaying!`, 'info');
        this.nagCooldown = 1.5;
      }
      return;
    }
    this.ultimateCharge = 0;
    audio.play('ultimate');
    this.engine.ultimateExplosion(by);
  }

  addCharge(amount: number): void {
    const before = this.ultimateCharge;
    this.ultimateCharge = Math.min(100, this.ultimateCharge + amount);
    if (before < 100 && this.ultimateCharge >= 100) this.engine.message(this.engine.coop ? '🙌 ULTIMATE READY – both players raise an open hand!' : '🙌 ULTIMATE READY – raise both open hands!', 'good');
  }

  resetCooldowns(): void {
    for (const k of Object.keys(this.cooldowns) as AbilityId[]) this.cooldowns[k] = 0;
  }

  update(dt: number): void {
    for (const k of Object.keys(this.cooldowns) as AbilityId[]) this.cooldowns[k] = Math.max(0, this.cooldowns[k] - dt);
    this.shieldTime = Math.max(0, this.shieldTime - dt);
    this.freezeTime = Math.max(0, this.freezeTime - dt);
    this.nagCooldown = Math.max(0, this.nagCooldown - dt);
  }

  hud(): Record<AbilityId, AbilityHud> {
    const total: Record<AbilityId, number> = {
      shield: ABILITIES.shield.cooldown,
      grenade: ABILITIES.grenade.cooldown,
      freeze: ABILITIES.freeze.cooldown,
      dodge: ABILITIES.dodge.cooldown,
      ultimate: 1,
    };
    const out = {} as Record<AbilityId, AbilityHud>;
    for (const k of Object.keys(total) as AbilityId[]) {
      out[k] = { cooldown: Math.round((this.cooldowns[k] / total[k]) * 50) / 50, active: false };
    }
    out.shield.active = this.shieldActive;
    out.freeze.active = this.freezeActive;
    out.dodge.active = this.engine.player.dodgeTimer > 0;
    out.ultimate.cooldown = this.ultimateCharge >= 100 ? 0 : 1 - this.ultimateCharge / 100;
    return out;
  }
}
