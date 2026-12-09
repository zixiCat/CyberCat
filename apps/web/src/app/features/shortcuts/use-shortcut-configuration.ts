import { useEffect } from 'react';
import { useSetState } from 'react-use';
import { apiBaseUrl } from '../../api-base-url';

interface ShortcutConfigurationState {
  selectionAssistantShortcut: string | null;
  selectionSpeakerShortcut: string | null;
  isLoading: boolean;
  error: string | null;
}

const initialState: ShortcutConfigurationState = {
  selectionAssistantShortcut: null,
  selectionSpeakerShortcut: null,
  isLoading: false,
  error: null,
};

export const useShortcutConfiguration = (enabled: boolean): ShortcutConfigurationState => {
  const [state, setState] = useSetState<ShortcutConfigurationState>(initialState);

  useEffect(() => {
    if (!enabled) {
      setState(initialState);
      return;
    }

    const controller = new AbortController();
    setState({ ...initialState, isLoading: true });

    const load = async () => {
      try {
        const response = await fetch(`${apiBaseUrl}/shortcuts`, { signal: controller.signal });
        if (!response.ok) throw new Error('Shortcut configuration request failed.');
        const configuration: unknown = await response.json();
        if (!configuration || typeof configuration !== 'object'
          || !('selectionAssistantShortcut' in configuration) || typeof configuration.selectionAssistantShortcut !== 'string'
          || !('selectionSpeakerShortcut' in configuration) || typeof configuration.selectionSpeakerShortcut !== 'string') {
          throw new Error('Shortcut configuration response is invalid.');
        }
        if (!controller.signal.aborted) {
          setState({
            selectionAssistantShortcut: configuration.selectionAssistantShortcut,
            selectionSpeakerShortcut: configuration.selectionSpeakerShortcut,
            isLoading: false,
          });
        }
      } catch {
        if (!controller.signal.aborted) {
          setState({ ...initialState, error: 'Could not load configured shortcuts. Reopen this dialog to try again.' });
        }
      }
    };
    void load();
    return () => controller.abort();
  }, [enabled, setState]);

  return state;
};
