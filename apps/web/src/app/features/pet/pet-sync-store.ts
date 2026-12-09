import { create } from 'zustand';
import { apiBaseUrl } from '../../api-base-url';
import type { PetClip } from './pet-clips';
import { usePetCatalogStore } from './pet-catalog-store';

export interface PetSyncStatus {
  phase: 'idle' | 'checking' | 'downloading' | 'complete' | 'error';
  completed: number;
  total: number;
  added: number;
  updated: number;
  message: string;
  catalogRevision: string | null;
}

interface PetSyncState {
  isOpen: boolean;
  connected: boolean;
  requestPending: boolean;
  error: string;
  writeToken: string;
  status: PetSyncStatus;
  open: () => void;
  close: () => void;
  load: (signal?: AbortSignal) => Promise<boolean>;
  start: () => Promise<void>;
  receive: (status: PetSyncStatus) => void;
  connection: (connected: boolean) => void;
}

let catalogRequest = 0;
const phases = new Set(['idle', 'checking', 'downloading', 'complete', 'error']);
export const isPetSyncStatus = (value: unknown): value is PetSyncStatus => {
  const status = value as PetSyncStatus | null;
  return !!status && phases.has(status.phase) && typeof status.message === 'string' &&
    ['completed', 'total', 'added', 'updated'].every((key) => Number.isFinite(status[key as keyof PetSyncStatus]) && Number(status[key as keyof PetSyncStatus]) >= 0);
};
export const petSyncBusy = (status: PetSyncStatus) => status.phase === 'checking' || status.phase === 'downloading';

export const normalizeSyncedClips = (clips: PetClip[]) => clips.map((clip) => ({
  ...clip, src: clip.src.startsWith('/pet/assets/') ? `${apiBaseUrl.replace(/\/+$/, '')}${clip.src}` : clip.src,
}));

const readCatalog = async (signal?: AbortSignal) => {
  const response = await fetch(`${apiBaseUrl}/pet/catalog`, { signal, cache: 'no-store' });
  if (!response.ok) throw new Error('Could not load animation sync. Check that the CyberFish service is running.');
  const catalog = await response.json();
  if (!Array.isArray(catalog.clips) || typeof catalog.revision !== 'string' || typeof catalog.writeToken !== 'string' ||
    !(catalog.sourceCommit === null || typeof catalog.sourceCommit === 'string') ||
    !(catalog.checkedAt === null || (typeof catalog.checkedAt === 'string' && Number.isFinite(Date.parse(catalog.checkedAt))))) throw new Error('Could not read the animation catalog.');
  return { ...catalog, clips: normalizeSyncedClips(catalog.clips) };
};

export const usePetSyncStore = create<PetSyncState>((set, get) => ({
  isOpen: false, connected: false, requestPending: false, error: '', writeToken: '',
  status: { phase: 'idle', completed: 0, total: 0, added: 0, updated: 0, message: '', catalogRevision: null },
  open: () => set({ isOpen: true }),
  close: () => set({ isOpen: false }),
  connection: (connected) => set({ connected }),
  receive: (status) => set({ status, connected: true, error: status.phase === 'error' ? status.message : '' }),
  load: async (signal) => {
    const version = ++catalogRequest;
    try {
      const catalog = await readCatalog(signal);
      if (signal?.aborted || version !== catalogRequest) return false;
      usePetCatalogStore.getState().setCatalog(catalog);
      set({ writeToken: catalog.writeToken, error: '' });
      return true;
    } catch (error) {
      if (!signal?.aborted && version === catalogRequest) set({ error: (error as Error).message });
      return false;
    }
  },
  start: async () => {
    if (get().requestPending || petSyncBusy(get().status)) return;
    set({ requestPending: true, error: '' });
    try {
      // A reconnect may refresh the visible catalog while this click is pending.
      // Its request ordering must not cancel the user's intent to start syncing.
      const version = ++catalogRequest;
      const catalog = await readCatalog();
      if (version === catalogRequest) {
        usePetCatalogStore.getState().setCatalog(catalog);
        set({ writeToken: catalog.writeToken });
      }
      const beforeRequest = get().status;
      const response = await fetch(`${apiBaseUrl}/pet/sync`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CyberFish-Pet-Token': catalog.writeToken },
        body: '{}',
      });
      const body = await response.json();
      if (!response.ok) throw new Error(typeof body.message === 'string' ? body.message : 'Could not start animation sync.');
      // Live progress can finish before the accepted HTTP response reaches us.
      if (get().status === beforeRequest && isPetSyncStatus(body)) get().receive(body);
    } catch (error) { set({ error: (error as Error).message }); }
    finally { set({ requestPending: false }); }
  },
}));
