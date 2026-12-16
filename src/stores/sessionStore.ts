import { create } from 'zustand';
import type { Profile } from '../types/project';
import { backend } from '../services';

interface SessionState {
  profile: Profile | null;
  ready: boolean;
  init: () => Promise<void>;
  setProfile: (p: Profile | null) => void;
}

export const useSession = create<SessionState>((set) => ({
  profile: null,
  ready: false,
  init: async () => {
    try {
      const p = await backend.getProfile();
      set({ profile: p, ready: true });
    } catch {
      set({ profile: null, ready: true });
    }
    backend.onAuthChange((p) => set({ profile: p }));
  },
  setProfile: (profile) => set({ profile }),
}));
