import type { WeaponId } from '../../types/game';
import { audio } from '../../utils/audio';
import { pick, rand } from '../../utils/math';
import { RELOAD_TAUNTS } from '../config/messages';
import { WEAPONS, WEAPON_ORDER, type WeaponConfig } from '../config/weapons';
import type { GameEngine } from '../engine/GameEngine';
import type { Shooter } from '../entities/Shooter';

interface WeaponAmmo {
  ammo: number;
  reserve: number;
}

export class WeaponSystem {
  current: WeaponId = 'pistol';
  ammo: Record<WeaponId, WeaponAmmo>;
  reloadTimer = 0;
  fireTimer = 0;
  triggerHeld = false;
  private pendingShot = false;
  /** Visual state for the first-person gun. */
  recoil = 0;
  muzzleFlash = 0;
  switchAnim = 0;
  private emptyTauntCooldown = 0;

  constructor(
    private engine: GameEngine,
    private shooter: Shooter,
  ) {
    this.ammo = {
      pistol: { ammo: WEAPONS.pistol.magSize, reserve: WEAPONS.pistol.reserve },
      shotgun: { ammo: WEAPONS.shotgun.magSize, reserve: WEAPONS.shotgun.reserve },
      machine_gun: { ammo: WEAPONS.machine_gun.magSize, reserve: WEAPONS.machine_gun.reserve },
    };
  }

  get config(): WeaponConfig {
    return WEAPONS[this.current];
  }

  get reloading(): boolean {
    return this.reloadTimer > 0;
  }

  get reloadProgress(): number | null {
    return this.reloading ? 1 - this.reloadTimer / this.config.reloadTime : null;
  }

  setTrigger(held: boolean): void {
    if (held && !this.triggerHeld) this.pendingShot = true;
    this.triggerHeld = held;
  }

  reload(manual = true): void {
    const cfg = this.config;
    const slot = this.ammo[this.current];
    if (this.reloading || this.engine.infiniteAmmo) return;
    if (slot.ammo >= cfg.magSize) {
      if (manual) this.engine.floatText('Already full!', this.shooter.aim.x, this.shooter.aim.y - 40, '#9ca3af', 18);
      return;
    }
    if (slot.reserve <= 0) {
      this.engine.message(`${this.engine.who(this.shooter)}Out of ammo for this weapon – switch with ✌️!`, 'danger');
      return;
    }
    this.reloadTimer = cfg.reloadTime;
    audio.play('reload');
    this.engine.onReloadStarted();
  }

  switchTo(id: WeaponId): void {
    if (id === this.current) return;
    this.current = id;
    this.reloadTimer = 0;
    this.fireTimer = 0.15;
    this.switchAnim = 1;
    audio.play('switch');
    const a = this.shooter.aim;
    this.engine.floatText(WEAPONS[id].name, a.x, a.y + 50, this.shooter.style.color, 22);
  }

  switchNext(): void {
    const i = WEAPON_ORDER.indexOf(this.current);
    // Skip weapons that are completely dry.
    for (let k = 1; k <= WEAPON_ORDER.length; k++) {
      const id = WEAPON_ORDER[(i + k) % WEAPON_ORDER.length];
      const a = this.ammo[id];
      if (a.ammo > 0 || a.reserve > 0 || this.engine.infiniteAmmo) {
        this.switchTo(id);
        return;
      }
    }
  }

  addAmmo(): void {
    for (const id of WEAPON_ORDER) {
      const cfg = WEAPONS[id];
      if (!Number.isFinite(cfg.reserve)) continue;
      this.ammo[id].reserve = Math.min(cfg.maxReserve, this.ammo[id].reserve + cfg.magSize * 2);
    }
  }

  refillAll(): void {
    for (const id of WEAPON_ORDER) {
      const cfg = WEAPONS[id];
      this.ammo[id].ammo = cfg.magSize;
      if (Number.isFinite(cfg.reserve)) this.ammo[id].reserve = Math.max(this.ammo[id].reserve, cfg.maxReserve);
    }
  }

  /** Gun animation only (also used to animate mirrored guns online). */
  updateVisuals(dt: number): void {
    this.recoil = Math.max(0, this.recoil - dt * 6);
    this.muzzleFlash = Math.max(0, this.muzzleFlash - dt);
    this.switchAnim = Math.max(0, this.switchAnim - dt * 4);
  }

  update(dt: number): void {
    this.fireTimer = Math.max(0, this.fireTimer - dt);
    this.updateVisuals(dt);
    this.emptyTauntCooldown = Math.max(0, this.emptyTauntCooldown - dt);

    const cfg = this.config;
    const slot = this.ammo[this.current];

    if (this.reloadTimer > 0) {
      this.reloadTimer -= dt;
      if (this.reloadTimer <= 0) {
        this.reloadTimer = 0;
        const need = cfg.magSize - slot.ammo;
        const take = Number.isFinite(slot.reserve) ? Math.min(need, slot.reserve) : need;
        slot.ammo += take;
        if (Number.isFinite(slot.reserve)) slot.reserve -= take;
        audio.play('click');
      }
      this.pendingShot = false;
      return; // no shooting during reload
    }

    const wantsFire = this.pendingShot || (cfg.automatic && this.triggerHeld);
    if (!wantsFire || this.fireTimer > 0) return;
    this.pendingShot = false;

    if (slot.ammo <= 0 && !this.engine.infiniteAmmo) {
      audio.play('empty');
      this.fireTimer = 0.25;
      if (slot.reserve > 0) this.reload(false);
      else if (this.emptyTauntCooldown <= 0) {
        this.engine.message(pick(RELOAD_TAUNTS), 'funny');
        this.emptyTauntCooldown = 4;
        this.switchNext();
      }
      return;
    }

    if (!this.engine.infiniteAmmo) slot.ammo -= 1;
    this.fireTimer = cfg.fireInterval;
    this.recoil = 1;
    this.muzzleFlash = 0.06;
    audio.play(cfg.sound, { rate: rand(0.92, 1.08) });
    this.engine.fireWeapon(cfg, this.shooter);

    if (slot.ammo === 0 && slot.reserve > 0 && !this.engine.infiniteAmmo) {
      // Auto-reload when the magazine runs dry (manual fist still works sooner).
      this.reload(false);
    }
  }
}
