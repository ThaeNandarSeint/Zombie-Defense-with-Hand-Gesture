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

export interface HudSnapshot {
  health: number;
  maxHealth: number;
  score: number;
  wave: number;
  zombiesLeft: number;
  combo: number;
  multiplier: number;
  weapon: WeaponId;
  ammo: number;
  magSize: number;
  /** -1 = infinite reserve. */
  reserve: number;
  infiniteAmmo: boolean;
  reloadProgress: number | null;
  abilities: Record<AbilityId, AbilityHud>;
  ultimateCharge: number;
  timeLeft: number | null;
  boss: { name: string; title: string; hpPct: number; phase: number } | null;
  handVisible: boolean;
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
