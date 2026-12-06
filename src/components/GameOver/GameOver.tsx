import { animate, motion, useMotionValue, useTransform } from 'framer-motion';
import { useEffect, useMemo } from 'react';
import { ACHIEVEMENT_MAP } from '../../game/config/achievements';
import { GAME_MODES } from '../../game/config/gameModes';
import { GAME_OVER_LINES, VICTORY_LINES } from '../../game/config/messages';
import { useAuth } from '../../stores/authStore';
import { useGameStore } from '../../stores/gameStore';
import { useNet } from '../../net/session';
import { pick } from '../../utils/math';
import { submitOnlineScore } from '../../utils/onlineScores';
import type { PlayerStats } from '../../types/game';

function CountUp({ value }: { value: number }) {
  const mv = useMotionValue(0);
  const text = useTransform(mv, (v) => Math.round(v).toLocaleString());
  useEffect(() => {
    const c = animate(mv, value, { duration: 1.4, ease: 'easeOut' });
    return () => c.stop();
  }, [mv, value]);
  return <motion.span>{text}</motion.span>;
}

/** Global-leaderboard status for this run: saving, rank, or a prompt to sign in. */
function OnlineStatus() {
  const result = useGameStore((s) => s.onlineResult);
  const stats = useGameStore((s) => s.lastStats);
  const runId = useGameStore((s) => s.runId);
  const user = useAuth((s) => s.user);
  const openModal = useAuth((s) => s.openModal);

  // Signed in from this screen: post the run they just finished.
  useEffect(() => {
    if (user && stats && result.state === 'guest') void submitOnlineScore(stats, runId);
  }, [user, stats, runId, result.state]);

  switch (result.state) {
    case 'idle':
      return null;
    case 'coop':
      return <div className="mt-3 text-sm text-gray-400">👥 Co-op runs are ranked on this device only – the global leaderboard is solo.</div>;
    case 'saving':
      return <div className="mt-3 text-sm text-gray-400">Posting to the global leaderboard…</div>;
    case 'guest':
      return (
        <div className="mt-3 text-sm text-gray-300">
          <button className="font-bold text-toxic hover:underline" onClick={() => openModal('login')}>
            Sign in
          </button>{' '}
          to post this score to the global leaderboard.
        </div>
      );
    case 'error':
      return (
        <div className="mt-3 text-sm text-red-300">
          Couldn’t post your score: {result.message}{' '}
          {stats && (
            <button className="font-bold underline" onClick={() => void submitOnlineScore(stats, runId)}>
              Retry
            </button>
          )}
        </div>
      );
    case 'saved':
      return (
        <div className="mt-3 text-sm font-bold text-sky-300">
          🌍 {result.personalBest ? 'New personal best! ' : ''}
          {result.rank !== null ? `You’re #${result.rank.toLocaleString()} worldwide in this mode.` : 'Score posted.'}
          {!result.personalBest && <span className="font-normal text-gray-400"> (Your best run counts on the board.)</span>}
        </div>
      );
  }
}

