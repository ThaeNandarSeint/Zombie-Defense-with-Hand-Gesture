import { AnimatePresence } from 'framer-motion';
import { useEffect, useRef } from 'react';
import { useGameEngine } from '../../hooks/useGameState';
import { useGameStore } from '../../stores/gameStore';
import { useSettings } from '../../stores/settingsStore';
import { GameHUD } from '../GameHUD/GameHUD';
import { GameOver } from '../GameOver/GameOver';
import { GestureIndicator } from '../GestureIndicator/GestureIndicator';
import { PauseMenu } from '../PauseMenu/PauseMenu';
import { WebcamPreview } from '../WebcamPreview/WebcamPreview';

export function GameScreen() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  useGameEngine(canvasRef);
  const screen = useGameStore((s) => s.screen);
  const paused = useGameStore((s) => s.paused);
  const setPaused = useGameStore((s) => s.setPaused);
  const controlMode = useGameStore((s) => s.controlMode);
  const settingsOpen = useGameStore((s) => s.settingsOpen);
  const calibrating = useGameStore((s) => s.calibrating);
  const showWebcam = useSettings((s) => s.showWebcam);

  // Esc / P toggles pause; losing focus auto-pauses.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.code === 'Escape' || e.code === 'KeyP') && useGameStore.getState().screen === 'playing' && !useGameStore.getState().settingsOpen) {
        setPaused(!useGameStore.getState().paused);
      }
    };
    const onHide = () => {
      if (document.hidden && useGameStore.getState().screen === 'playing') setPaused(true);
    };
    window.addEventListener('keydown', onKey);
    document.addEventListener('visibilitychange', onHide);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('visibilitychange', onHide);
    };
  }, [setPaused]);

  // Opening settings/calibration mid-game pauses it.
  useEffect(() => {
    if ((settingsOpen || calibrating) && screen === 'playing') setPaused(true);
  }, [settingsOpen, calibrating, screen, setPaused]);

  return (
    <div className="relative h-full w-full overflow-hidden">
      <canvas ref={canvasRef} className={`absolute inset-0 h-full w-full ${controlMode === 'gesture' ? 'cursor-none' : 'cursor-crosshair'}`} />
      <GameHUD />

      {controlMode === 'gesture' && (
        <div className="pointer-events-none absolute bottom-4 left-4 flex w-56 flex-col gap-2">
          {showWebcam && (
            <div className="panel overflow-hidden p-1">
              <WebcamPreview />
            </div>
          )}
          <GestureIndicator compact />
        </div>
      )}
      {controlMode === 'keyboard' && (
        <div className="panel pointer-events-none absolute bottom-4 left-4 hidden px-3 xl:block py-2 text-xs leading-5 text-gray-400">
          <b className="text-gray-200">Mouse</b> aim · <b className="text-gray-200">Click/Space</b> shoot
          <br />
          <b className="text-gray-200">R</b> reload · <b className="text-gray-200">Q 1-3</b> weapons · <b className="text-gray-200">A/D</b> dodge
          <br />
          <b className="text-gray-200">E</b> shield · <b className="text-gray-200">G</b> grenade · <b className="text-gray-200">F</b> freeze · <b className="text-gray-200">X</b> ultimate
        </div>
      )}

      <AnimatePresence>{paused && screen === 'playing' && <PauseMenu key="pause" />}</AnimatePresence>
      <AnimatePresence>{screen === 'gameover' && <GameOver key="over" />}</AnimatePresence>
    </div>
  );
}
