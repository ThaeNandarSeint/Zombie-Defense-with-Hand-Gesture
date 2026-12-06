import type { GameModeId } from '../../types/game';

export interface GameModeConfig {
  id: GameModeId;
  name: string;
  tagline: string;
  description: string;
  emoji: string;
  accent: string;
  infiniteAmmo: boolean;
  timeLimit: number | null;
}

export const GAME_MODES: Record<GameModeId, GameModeConfig> = {
  survival: {
    id: 'survival',
    name: 'Survival',
    tagline: 'How long can you last?',
    description: 'Endless waves that get faster and nastier. A boss crashes the party every 5th wave.',
    emoji: '🧟',
    accent: '#4ade80',
    infiniteAmmo: false,
    timeLimit: null,
  },
  time_attack: {
    id: 'time_attack',
    name: 'Time Attack',
    tagline: '60 seconds. Infinite bullets.',
    description: 'Zombies pour in non-stop. Chain kills for combo bonuses before the clock hits zero.',
    emoji: '⏱️',
    accent: '#facc15',
    infiniteAmmo: true,
    timeLimit: 60,
  },
  boss_battle: {
    id: 'boss_battle',
    name: 'Boss Battle',
    tagline: 'Three bosses. Many phases.',
    description: 'Face giant zombies with special attacks: acid spit, minion summons and enraged charges.',
    emoji: '👑',
    accent: '#f43f5e',
    infiniteAmmo: false,
    timeLimit: null,
  },
};

export type Difficulty = 'easy' | 'normal' | 'hard';

export const DIFFICULTY: Record<Difficulty, { speed: number; damage: number; hp: number; spawn: number }> = {
  easy: { speed: 0.8, damage: 0.6, hp: 0.85, spawn: 0.8 },
  normal: { speed: 1, damage: 1, hp: 1, spawn: 1 },
  hard: { speed: 1.25, damage: 1.35, hp: 1.2, spawn: 1.3 },
};

/** Ability tuning (seconds). */
export const ABILITIES = {
  shield: { cooldown: 16, duration: 4.5 },
  grenade: { cooldown: 9, damage: 160, radius: 0.32 },
  freeze: { cooldown: 24, duration: 4 },
  dodge: { cooldown: 1.6, duration: 0.55 },
  ultimate: { chargePerKill: 5, chargePerHeadshot: 3 },
};

/** Local co-op: two guns share one health pool and the team abilities, so the horde scales up. */
export const COOP = {
  maxHealth: 150,
  /** Multipliers on top of the chosen difficulty. */
  hpMul: 1.2,
  spawnMul: 1.4,
};
