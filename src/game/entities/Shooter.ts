import type { PlayerStyle } from '../config/controls';
import type { GameEngine } from '../engine/GameEngine';
import { InputManager } from '../engine/InputManager';
import { WeaponSystem } from '../systems/WeaponSystem';
import type { Zombie } from './Zombie';

/**
 * One gun on screen: its own input, crosshair, weapons and personal tally.
 * Health, abilities, combo and the team score are shared (see GameEngine).
 */
export class Shooter {
  readonly input: InputManager;
  readonly weapons: WeaponSystem;
  /** Gun muzzle in screen space, updated by the renderer (projectile origin). */
  muzzle = { x: 0, y: 0 };
  aimTarget: Zombie | null = null;
  aimTargetHead = false;
  hitMarker = 0;
  hitMarkerHead = false;
  /** This player aims with a hand (crosshair greys out when it's not seen). */
  usesGestures = false;

  kills = 0;
  headshots = 0;
  shotsFired = 0;
  shotsHit = 0;
  /** Points this player earned for the team. */
  points = 0;

  constructor(
    private engine: GameEngine,
    readonly index: number,
    readonly style: PlayerStyle,
    initialAim: { x: number; y: number },
  ) {
    this.input = new InputManager(initialAim);
    this.weapons = new WeaponSystem(engine, this);
  }

  /** Crosshair in screen pixels. */
  get aim(): { x: number; y: number } {
    const vp = this.engine.viewport;
    return { x: this.input.aim.x * vp.width, y: this.input.aim.y * vp.height };
  }

  get accuracy(): number {
    return this.shotsFired ? this.shotsHit / this.shotsFired : 0;
  }
}
