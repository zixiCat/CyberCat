import { create } from 'zustand';

interface QuickAccessState {
  isOpen: boolean;
  query: string;
  desktopShortcut: string;
  desktopShortcutAvailable: boolean;
  open: () => void;
  close: () => void;
  setQuery: (query: string) => void;
  setDesktopShortcut: (shortcut: string, available: boolean) => void;
}

export const useQuickAccessStore = create<QuickAccessState>((set) => ({
  isOpen: false,
  query: '',
  desktopShortcut: '',
  desktopShortcutAvailable: false,
  open: () => set({ isOpen: true }),
  close: () => set({ isOpen: false }),
  setQuery: (query) => set({ query }),
  setDesktopShortcut: (desktopShortcut, desktopShortcutAvailable) => set({ desktopShortcut, desktopShortcutAvailable }),
}));
