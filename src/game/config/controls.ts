import type { WeaponId } from '../../types/game';
import type { GestureAction } from '../../types/gesture';

/** Keyboard bindings for one player. Codes are `KeyboardEvent.code` values. */
export interface KeyLayout {
  /** Held to fire. */
  shoot: string[];
  /** Keys that nudge the crosshair (null: this player aims with the mouse / hand only). */
  aim: { up: string; down: string; left: string; right: string } | null;
  actions: Record<string, GestureAction>;
  weapons: Record<string, WeaponId>;
}

const ARROWS = { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight' };

const LEFT_HAND_ACTIONS: Record<string, GestureAction> = {
  KeyR: 'reload',
  KeyE: 'shield',
  KeyG: 'grenade',
  KeyQ: 'switch_weapon',
  KeyA: 'dodge_left',
  KeyD: 'dodge_right',
  KeyF: 'freeze',
  KeyX: 'ultimate',
};

const NUMBER_ROW_WEAPONS: Record<string, WeaponId> = { Digit1: 'pistol', Digit2: 'shotgun', Digit3: 'machine_gun' };

/** Single player: mouse + arrows aim, everything on the keyboard. */
export const SOLO_KEYS: KeyLayout = {
  shoot: ['Space'],
  aim: ARROWS,
  actions: LEFT_HAND_ACTIONS,
  weapons: NUMBER_ROW_WEAPONS,
};

/**
 * Local co-op on one keyboard. Player 1 aims with the mouse and owns the team
 * abilities on the left of the keyboard; player 2 aims with the arrow keys.
 */
export const COOP_KEYS: readonly [KeyLayout, KeyLayout] = [
  {
    shoot: ['Space'],
    aim: null,
    actions: LEFT_HAND_ACTIONS,
    weapons: NUMBER_ROW_WEAPONS,
  },
  {
    shoot: ['Enter', 'NumpadEnter'],
    aim: ARROWS,
    actions: { ShiftRight: 'reload', Slash: 'switch_weapon', Period: 'grenade' },
    weapons: { Digit8: 'pistol', Digit9: 'shotgun', Digit0: 'machine_gun' },
  },
];

export interface PlayerStyle {
  name: string;
  /** Crosshair / HUD accent. */
  color: string;
  /** First-person sleeve colour. */
  sleeve: string;
}

export const PLAYER_STYLES: readonly [PlayerStyle, PlayerStyle] = [
  { name: 'P1', color: '#4ade80', sleeve: '#2f3d2a' },
  { name: 'P2', color: '#38bdf8', sleeve: '#1e3a5f' },
];
