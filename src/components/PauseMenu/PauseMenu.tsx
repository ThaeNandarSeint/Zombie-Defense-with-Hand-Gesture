import { motion } from 'framer-motion';
import { useGameStore } from '../../stores/gameStore';
import { useNet } from '../../net/session';

export function PauseMenu() {
  const setPaused = useGameStore((s) => s.setPaused);
  const restart = useGameStore((s) => s.restart);
  const goToMenu = useGameStore((s) => s.goToMenu);
  const setSettingsOpen = useGameStore((s) => s.setSettingsOpen);
  const setCalibrating = useGameStore((s) => s.setCalibrating);
  const controlMode = useGameStore((s) => s.controlMode);
  const online = useGameStore((s) => s.online);
  const guest = useNet((s) => online && s.role === 'guest' && s.status === 'paired');

  return (
    <motion.div className="absolute inset-0 z-40 flex items-center justify-center bg-black/70 backdrop-blur-sm" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <motion.div className="panel flex w-80 flex-col gap-3 p-6" initial={{ scale: 0.9 }} animate={{ scale: 1 }}>
        <h2 className="text-center font-horror text-5xl text-toxic text-glow-green">Paused</h2>
        <p className="-mt-1 text-center text-sm text-gray-400">
          {online ? 'Online games don’t stop – the zombies are still coming!' : 'The zombies are politely waiting.'}
        </p>
        <button className="btn btn-primary py-3 text-lg" onClick={() => setPaused(false)} autoFocus>
          ▶ Resume
        </button>
        {!guest && (
          <button className="btn btn-ghost" onClick={restart}>
            ↻ Restart
          </button>
        )}
        <button className="btn btn-ghost" onClick={() => setSettingsOpen(true)}>
          ⚙️ Settings
        </button>
        {controlMode === 'gesture' && (
          <button className="btn btn-ghost" onClick={() => setCalibrating(true)}>
            🎯 Recalibrate hand
          </button>
        )}
        <button className="btn btn-danger" onClick={goToMenu}>
          ⏏ Exit to menu
        </button>
      </motion.div>
    </motion.div>
  );
}
