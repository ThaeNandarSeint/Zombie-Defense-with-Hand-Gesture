import { useEffect, useRef, type RefObject } from 'react';
import { handTracker } from '../computer-vision/handTracker';
import { GameEngine } from '../game/engine/GameEngine';
import { useGameStore } from '../stores/gameStore';
import { useSettings } from '../stores/settingsStore';
import { submitOnlineScore } from '../utils/onlineScores';
import { saveHighScore } from '../utils/storage';

/**
 * Creates the imperative game engine for a canvas and bridges its low-frequency
 * callbacks (HUD snapshots, messages, game over) into the Zustand store. The
 * engine itself never triggers React renders per frame.
 */
export function useGameEngine(canvasRef: RefObject<HTMLCanvasElement | null>): RefObject<GameEngine | null> {
  const engineRef = useRef<GameEngine | null>(null);
  const runId = useGameStore((s) => s.runId);
  const mode = useGameStore((s) => s.mode);
  const controlMode = useGameStore((s) => s.controlMode);
  const paused = useGameStore((s) => s.paused);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const store = useGameStore.getState();
    const engine = new GameEngine(
      canvas,
      {
        mode,
        difficulty: useSettings.getState().difficulty,
        tracker: controlMode === 'gesture' && handTracker.ready ? handTracker : null,
      },
      {
        onHud: (hud) => store.setHud(hud),
        onMessage: (text, tone) => store.pushMessage(text, tone),
        onBanner: (title, sub, tone) => store.showBanner(title, sub, tone),
        onAchievement: (id) => store.pushAchievement(id),
        onGameOver: (stats) => {
          const rank = saveHighScore(stats.mode, {
            score: stats.score,
            kills: stats.kills,
            wave: stats.wavesSurvived,
            accuracy: stats.accuracy,
            date: new Date().toISOString(),
          });
          store.finishGame(stats, rank);
          void submitOnlineScore(stats, runId);
        },
      },
    );
    engineRef.current = engine;
    engine.start();
    return () => {
      engine.destroy();
      engineRef.current = null;
    };
  }, [canvasRef, runId, mode, controlMode]);

  useEffect(() => {
    engineRef.current?.setPaused(paused);
  }, [paused]);

  return engineRef;
}
