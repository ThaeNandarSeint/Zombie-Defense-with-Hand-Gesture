import type { GameModeId } from '../types/game';

export interface User {
  id: number;
  username: string;
}

export type LeaderboardPeriod = 'all' | 'week' | 'day';

export interface LeaderboardEntry {
  rank: number;
  username: string;
  score: number;
  kills: number;
  waves: number;
  accuracy: number;
  victory: boolean;
  createdAt: string;
  isMe: boolean;
}

export interface Leaderboard {
  mode: GameModeId;
  period: LeaderboardPeriod;
  totalPlayers: number;
  entries: LeaderboardEntry[];
  me: LeaderboardEntry | null;
}

export interface ScoreSubmission {
  mode: GameModeId;
  score: number;
  kills: number;
  waves: number;
  accuracy: number;
  headshots: number;
  bestCombo: number;
  timeSurvived: number;
  victory: boolean;
}

export interface ScoreResult {
  id: number;
  personalBest: boolean;
  previousBest: number | null;
  rank: number | null;
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

async function request<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method: init.method ?? 'GET',
      credentials: 'same-origin',
      headers: init.body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    });
  } catch {
    throw new ApiError('Can’t reach the server. Is it running?', 0);
  }
  if (res.status === 204) return undefined as T;
  const data = (await res.json().catch(() => null)) as ({ error?: string } & T) | null;
  if (!res.ok) throw new ApiError(data?.error ?? `Request failed (${res.status})`, res.status);
  return data as T;
}

export const api = {
  me: () => request<{ user: User | null }>('/auth/me').then((r) => r.user),
  login: (username: string, password: string) =>
    request<{ user: User }>('/auth/login', { method: 'POST', body: { username, password } }).then((r) => r.user),
  register: (username: string, password: string) =>
    request<{ user: User }>('/auth/register', { method: 'POST', body: { username, password } }).then((r) => r.user),
  logout: () => request<void>('/auth/logout', { method: 'POST', body: {} }),
  submitScore: (s: ScoreSubmission) => request<ScoreResult>('/scores', { method: 'POST', body: s }),
  leaderboard: (mode: GameModeId, period: LeaderboardPeriod, limit = 25) =>
    request<Leaderboard>(`/leaderboard?${new URLSearchParams({ mode, period, limit: String(limit) })}`),
};
