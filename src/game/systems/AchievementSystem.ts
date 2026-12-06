import { audio } from '../../utils/audio';
import { loadAchievements, saveAchievements } from '../../utils/storage';
import { ACHIEVEMENT_MAP } from '../config/achievements';

export class AchievementSystem {
  private unlocked: Set<string>;
  readonly thisRun: string[] = [];
  costumeKills = 0;

  constructor(
    private onUnlock: (id: string) => void,
    /** Called for every unlock attempt, even already-owned ones (online host forwards them). */
    private onAttempt: (id: string) => void = () => {},
  ) {
    this.unlocked = new Set(loadAchievements());
  }

  unlock(id: string): void {
    this.onAttempt(id);
    if (!ACHIEVEMENT_MAP[id] || this.unlocked.has(id)) return;
    this.unlocked.add(id);
    this.thisRun.push(id);
    saveAchievements([...this.unlocked]);
    audio.play('achievement');
    this.onUnlock(id);
  }
}
