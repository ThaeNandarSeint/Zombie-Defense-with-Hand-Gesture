import { create } from 'zustand';
import { api, type User } from '../api/client';

export type AuthTab = 'login' | 'register';

interface AuthStore {
  user: User | null;
  /** 'loading' until the first /me check finishes; 'offline' if the API couldn't be reached. */
  status: 'loading' | 'ready' | 'offline';
  modal: AuthTab | null;

  init: () => Promise<void>;
  login: (username: string, password: string) => Promise<void>;
  register: (username: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  openModal: (tab?: AuthTab) => void;
  closeModal: () => void;
}

export const useAuth = create<AuthStore>()((set) => ({
  user: null,
  status: 'loading',
  modal: null,

  init: async () => {
    try {
      set({ user: await api.me(), status: 'ready' });
    } catch {
      set({ user: null, status: 'offline' });
    }
  },
  login: async (username, password) => {
    const user = await api.login(username, password);
    set({ user, status: 'ready', modal: null });
  },
  register: async (username, password) => {
    const user = await api.register(username, password);
    set({ user, status: 'ready', modal: null });
  },
  logout: async () => {
    try {
      await api.logout();
    } finally {
      set({ user: null });
    }
  },
  openModal: (tab = 'login') => set({ modal: tab }),
  closeModal: () => set({ modal: null }),
}));
