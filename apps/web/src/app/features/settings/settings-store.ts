import { create } from 'zustand';
import { useQuickAccessStore } from '../quick-access/quick-access-store';
import { useShortcutReferenceStore } from '../shortcuts/shortcut-reference-store';
import { usePetSyncStore } from '../pet/pet-sync-store';

interface SettingsState {
  isOpen: boolean;
  open: () => void;
  close: () => void;
  toggle: () => void;
}

export const useSettingsStore = create<SettingsState>((set, get) => ({
  isOpen: false,
  open: () => {
    useQuickAccessStore.getState().close();
    useShortcutReferenceStore.getState().close();
    usePetSyncStore.getState().close();
    set({ isOpen: true });
  },
  close: () => set({ isOpen: false }),
  toggle: () => { if (get().isOpen) get().close(); else get().open(); },
}));
