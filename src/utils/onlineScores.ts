import { api, ApiError } from '../api/client';
import { useAuth } from '../stores/authStore';
import { useGameStore } from '../stores/gameStore';
import type { GameStats } from '../types/game';

/**
 * Posts a finished run to the global leaderboard if the player is signed in.
 * Results are tagged with the run so a slow response can't land on a newer game-over screen.
 */
export async function submitOnlineScore(stats: GameStats, runId: number): Promise<void> {
  const { setOnlineResult } = useGameStore.getState();
  const { user, status } = useAuth.getState();
  if (status === 'offline') return;
  if (stats.players.length > 1) {
    setOnlineResult(runId, { state: 'coop' });
    return;
  }
  if (!user) {
    setOnlineResult(runId, { state: 'guest' });
    return;
  }
  setOnlineResult(runId, { state: 'saving' });
  try {
    const res = await api.submitScore({
      mode: stats.mode,
      score: stats.score,
      kills: stats.kills,
      waves: stats.wavesSurvived,
      accuracy: stats.accuracy,
      headshots: stats.headshots,
      bestCombo: stats.bestCombo,
      timeSurvived: stats.timeSurvived,
      victory: stats.victory,
    });
    setOnlineResult(runId, { state: 'saved', rank: res.rank, personalBest: res.personalBest });
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) {
      // Session expired mid-game.
      useAuth.setState({ user: null });
      setOnlineResult(runId, { state: 'guest' });
      return;
    }
    setOnlineResult(runId, { state: 'error', message: (err as Error).message });
  }
}
