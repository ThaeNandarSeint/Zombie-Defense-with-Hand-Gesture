import type { GameModeId, HighScoreEntry } from '../types/game';

const KEYS = {
  highScores: 'zd.highscores.v1',
  achievements: 'zd.achievements.v1',
} as const;

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage full or blocked – non-fatal */
  }
}

export type HighScoreTable = Record<GameModeId, HighScoreEntry[]>;

export function loadHighScores(): HighScoreTable {
  return read<HighScoreTable>(KEYS.highScores, { survival: [], time_attack: [], boss_battle: [] });
}

/** Inserts a score, keeps the top 10 and returns its rank (0-based) or -1. */
export function saveHighScore(mode: GameModeId, entry: HighScoreEntry): number {
  const table = loadHighScores();
  const list = [...(table[mode] ?? []), entry].sort((a, b) => b.score - a.score).slice(0, 10);
  table[mode] = list;
  write(KEYS.highScores, table);
  return list.indexOf(entry);
}

export function loadAchievements(): string[] {
  return read<string[]>(KEYS.achievements, []);
}

export function saveAchievements(ids: string[]): void {
  write(KEYS.achievements, Array.from(new Set(ids)));
}

export function clearProgress(): void {
  localStorage.removeItem(KEYS.highScores);
  localStorage.removeItem(KEYS.achievements);
}
