import { create } from 'zustand';
import type { AuthUser } from '../types';

const SESSION_FLAG = 'sfa-web-session';

interface AuthState {
  user: AuthUser | null;
  isAuthenticated: boolean;
  login: (user: AuthUser) => void;
  logout: () => void;
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  isAuthenticated: false,
  login: (user) => {
    localStorage.setItem(SESSION_FLAG, '1');
    set({ user, isAuthenticated: true });
  },
  logout: () => {
    localStorage.removeItem(SESSION_FLAG);
    set({ user: null, isAuthenticated: false });
  },
}));

export const hasSessionFlag = (): boolean => localStorage.getItem(SESSION_FLAG) === '1';

export const clearSessionFlag = (): void => localStorage.removeItem(SESSION_FLAG);
