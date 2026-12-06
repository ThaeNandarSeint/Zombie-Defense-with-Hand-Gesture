import { useEffect, useState } from 'react';
import { api, type Leaderboard, type LeaderboardEntry, type LeaderboardPeriod } from '../../api/client';
import { GAME_MODES } from '../../game/config/gameModes';
import { useAuth } from '../../stores/authStore';
import type { GameModeId } from '../../types/game';
import { loadHighScores } from '../../utils/storage';
import { Modal } from '../common/Modal';

type Scope = LeaderboardPeriod | 'local' | 'coop';

const SCOPES: { id: Scope; label: string }[] = [
  { id: 'all', label: '🌍 All time' },
  { id: 'week', label: 'This week' },
  { id: 'day', label: 'Today' },
  { id: 'local', label: '📱 This device' },
  { id: 'coop', label: '👥 Co-op (this device)' },
];

const isDeviceScope = (s: Scope): s is 'local' | 'coop' => s === 'local' || s === 'coop';

type Load = { state: 'loading' } | { state: 'error'; message: string } | { state: 'done'; data: Leaderboard };

function waveLabel(mode: GameModeId) {
  return mode === 'boss_battle' ? 'Bosses' : 'Waves';
}

function GlobalBoard({ mode, period }: { mode: GameModeId; period: LeaderboardPeriod }) {
  const user = useAuth((s) => s.user);
  const openModal = useAuth((s) => s.openModal);
  const [load, setLoad] = useState<Load>({ state: 'loading' });

  useEffect(() => {
    let live = true;
    setLoad({ state: 'loading' });
    api
      .leaderboard(mode, period)
      .then((data) => live && setLoad({ state: 'done', data }))
      .catch((err: Error) => live && setLoad({ state: 'error', message: err.message }));
    return () => {
      live = false;
    };
    // Refetch when the signed-in user changes so "you" highlighting is right.
  }, [mode, period, user?.id]);

  if (load.state === 'loading') return <p className="py-10 text-center text-gray-400">Summoning the leaderboard…</p>;
  if (load.state === 'error') return <p className="py-10 text-center text-red-300">{load.message}</p>;

  const { entries, me, totalPlayers } = load.data;
  const meOffBoard = me && !entries.some((e) => e.isMe);

  return (
    <>
      {entries.length === 0 ? (
        <p className="py-10 text-center text-gray-400">No scores here yet. Be the first name on the wall.</p>
      ) : (
        <table className="w-full text-sm">
          <thead className="text-left text-gray-500">
            <tr>
              <th className="py-1">#</th>
              <th>Player</th>
              <th>Score</th>
              <th>Kills</th>
              <th>{waveLabel(mode)}</th>
              <th>Accuracy</th>
              <th>Date</th>
            </tr>
          </thead>
          <tbody>
            {entries.map((e) => (
              <Row key={e.username} e={e} />
            ))}
            {meOffBoard && (
              <>
                <tr>
                  <td colSpan={7} className="py-1 text-center text-gray-600">
                    ⋯
                  </td>
                </tr>
                <Row e={me} />
              </>
            )}
          </tbody>
        </table>
      )}
      <div className="mt-4 flex items-center justify-between text-xs text-gray-500">
        <span>
          {totalPlayers.toLocaleString()} player{totalPlayers === 1 ? '' : 's'} · best run per player
        </span>
        {!user && (
          <button className="font-bold text-toxic hover:underline" onClick={() => openModal('login')}>
            Sign in to get on the board →
          </button>
        )}
      </div>
    </>
  );
}

function Row({ e }: { e: LeaderboardEntry }) {
  const medal = ['🥇', '🥈', '🥉'][e.rank - 1];
  return (
    <tr className={`border-t border-white/5 ${e.isMe ? 'bg-toxic/10' : ''}`}>
      <td className="py-1.5 font-bold text-toxic">{medal ?? e.rank}</td>
      <td className={`max-w-[10rem] truncate font-semibold ${e.isMe ? 'text-toxic' : 'text-gray-200'}`}>
        {e.username}
        {e.isMe && <span className="ml-1 text-xs text-gray-400">(you)</span>}
      </td>
      <td className="font-bold tabular-nums text-white">{e.score.toLocaleString()}</td>
      <td className="tabular-nums">{e.kills}</td>
      <td className="tabular-nums">{e.waves}</td>
      <td className="tabular-nums">{Math.round(e.accuracy * 100)}%</td>
      <td className="text-gray-500">{new Date(e.createdAt).toLocaleDateString()}</td>
    </tr>
  );
}

function LocalBoard({ mode, coop }: { mode: GameModeId; coop: boolean }) {
  const list = loadHighScores(coop)[mode] ?? [];
  if (list.length === 0) return <p className="py-10 text-center text-gray-400">No scores yet. The zombies are undefeated… for now.</p>;
  return (
    <table className="w-full text-sm">
      <thead className="text-left text-gray-500">
        <tr>
          <th className="py-1">#</th>
          <th>Score</th>
          <th>Kills</th>
          <th>{waveLabel(mode)}</th>
          <th>Accuracy</th>
          <th>Date</th>
        </tr>
      </thead>
      <tbody>
        {list.map((e, i) => (
          <tr key={e.date + i} className="border-t border-white/5">
            <td className="py-1.5 font-bold text-toxic">{i + 1}</td>
            <td className="font-bold text-white">{e.score.toLocaleString()}</td>
            <td>{e.kills}</td>
            <td>{e.wave}</td>
            <td>{Math.round(e.accuracy * 100)}%</td>
            <td className="text-gray-500">{new Date(e.date).toLocaleDateString()}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function LeaderboardModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const offline = useAuth((s) => s.status === 'offline');
  const [mode, setMode] = useState<GameModeId>('survival');
  const [scope, setScope] = useState<Scope>('all');
  const effectiveScope = offline && !isDeviceScope(scope) ? 'local' : scope;

  return (
    <Modal open={open} onClose={onClose} title="Leaderboard" wide>
      <div className="mb-3 flex flex-wrap gap-2">
        {(Object.keys(GAME_MODES) as GameModeId[]).map((id) => (
          <button key={id} className={`btn px-3 py-1.5 text-sm ${mode === id ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setMode(id)}>
            {GAME_MODES[id].emoji} {GAME_MODES[id].name}
          </button>
        ))}
      </div>
      <div className="mb-4 flex flex-wrap gap-1 rounded-xl bg-black/30 p-1 text-sm">
        {SCOPES.map((s) => {
          const disabled = offline && !isDeviceScope(s.id);
          return (
            <button
              key={s.id}
              disabled={disabled}
              className={`rounded-lg px-3 py-1 font-semibold transition ${effectiveScope === s.id ? 'bg-white/15 text-white' : 'text-gray-400 hover:text-white'} disabled:cursor-not-allowed disabled:opacity-40`}
              onClick={() => setScope(s.id)}
            >
              {s.label}
            </button>
          );
        })}
      </div>
      {offline && <p className="mb-3 text-xs text-gray-500">The leaderboard server is unreachable, so only scores from this device are shown.</p>}
      {isDeviceScope(effectiveScope) ? <LocalBoard mode={mode} coop={effectiveScope === 'coop'} /> : <GlobalBoard mode={mode} period={effectiveScope} />}
    </Modal>
  );
}
