import type { WeaponId } from '../../types/game';

export interface WeaponConfig {
  id: WeaponId;
  name: string;
  emoji: string;
  damage: number;
  magSize: number;
  /** Starting reserve ammo; Infinity = never runs out of spare magazines. */
  reserve: number;
  maxReserve: number;
  reloadTime: number;
  /** Seconds between shots. */
  fireInterval: number;
  automatic: boolean;
  pellets: number;
  /** Spread in pixels at 1080p screen height. */
  spread: number;
  /** Damage multiplier at the far end of the arena (short range weapons fall off). */
  farDamageMul: number;
  shake: number;
  sound: 'pistol' | 'shotgun' | 'mg';
}

export const WEAPONS: Record<WeaponId, WeaponConfig> = {
  pistol: {
    id: 'pistol',
    name: 'Rusty Pistol',
    emoji: '🔫',
    damage: 36,
    magSize: 12,
    reserve: Infinity,
    maxReserve: Infinity,
    reloadTime: 1.0,
    fireInterval: 0.16,
    automatic: false,
    pellets: 1,
    spread: 6,
    farDamageMul: 1,
    shake: 4,
    sound: 'pistol',
  },
  shotgun: {
    id: 'shotgun',
    name: 'Boomstick',
    emoji: '💥',
    damage: 16,
    magSize: 6,
    reserve: 18,
    maxReserve: 36,
    reloadTime: 1.6,
    fireInterval: 0.6,
    automatic: false,
    pellets: 9,
    spread: 70,
    farDamageMul: 0.35,
    shake: 14,
    sound: 'shotgun',
  },
  machine_gun: {
    id: 'machine_gun',
    name: 'Brain Shredder',
    emoji: '⚙️',
    damage: 14,
    magSize: 40,
    reserve: 80,
    maxReserve: 200,
    reloadTime: 2.0,
    fireInterval: 0.085,
    automatic: true,
    pellets: 1,
    spread: 22,
    farDamageMul: 0.85,
    shake: 3,
    sound: 'mg',
  },
};

export const WEAPON_ORDER: WeaponId[] = ['pistol', 'shotgun', 'machine_gun'];
