export type GameModeId = 'survival' | 'time_attack' | 'boss_battle';

export type WeaponId = 'pistol' | 'shotgun' | 'machine_gun';

export type AbilityId = 'shield' | 'grenade' | 'freeze' | 'ultimate' | 'dodge';

export type Screen = 'menu' | 'setup' | 'playing' | 'gameover';

export type ControlMode = 'gesture' | 'keyboard';

export type MessageTone = 'funny' | 'info' | 'danger' | 'good';

export interface AbilityHud {
  /** 0..1 – fraction of cooldown remaining (0 = ready). */
  cooldown: number;
  active: boolean;
}

/** One player's gun, for the HUD. */
export interface PlayerHud {
  name: string;
  color: string;
  weapon: WeaponId;
  ammo: number;
  magSize: number;
  /** -1 = infinite reserve. */
  reserve: number;
  reloadProgress: number | null;
  handVisible: boolean;
  /** Plays with a hand (so a missing hand is worth warning about). */
  gestures: boolean;
  kills: number;
}

export interface HudSnapshot {
  health: number;
  maxHealth: number;
  score: number;
  wave: number;
  zombiesLeft: number;
  combo: number;
  multiplier: number;
  /** One entry per player (two in co-op). */
  players: PlayerHud[];
  infiniteAmmo: boolean;
  abilities: Record<AbilityId, AbilityHud>;
  ultimateCharge: number;
  timeLeft: number | null;
  boss: { name: string; title: string; hpPct: number; phase: number } | null;
  countdown: number | null;
}

export interface GameStats {
  mode: GameModeId;
  score: number;
  kills: number;
  wavesSurvived: number;
  shotsFired: number;
  shotsHit: number;
  accuracy: number;
  headshots: number;
  bestCombo: number;
  bossesDefeated: number;
  timeSurvived: number;
  victory: boolean;
  achievements: string[];
  /** Per-player breakdown; more than one entry means a co-op run. */
  players: PlayerStats[];
}

export interface PlayerStats {
  name: string;
  color: string;
  points: number;
  kills: number;
  headshots: number;
  accuracy: number;
}

export interface HighScoreEntry {
  score: number;
  kills: number;
  wave: number;
  accuracy: number;
  date: string;
}

export interface GameMessage {
  id: number;
  text: string;
  tone: MessageTone;
}

export interface Banner {
  id: number;
  title: string;
  subtitle?: string;
  tone: MessageTone;
}