/** Co-op: who carried the team. */
function PlayerBreakdown({ players }: { players: PlayerStats[] }) {
  const mvp = players.reduce((best, p) => (p.points > best.points ? p : best), players[0]);
  const tie = players.every((p) => p.points === mvp.points);
  return (
    <div className="mt-5 grid grid-cols-2 gap-3">
      {players.map((p) => {
        const isMvp = !tie && p === mvp;
        return (
          <div key={p.name} className="rounded-xl border bg-white/5 p-3 text-left" style={{ borderColor: isMvp ? p.color : 'rgba(255,255,255,0.1)' }}>
            <div className="flex items-center justify-between">
              <span className="font-extrabold" style={{ color: p.color }}>
                {p.name}
              </span>
              {isMvp && <span className="rounded-full bg-yellow-400 px-2 py-0.5 text-xs font-extrabold text-black">👑 MVP</span>}
            </div>
            <div className="text-2xl font-extrabold tabular-nums text-white">{p.points.toLocaleString()}</div>
            <div className="text-xs text-gray-400">
              {p.kills} kills · {p.headshots} headshots · {Math.round(p.accuracy * 100)}% accuracy
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function GameOver() {
  const stats = useGameStore((s) => s.lastStats);
  const rank = useGameStore((s) => s.highScoreRank);
  const restart = useGameStore((s) => s.restart);
  const goToMenu = useGameStore((s) => s.goToMenu);
  const online = useGameStore((s) => s.online);
  const net = useNet();
  const line = useMemo(() => {
    if (!stats) return '';
    if (stats.victory) return stats.mode === 'time_attack' ? 'Time’s up – and you’re still breathing!' : pick(VICTORY_LINES);
    if (stats.accuracy < 0.3 && stats.shotsFired > 10) return 'Congratulations! You survived your own terrible aim! (Briefly.)';
    return pick(GAME_OVER_LINES);
  }, [stats]);

  if (!stats) return null;
  const mode = GAME_MODES[stats.mode];
  const coop = stats.players.length > 1;
  const guest = online && net.role === 'guest';
  const linked = net.status === 'paired';
  const items: [string, string | number][] = [
    ['Zombies eliminated', stats.kills],
    [stats.mode === 'boss_battle' ? 'Bosses defeated' : 'Waves survived', stats.wavesSurvived],
    ['Accuracy', `${Math.round(stats.accuracy * 100)}%`],
    ['Headshots', stats.headshots],
    ['Best combo', `${stats.bestCombo}x`],
    ['Time', `${Math.floor(stats.timeSurvived / 60)}:${String(Math.floor(stats.timeSurvived % 60)).padStart(2, '0')}`],
  ];

  return (
    <motion.div className="absolute inset-0 z-40 flex items-center justify-center overflow-y-auto bg-black/75 p-4 backdrop-blur-sm" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
      <motion.div className="panel w-full max-w-2xl p-8 text-center" initial={{ y: 40, scale: 0.95 }} animate={{ y: 0, scale: 1 }} transition={{ type: 'spring', stiffness: 160, damping: 18 }}>
        <div className={`font-horror text-7xl tracking-wider ${stats.victory ? 'text-toxic text-glow-green' : 'text-blood text-glow-red'}`}>{stats.victory ? 'Victory!' : coop ? 'You both got eaten' : 'You got eaten'}</div>
        <p className="mt-2 text-lg text-gray-300">{line}</p>

        <div className="mt-6 text-xs uppercase tracking-widest text-gray-500">
          {mode.emoji} {mode.name}
          {coop ? ' co-op · Team score' : ' · Final score'}
        </div>
        <div className="text-6xl font-extrabold tabular-nums text-white">
          <CountUp value={stats.score} />
        </div>
        {rank === 0 && (
          <motion.div className="mt-2 inline-block rounded-full bg-yellow-400 px-4 py-1 font-extrabold text-black" initial={{ scale: 0 }} animate={{ scale: [0, 1.3, 1] }} transition={{ delay: 1.4 }}>
            🏆 NEW HIGH SCORE!
          </motion.div>
        )}
        {rank > 0 && (
          <div className="mt-2 text-sm font-bold text-yellow-300">
            #{rank + 1} on this device’s {coop ? 'co-op ' : ''}
            {mode.name} high scores
          </div>
        )}
        <OnlineStatus />
        {coop && <PlayerBreakdown players={stats.players} />}

        <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3">
          {items.map(([label, value], i) => (
            <motion.div key={label} className="rounded-xl border border-white/10 bg-white/5 p-3" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.3 + i * 0.08 }}>
              <div className="text-2xl font-extrabold text-white">{value}</div>
              <div className="text-xs text-gray-400">{label}</div>
            </motion.div>
          ))}
        </div>

        {stats.achievements.length > 0 && (
          <div className="mt-5">
            <div className="mb-2 text-xs uppercase tracking-widest text-yellow-300">Achievements unlocked</div>
            <div className="flex flex-wrap justify-center gap-2">
              {stats.achievements.map((id) => (
                <span key={id} className="rounded-full border border-yellow-400/40 bg-yellow-400/10 px-3 py-1 text-sm">
                  {ACHIEVEMENT_MAP[id]?.emoji} {ACHIEVEMENT_MAP[id]?.name}
                </span>
              ))}
            </div>
          </div>
        )}

        <div className="mt-8 flex justify-center gap-3">
          {/* Not focused in co-op: P2 fires with Enter, and a held key would instantly restart. */}
          {guest ? (
            <button className="btn btn-primary px-8 py-3 text-lg" disabled>
              {linked ? '⏳ Waiting for host to play again…' : '🔌 Host left'}
            </button>
          ) : (
            <button className="btn btn-primary px-8 py-3 text-lg" onClick={restart} autoFocus={!coop}>
              ↻ Play again{online && linked ? ' together' : ''}
            </button>
          )}
          <button className="btn btn-ghost px-6 py-3 text-lg" onClick={goToMenu}>
            Main menu
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}
