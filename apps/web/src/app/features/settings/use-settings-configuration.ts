import { useEffect, useRef } from 'react';
import { useSetState } from 'react-use';
import { apiBaseUrl } from '../../api-base-url';
import { buildSettingsUpdates, type SettingsDocument } from './settings-types';

const initialState = {
  document: null as SettingsDocument | null,
  draft: {} as Record<string, string>, cleared: [] as string[],
  loading: false, saving: false, error: '', saved: false,
};

const readDocument = async (response: Response): Promise<SettingsDocument> => {
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new Error(typeof error.message === 'string' ? error.message : 'Could not load or save settings.');
  }
  const result = await response.json();
  if (!Array.isArray(result.fields) || typeof result.revision !== 'string' || typeof result.writeToken !== 'string') throw new Error('Could not read settings.');
  return result;
};

export const useSettingsConfiguration = (enabled: boolean) => {
  const [state, setState] = useSetState(initialState);
  const [{ loadVersion }, setLoadVersion] = useSetState({ loadVersion: 0 });
  const activeRequest = useRef<AbortController | null>(null);
  const savePending = useRef(false);
  const updates = state.document ? buildSettingsUpdates(state.document, state.draft, state.cleared) : {};
  const dirty = Object.keys(updates).length > 0;

  useEffect(() => {
    // Keep the form intact while the modal finishes its exit animation.
    if (!enabled) return;
    const controller = new AbortController();
    activeRequest.current = controller;
    setState({ ...initialState, loading: true });
    void fetch(`${apiBaseUrl}/settings`, { signal: controller.signal, cache: 'no-store' })
      .then(readDocument)
      .then((document) => { if (!controller.signal.aborted) setState({ document, loading: false }); })
      .catch((error) => { if (!controller.signal.aborted) setState({ loading: false, error: error.message }); });
    return () => { controller.abort(); activeRequest.current?.abort(); };
  }, [enabled, loadVersion, setState]);

  const save = async () => {
    if (!enabled || !state.document || !dirty || savePending.current) return;
    savePending.current = true;
    const controller = new AbortController();
    activeRequest.current = controller;
    setState({ saving: true, error: '', saved: false });
    try {
      const response = await fetch(`${apiBaseUrl}/settings`, {
        method: 'POST', signal: controller.signal,
        headers: { 'Content-Type': 'application/json', 'X-CyberFish-Settings-Token': state.document.writeToken },
        body: JSON.stringify({ revision: state.document.revision, updates }),
      });
      const document = await readDocument(response);
      if (!controller.signal.aborted) setState({ document, draft: {}, cleared: [], saved: true });
    } catch (error) {
      if (!controller.signal.aborted) setState({ error: (error as Error).message });
    } finally {
      savePending.current = false;
      if (!controller.signal.aborted) setState({ saving: false });
    }
  };

  return {
    ...state, dirty, save,
    reset: () => setState(initialState),
    reload: () => setLoadVersion((current) => ({ loadVersion: current.loadVersion + 1 })),
    change: (key: string, value: string) => setState((current) => ({ draft: { ...current.draft, [key]: value }, saved: false })),
    clearSecret: (key: string, clear: boolean) => setState((current) => ({
      draft: { ...current.draft, [key]: '' },
      cleared: clear ? [...current.cleared, key] : current.cleared.filter((item) => item !== key), saved: false,
    })),
  };
};
