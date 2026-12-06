import { AnimatePresence } from 'framer-motion';
import { useEffect, useRef } from 'react';
import { useGameEngine } from '../../hooks/useGameState';
import { useNet } from '../../net/session';
import { useGameStore } from '../../stores/gameStore';
import { useSettings } from '../../stores/settingsStore';
import { GameHUD } from '../GameHUD/GameHUD';
import { GameOver } from '../GameOver/GameOver';
import { GestureIndicator } from '../GestureIndicator/GestureIndicator';
import { PauseMenu } from '../PauseMenu/PauseMenu';
import { WebcamPreview } from '../WebcamPreview/WebcamPreview';
import { ONLINE_ASPECT } from '../../net/protocol';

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
  const coop = useGameStore((s) => s.players === 2);
  const online = useGameStore((s) => s.online);
  const net = useNet();
  const goToMenu = useGameStore((s) => s.goToMenu);
  // Online the host keeps playing alone if the guest drops; the guest has nothing left to show.
  const hostGone = online && net.role === 'guest' && (net.status === 'closed' || net.status === 'error') && screen === 'playing';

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
      <canvas
        ref={canvasRef}
        className={`absolute ${online ? 'left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2' : 'inset-0 h-full w-full'} ${controlMode === 'gesture' ? 'cursor-none' : 'cursor-crosshair'}`}
        // Online both players see the same 16:9 picture, so screen positions line up.
        style={online ? { width: `min(100%, calc(100dvh * ${ONLINE_ASPECT}))`, aspectRatio: String(ONLINE_ASPECT) } : undefined}
      />
      <GameHUD />

      {controlMode === 'gesture' && (
        <div className="pointer-events-none absolute bottom-4 left-4 flex w-56 flex-col gap-2">
          {showWebcam && (
            <div className="panel overflow-hidden p-1">
              <WebcamPreview />
            </div>
          )}
          {coop ? (
            <>
              <GestureIndicator compact player={0} />
              <GestureIndicator compact player={1} />
            </>
          ) : (
            <GestureIndicator compact />
          )}
        </div>
      )}
      {controlMode === 'keyboard' && coop && (
        <div className="panel pointer-events-none absolute bottom-4 left-4 hidden px-3 xl:block py-2 text-xs leading-5 text-gray-400">
          <b className="text-toxic">P1</b> mouse aim · click/Space shoot · R reload · Q 1-3 weapons
          <br />
          <b className="text-sky-300">P2</b> arrows aim · Enter shoot · R-Shift reload · / 8-0 weapons · . grenade
          <br />
          <b className="text-gray-200">Team</b> E shield · G grenade · F freeze · X ultimate · A/D dodge
        </div>
      )}
      {controlMode === 'keyboard' && !coop && (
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
      {hostGone && (
        <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="panel flex max-w-md flex-col items-center gap-3 p-6 text-center">
            <div className="text-5xl">🔌</div>
            <h2 className="text-2xl font-extrabold text-white">Game over – connection lost</h2>
            <p className="text-gray-400">{net.error ?? 'The host left the game.'}</p>
            <button className="btn btn-primary px-6" onClick={goToMenu} autoFocus>
              Main menu
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
