import { useState } from 'react';
import { GAME_MODES } from '../../game/config/gameModes';
import type { GameModeId } from '../../types/game';
import { loadHighScores } from '../../utils/storage';
import { Modal } from '../common/Modal';

export function HighScoresModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [tab, setTab] = useState<GameModeId>('survival');
  const table = loadHighScores();
  const list = table[tab] ?? [];
  return (
    <Modal open={open} onClose={onClose} title="High scores">
      <div className="mb-4 flex gap-2">
        {(Object.keys(GAME_MODES) as GameModeId[]).map((id) => (
          <button key={id} className={`btn px-3 py-1.5 text-sm ${tab === id ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setTab(id)}>
            {GAME_MODES[id].emoji} {GAME_MODES[id].name}
          </button>
        ))}
      </div>
      {list.length === 0 ? (
        <p className="py-8 text-center text-gray-400">No scores yet. The zombies are undefeated… for now.</p>
      ) : (
        <table className="w-full text-sm">
          <thead className="text-left text-gray-500">
            <tr>
              <th className="py-1">#</th>
              <th>Score</th>
              <th>Kills</th>
              <th>{tab === 'boss_battle' ? 'Bosses' : 'Waves'}</th>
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
      )}
    </Modal>
  );
}
