import { create } from 'zustand';
import type { Banner, ControlMode, GameMessage, GameModeId, GameStats, HudSnapshot, MessageTone, Screen } from '../types/game';

let msgId = 1;

export type OnlineResult =
  | { state: 'idle' }
  | { state: 'guest' }
  /** Co-op runs don't go on the (solo) global leaderboard. */
  | { state: 'coop' }
  | { state: 'saving' }
  | { state: 'saved'; rank: number | null; personalBest: boolean }
  | { state: 'error'; message: string };

export interface AchievementToast {
  id: number;
  achievementId: string;
}

interface GameStore {
  screen: Screen;
  mode: GameModeId;
  controlMode: ControlMode | null;
  /** 1 = solo, 2 = local co-op (players on this machine). */
  players: 1 | 2;
  /** Online co-op selected (session state lives in net/session). */
  online: boolean;
  paused: boolean;
  /** Incremented to remount the engine for a fresh run. */
  runId: number;
  hud: HudSnapshot | null;
  messages: GameMessage[];
  banner: Banner | null;
  achievementToasts: AchievementToast[];
  lastStats: GameStats | null;
  highScoreRank: number;
  onlineResult: OnlineResult;
  settingsOpen: boolean;
  calibrating: boolean;

  goToMenu: () => void;
  chooseMode: (mode: GameModeId) => void;
  setPlayers: (players: 1 | 2) => void;
  setOnline: (online: boolean) => void;
  /** Change mode without leaving the current screen (online guest follows the host). */
  setMode: (mode: GameModeId) => void;
  startGame: (control: ControlMode) => void;
  restart: () => void;
  setPaused: (p: boolean) => void;
  setHud: (hud: HudSnapshot) => void;
  pushMessage: (text: string, tone: MessageTone) => void;
  showBanner: (title: string, subtitle: string | undefined, tone: MessageTone) => void;
  pushAchievement: (achievementId: string) => void;
  finishGame: (stats: GameStats, rank: number) => void;
  setOnlineResult: (runId: number, result: OnlineResult) => void;
  setSettingsOpen: (open: boolean) => void;
  setCalibrating: (on: boolean) => void;
}

export const useGameStore = create<GameStore>()((set, get) => ({
  screen: 'menu',
  mode: 'survival',
  controlMode: null,
  players: 1,
  online: false,
  paused: false,
  runId: 0,
  hud: null,
  messages: [],
  banner: null,
  achievementToasts: [],
  lastStats: null,
  highScoreRank: -1,
  onlineResult: { state: 'idle' },
  settingsOpen: false,
  calibrating: false,

  goToMenu: () => set({ screen: 'menu', paused: false, hud: null, messages: [], banner: null }),
  chooseMode: (mode) => set({ mode, screen: 'setup' }),
  setPlayers: (players) => set({ players }),
  setOnline: (online) => set({ online }),
  setMode: (mode) => set({ mode }),
  startGame: (controlMode) =>
    set((s) => ({ controlMode, screen: 'playing', paused: false, hud: null, messages: [], banner: null, lastStats: null, runId: s.runId + 1 })),
  restart: () => set((s) => ({ screen: 'playing', paused: false, hud: null, messages: [], banner: null, lastStats: null, runId: s.runId + 1 })),
  setPaused: (paused) => set({ paused }),
  setHud: (hud) => set({ hud }),
  pushMessage: (text, tone) => {
    const id = msgId++;
    set((s) => ({ messages: [...s.messages.slice(-3), { id, text, tone }] }));
    setTimeout(() => set((s) => ({ messages: s.messages.filter((m) => m.id !== id) })), 3200);
  },
  showBanner: (title, subtitle, tone) => {
    const id = msgId++;
    set({ banner: { id, title, subtitle, tone } });
    setTimeout(() => {
      if (get().banner?.id === id) set({ banner: null });
    }, 2600);
  },
  pushAchievement: (achievementId) => {
    const id = msgId++;
    set((s) => ({ achievementToasts: [...s.achievementToasts, { id, achievementId }] }));
    setTimeout(() => set((s) => ({ achievementToasts: s.achievementToasts.filter((a) => a.id !== id) })), 4000);
  },
  finishGame: (lastStats, highScoreRank) => set({ lastStats, highScoreRank, screen: 'gameover', onlineResult: { state: 'idle' } }),
  setOnlineResult: (runId, onlineResult) => {
    if (get().runId === runId && get().screen === 'gameover') set({ onlineResult });
  },
  setSettingsOpen: (settingsOpen) => set({ settingsOpen }),
  setCalibrating: (calibrating) => set({ calibrating }),
}));
