import { AnimatePresence, motion } from 'framer-motion';
import { ACHIEVEMENT_MAP } from '../../game/config/achievements';
import { GAME_MODES } from '../../game/config/gameModes';
import { useGameStore } from '../../stores/gameStore';
import { useNet } from '../../net/session';
import { AmmoCounter } from '../AmmoCounter/AmmoCounter';
import { HealthBar } from '../HealthBar/HealthBar';
import { AbilityBar } from './AbilityBar';

const TONE_STYLE = {
  funny: 'border-fuchsia-400/50 text-fuchsia-100',
  info: 'border-sky-400/40 text-sky-100',
  danger: 'border-red-500/60 text-red-100',
  good: 'border-green-400/50 text-green-100',
} as const;

export function GameHUD() {
  const hud = useGameStore((s) => s.hud);
  const mode = useGameStore((s) => s.mode);
  const controlMode = useGameStore((s) => s.controlMode);
  const messages = useGameStore((s) => s.messages);
  const banner = useGameStore((s) => s.banner);
  const toasts = useGameStore((s) => s.achievementToasts);
  const setPaused = useGameStore((s) => s.setPaused);
  const screen = useGameStore((s) => s.screen);
  const online = useGameStore((s) => s.online);
  const netRole = useNet((s) => s.role);
  if (!hud) return null;
  const m = GAME_MODES[mode];
  const coop = hud.players.length > 1;
  const handsMissing = hud.players.filter((p) => p.gestures && !p.handVisible);
  // Online: which of the two guns is this machine's.
  const me = online ? (netRole === 'guest' ? 1 : 0) : -1;

  return (
    <div className="pointer-events-none absolute inset-0 select-none">
      {/* top-left */}
      <div className="absolute left-4 top-4 flex flex-col gap-2">
        <HealthBar health={hud.health} max={hud.maxHealth} />
        <div className="panel px-3 py-2">
          <div className="text-[10px] font-semibold uppercase tracking-widest text-gray-500">Score</div>
          <motion.div key={hud.score} initial={{ scale: 1.15 }} animate={{ scale: 1 }} className="text-3xl font-extrabold tabular-nums text-white">
            {hud.score.toLocaleString()}
          </motion.div>
          {hud.combo > 1 && (
            <div className="text-sm font-extrabold text-yellow-300">
              {hud.combo} combo · x{hud.multiplier}
            </div>
          )}
        </div>
      </div>

      {/* top-centre */}
      <div className="absolute left-1/2 top-4 flex -translate-x-1/2 flex-col items-center gap-2">
        <div className="panel flex items-center gap-5 px-5 py-2">
          <Stat label={mode === 'boss_battle' ? 'Boss' : mode === 'time_attack' ? 'Level' : 'Wave'} value={hud.wave || '–'} color={m.accent} />
          {hud.timeLeft !== null && <Stat label="Time" value={`${hud.timeLeft}s`} color={hud.timeLeft <= 10 ? '#f43f5e' : '#facc15'} pulse={hud.timeLeft <= 10} />}
          <Stat label="Zombies" value={hud.zombiesLeft} color="#e5e7eb" />
        </div>
        {hud.boss && (
          <motion.div className="panel w-[min(560px,70vw)] px-4 py-2" initial={{ y: -20, opacity: 0 }} animate={{ y: 0, opacity: 1 }}>
            <div className="flex justify-between text-sm">
              <span className="font-extrabold text-blood">👑 {hud.boss.name}</span>
              <span className="text-gray-400">
                {hud.boss.title} · Phase {hud.boss.phase}/3
              </span>
            </div>
            <div className="relative mt-1 h-3 overflow-hidden rounded-full bg-white/10">
              <motion.div className="h-full bg-gradient-to-r from-rose-500 to-fuchsia-600" animate={{ width: `${hud.boss.hpPct * 100}%` }} />
              <span className="absolute left-[33%] top-0 h-full w-0.5 bg-black/70" />
              <span className="absolute left-[66%] top-0 h-full w-0.5 bg-black/70" />
            </div>
          </motion.div>
        )}
        <div className="flex flex-col items-center gap-1.5">
          <AnimatePresence>
            {messages.map((msg) => (
              <motion.div
                key={msg.id}
                className={`panel border px-4 py-1.5 text-center text-sm font-bold ${TONE_STYLE[msg.tone]}`}
                initial={{ opacity: 0, y: -10, scale: 0.9 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, scale: 0.9 }}
              >
                {msg.text}
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      </div>

      {/* top-right */}
      <div className="pointer-events-auto absolute right-4 top-4 flex items-start gap-2">
        {screen === 'playing' && (
          <button className="btn btn-ghost px-3 py-2" onClick={() => setPaused(true)} aria-label="Pause">
            ⏸
          </button>
        )}
      </div>

      {/* achievements */}
      <div className="absolute right-4 top-20 flex w-72 flex-col gap-2">
        <AnimatePresence>
          {toasts.map((t) => {
            const a = ACHIEVEMENT_MAP[t.achievementId];
            if (!a) return null;
            return (
              <motion.div key={t.id} className="panel flex items-center gap-3 border border-yellow-400/50 px-3 py-2" initial={{ x: 300 }} animate={{ x: 0 }} exit={{ x: 300, opacity: 0 }}>
                <span className="text-3xl">{a.emoji}</span>
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-widest text-yellow-300">Achievement unlocked</div>
                  <div className="font-extrabold text-white">{a.name}</div>
                  <div className="text-xs text-gray-400">{a.description}</div>
                </div>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>

      {/* bottom */}
      <div className="absolute bottom-4 left-1/2 -translate-x-1/2">
        <AbilityBar abilities={hud.abilities} ultimateCharge={hud.ultimateCharge} showKeys={controlMode !== 'gesture'} />
      </div>
      <div className="absolute bottom-4 right-4 flex flex-col gap-2">
        {hud.players.map((p, i) => (
          <AmmoCounter
            key={p.name}
            weapon={p.weapon}
            ammo={p.ammo}
            magSize={p.magSize}
            reserve={p.reserve}
            infinite={hud.infiniteAmmo}
            reloadProgress={p.reloadProgress}
            owner={coop ? { name: i === me ? `${p.name} (you)` : p.name, color: p.color, kills: p.kills } : undefined}
          />
        ))}
      </div>

      {/* banner */}
      <AnimatePresence>
        {banner && (
          <motion.div key={banner.id} className="absolute left-0 right-0 top-[30%] flex flex-col items-center" initial={{ opacity: 0, scale: 1.6 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, y: -30 }} transition={{ type: 'spring', stiffness: 220, damping: 18 }}>
            <div className={`font-horror text-6xl tracking-wider md:text-7xl ${banner.tone === 'danger' ? 'text-blood text-glow-red' : 'text-toxic text-glow-green'}`}>{banner.title}</div>
            {banner.subtitle && <div className="mt-2 rounded-full bg-black/60 px-4 py-1 text-lg font-bold text-gray-200">{banner.subtitle}</div>}
          </motion.div>
        )}
      </AnimatePresence>

      {/* countdown */}
      <AnimatePresence>
        {hud.countdown !== null && hud.countdown > 0 && (
          <motion.div key={hud.countdown} className="absolute inset-0 flex flex-col items-center justify-center" initial={{ opacity: 0, scale: 2 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.5 }}>
            <div className="font-horror text-[10rem] leading-none text-toxic text-glow-green">{hud.countdown}</div>
            <div className="text-xl font-bold text-gray-200">
              {online
                ? `You’re ${me === 1 ? 'P2 (blue)' : 'P1 (green)'} – ${controlMode === 'gesture' ? 'raise your hand and point ☝️' : 'grab your mouse 🖱️'}`
                : controlMode === 'gesture'
                ? coop
                  ? 'P1 on the left, P2 on the right – both raise a hand and point ☝️'
                  : 'Raise your hand and point ☝️'
                : coop
                  ? 'P1: mouse 🖱️ · P2: arrow keys + Enter ⌨️'
                  : 'Grab your mouse 🖱️'}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {handsMissing.length > 0 && hud.countdown === null && screen === 'playing' && (
        <div className="absolute left-1/2 top-[22%] -translate-x-1/2 rounded-full border border-yellow-400/40 bg-black/70 px-4 py-2 text-sm font-bold text-yellow-200">
          {coop
            ? `✋ ${handsMissing.map((p) => p.name).join(' & ')}: hand not detected – ${online ? 'move it into the camera view' : 'stay on your side of the camera'}`
            : '✋ Hand not detected – move it into the camera view'}
        </div>
      )}
    </div>
  );
}

function Stat({ label, value, color, pulse }: { label: string; value: string | number; color: string; pulse?: boolean }) {
  return (
    <div className="text-center">
      <div className="text-[10px] font-semibold uppercase tracking-widest text-gray-500">{label}</div>
      <div className={`text-2xl font-extrabold tabular-nums ${pulse ? 'animate-pulse' : ''}`} style={{ color }}>
        {value}
      </div>
    </div>
  );
}
