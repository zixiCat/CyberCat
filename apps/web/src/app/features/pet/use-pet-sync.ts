import { useEffect } from 'react';
import { SSE, type SSEvent } from 'sse.js';
import { apiBaseUrl } from '../../api-base-url';
import { isPetSyncStatus, usePetSyncStore } from './pet-sync-store';

/** One live connection updates every Sync entry and applies completed catalogs. */
export const usePetSync = () => {
  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    let loadedRevision: string | null = null;
    let previousPhase: string | null = null;
    const source = new SSE(`${apiBaseUrl}/pet/sync/stream`, { autoReconnect: true });
    const load = () => { if (active) void usePetSyncStore.getState().load(controller.signal); };
    const receive = (event: SSEvent) => {
      if (!active) return;
      try {
        const status: unknown = JSON.parse(String(event.data));
        if (!isPetSyncStatus(status)) return;
        usePetSyncStore.getState().receive(status);
        const finished = status.phase === 'complete' &&
          (previousPhase !== 'complete' || status.catalogRevision !== loadedRevision);
        previousPhase = status.phase;
        if (finished) {
          loadedRevision = status.catalogRevision;
          load();
        }
      } catch { /* A malformed event cannot replace a working catalog. */ }
    };
    source.addEventListener('snapshot', receive);
    source.addEventListener('state', receive);
    source.addEventListener('open', () => { if (active) { usePetSyncStore.getState().connection(true); load(); } });
    source.addEventListener('error', () => { if (active) usePetSyncStore.getState().connection(false); });
    load();
    source.stream();
    return () => { active = false; controller.abort(); source.close(); usePetSyncStore.getState().connection(false); };
  }, []);
};
