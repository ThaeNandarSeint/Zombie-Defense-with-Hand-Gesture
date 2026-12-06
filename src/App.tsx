import { AnimatePresence, motion } from 'framer-motion';
import { useEffect } from 'react';
import { CameraSetup } from './components/CameraSetup/CameraSetup';
import { CalibrationOverlay } from './components/CameraSetup/CalibrationOverlay';
import { GameScreen } from './components/GameCanvas/GameScreen';
import { MainMenu } from './components/MainMenu/MainMenu';
import { AuthModal } from './components/Auth/AuthModal';
import { SettingsModal } from './components/Settings/SettingsModal';
import { handTracker } from './computer-vision/handTracker';
import { useTrackerSettingsSync } from './hooks/useHandTracking';
import { useNet } from './net/session';
import { useAuth } from './stores/authStore';
import { useGameStore } from './stores/gameStore';
import { useSettings } from './stores/settingsStore';
import { audio } from './utils/audio';

export default function App() {
  const screen = useGameStore((s) => s.screen);
  const controlMode = useGameStore((s) => s.controlMode);
  const calibrating = useGameStore((s) => s.calibrating);
  const volume = useSettings((s) => s.volume);
  useTrackerSettingsSync();

  useEffect(() => {
    void useAuth.getState().init();
  }, []);

  // Browsers only allow audio after a user gesture.
  useEffect(() => {
    const unlock = () => audio.init();
    window.addEventListener('pointerdown', unlock, { once: true });
    window.addEventListener('keydown', unlock, { once: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, []);

  useEffect(() => audio.setMasterVolume(volume), [volume]);

  // Back at the main menu means leaving any online game.
  useEffect(() => {
    if (screen === 'menu') useNet.getState().leave();
  }, [screen]);

  // Only spend CPU on hand inference when it matters.
  useEffect(() => {
    const needed = screen === 'setup' || calibrating || (screen === 'playing' && controlMode === 'gesture');
    handTracker.setActive(needed);
  }, [screen, controlMode, calibrating]);

  const inGame = screen === 'playing' || screen === 'gameover';

  return (
    <div className="relative h-full w-full overflow-hidden bg-night">
      <AnimatePresence mode="wait">
        {screen === 'menu' && (
          <motion.div key="menu" className="absolute inset-0" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <MainMenu />
          </motion.div>
        )}
        {screen === 'setup' && (
          <motion.div key="setup" className="absolute inset-0" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
            <CameraSetup />
          </motion.div>
        )}
        {inGame && (
          <motion.div key="game" className="absolute inset-0" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <GameScreen />
          </motion.div>
        )}
      </AnimatePresence>
      <SettingsModal />
      <AuthModal />
      <AnimatePresence>{calibrating && <CalibrationOverlay key="calib" />}</AnimatePresence>
    </div>
  );
}
