export interface AchievementDef {
  id: string;
  name: string;
  description: string;
  emoji: string;
}

export const ACHIEVEMENTS: AchievementDef[] = [
  { id: 'first_blood', name: 'First Blood (Green)', description: 'Eliminate your first zombie.', emoji: '🩸' },
  { id: 'headhunter', name: 'Headhunter', description: '10 headshots in one game.', emoji: '🎯' },
  { id: 'combo10', name: 'Combo Breaker', description: 'Reach a 10x kill combo.', emoji: '🔥' },
  { id: 'wave5', name: 'Still Breathing', description: 'Survive 5 waves.', emoji: '🫁' },
  { id: 'wave10', name: 'Apocalypse Veteran', description: 'Survive 10 waves.', emoji: '🎖️' },
  { id: 'boss_slayer', name: 'Boss Slayer', description: 'Defeat a boss zombie.', emoji: '👑' },
  { id: 'sharpshooter', name: 'Sharpshooter', description: '85%+ accuracy with at least 30 shots.', emoji: '🧐' },
  { id: 'trigger_happy', name: 'Trigger Happy', description: 'Fire 300 shots in one game.', emoji: '🔫' },
  { id: 'disco', name: 'Disco Inferno', description: 'Eliminate a dancing zombie. How could you?', emoji: '🕺' },
  { id: 'rude', name: 'Rude!', description: 'Eliminate a zombie that was waving at you.', emoji: '👋' },
  { id: 'close_call', name: 'Close Call', description: 'Finish a wave with under 15 health.', emoji: '😰' },
  { id: 'chain_reaction', name: 'Chain Reaction', description: 'Take out 3+ zombies with one explosion.', emoji: '💣' },
  { id: 'ice_ice', name: 'Ice Ice Zombie', description: 'Freeze 8+ zombies at once.', emoji: '🧊' },
  { id: 'ultimate', name: 'Hands Up!', description: 'Unleash the ultimate explosion.', emoji: '🙌' },
  { id: 'fashion', name: 'Fashion Police', description: 'Eliminate 5 zombies wearing costumes.', emoji: '🎩' },
];

export const ACHIEVEMENT_MAP: Record<string, AchievementDef> = Object.fromEntries(ACHIEVEMENTS.map((a) => [a.id, a]));
