import { AnimatePresence, motion } from 'framer-motion';
import { useState } from 'react';
import { GAME_MODES } from '../../game/config/gameModes';
import { useGameStore } from '../../stores/gameStore';
import type { GameModeId } from '../../types/game';
import { audio } from '../../utils/audio';
import { loadHighScores } from '../../utils/storage';
import { UserBadge } from '../Auth/UserBadge';
import { Logo } from '../common/Logo';
import { AchievementsModal } from './AchievementsModal';
import { InstructionsModal } from './InstructionsModal';
import { LeaderboardModal } from './LeaderboardModal';
import { MenuBackground } from './MenuBackground';

type Panel = 'none' | 'instructions' | 'scores' | 'achievements';

export function MainMenu() {
  const chooseMode = useGameStore((s) => s.chooseMode);
  const setSettingsOpen = useGameStore((s) => s.setSettingsOpen);
  const [picking, setPicking] = useState(false);
  const [panel, setPanel] = useState<Panel>('none');
  const scores = loadHighScores();

  const click = () => audio.play('click');

  return (
    <div className="relative h-full w-full">
      <MenuBackground />
      <div className="absolute inset-0 bg-gradient-to-r from-black/85 via-black/45 to-black/10" />
      <div className="scanlines absolute inset-0" />
      <div className="absolute right-4 top-4 z-20">
        <UserBadge />
      </div>

      <div className="relative z-10 flex h-full flex-col justify-center gap-6 overflow-y-auto px-[6vw] py-6">
        <Logo />
        <p className="max-w-md text-lg text-gray-300">
          Your hands are the controller. Point, pinch and punch the air to survive the
          <span className="text-blood"> brain-hungry</span> horde – webcam required, dignity optional.
        </p>

        <AnimatePresence mode="wait">
          {!picking ? (
            <motion.div key="main" className="flex max-w-xs flex-col gap-3" initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }}>
              <button
                className="btn btn-primary py-4 text-2xl"
                onClick={() => {
                  click();
                  setPicking(true);
                }}
                autoFocus
              >
                ▶ PLAY
              </button>
              <div className="grid grid-cols-2 gap-3">
                <button className="btn btn-ghost" onClick={() => (click(), setPanel('instructions'))}>
                  📖 How to play
                </button>
                <button className="btn btn-ghost" onClick={() => (click(), setPanel('scores'))}>
                  🏆 Leaderboard
                </button>
                <button className="btn btn-ghost" onClick={() => (click(), setPanel('achievements'))}>
                  🎖️ Achievements
                </button>
                <button className="btn btn-ghost" onClick={() => (click(), setSettingsOpen(true))}>
                  ⚙️ Settings
                </button>
              </div>
            </motion.div>
          ) : (
            <motion.div key="modes" className="flex flex-col gap-4" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 20 }}>
              <div className="grid max-w-4xl grid-cols-1 gap-4 md:grid-cols-3">
                {(Object.keys(GAME_MODES) as GameModeId[]).map((id, i) => {
                  const m = GAME_MODES[id];
                  const best = scores[id]?.[0]?.score;
                  return (
                    <motion.button
                      key={id}
                      className="panel group flex flex-col gap-2 p-5 text-left transition hover:-translate-y-1"
                      style={{ boxShadow: `0 0 0 1px ${m.accent}33, 0 10px 40px rgba(0,0,0,0.5)` }}
                      initial={{ opacity: 0, y: 20 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: i * 0.08 }}
                      whileHover={{ scale: 1.03 }}
                      onClick={() => {
                        click();
                        chooseMode(id);
                      }}
                    >
                      <span className="text-4xl">{m.emoji}</span>
                      <span className="text-2xl font-extrabold" style={{ color: m.accent }}>
                        {m.name}
                      </span>
                      <span className="text-sm font-semibold text-gray-200">{m.tagline}</span>
                      <span className="text-sm text-gray-400">{m.description}</span>
                      <span className="mt-auto pt-2 text-xs text-gray-500">{best ? `Best: ${best.toLocaleString()}` : 'No score yet'}</span>
                    </motion.button>
                  );
                })}
              </div>
              <button className="btn btn-ghost w-fit" onClick={() => setPicking(false)}>
                ← Back
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <div className="pointer-events-none absolute bottom-3 right-4 text-xs text-gray-500">
        Hand tracking runs 100% in your browser – no video ever leaves your device.
      </div>

      <InstructionsModal open={panel === 'instructions'} onClose={() => setPanel('none')} />
      <LeaderboardModal open={panel === 'scores'} onClose={() => setPanel('none')} />
      <AchievementsModal open={panel === 'achievements'} onClose={() => setPanel('none')} />
    </div>
  );
}
