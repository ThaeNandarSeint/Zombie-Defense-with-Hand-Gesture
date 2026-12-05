import { ACHIEVEMENTS } from '../../game/config/achievements';
import { loadAchievements } from '../../utils/storage';
import { Modal } from '../common/Modal';

export function AchievementsModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const unlocked = new Set(loadAchievements());
  return (
    <Modal open={open} onClose={onClose} title={`Achievements ${unlocked.size}/${ACHIEVEMENTS.length}`} wide>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3">
        {ACHIEVEMENTS.map((a) => {
          const got = unlocked.has(a.id);
          return (
            <div key={a.id} className={`flex gap-3 rounded-xl border p-3 ${got ? 'border-green-500/40 bg-green-500/10' : 'border-white/10 bg-white/5 opacity-60'}`}>
              <div className={`text-3xl ${got ? '' : 'grayscale'}`}>{got ? a.emoji : '🔒'}</div>
              <div>
                <div className="font-bold text-white">{a.name}</div>
                <div className="text-xs text-gray-400">{a.description}</div>
              </div>
            </div>
          );
        })}
      </div>
    </Modal>
  );
}
