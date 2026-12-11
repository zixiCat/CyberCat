import { useEffect, useRef } from 'react';
import { useQuickAccessStore } from '../quick-access/quick-access-store';
import { useSettingsStore } from '../settings/settings-store';
import type { PetNoticeKind } from './pet-animation-policy';

const NOTICE_COOLDOWN_MS = 10_000;
const INPUT_DEBOUNCE_MS = 250;
const workspaceHashes = new Set(['#command-library', '#learn', '#selection-assistant', '#translation', '#command-output']);

/** Quiet observations of ordinary app use; real operations keep animation priority. */
export function usePetUserReactions(onNotice: (kind: PetNoticeKind) => void, disabled: boolean) {
  const notifyRef = useRef(onNotice);
  const lastNoticeAt = useRef(-Infinity);
  notifyRef.current = onNotice;

  useEffect(() => {
    if (disabled) return;
    let typingTimer: ReturnType<typeof setTimeout> | undefined;
    const cancelTyping = () => {
      clearTimeout(typingTimer);
      typingTimer = undefined;
    };
    const notify = (kind: PetNoticeKind) => {
      cancelTyping();
      const now = Date.now();
      if (document.hidden || now - lastNoticeAt.current < NOTICE_COOLDOWN_MS) return;
      lastNoticeAt.current = now;
      notifyRef.current(kind);
    };
    const input = (event: Event) => {
      cancelTyping();
      if ((event as InputEvent).isComposing || document.hidden) return;
      const target = event.target;
      if (!(target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement)
        || !target.matches('.workspace-content input, .workspace-content textarea')) return;
      typingTimer = setTimeout(() => notify('typing'), INPUT_DEBOUNCE_MS);
    };
    const navigate = () => {
      if (workspaceHashes.has(window.location.hash)) notify('navigate');
    };
    const navigationClick = (event: MouseEvent) => {
      if (event.button !== 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const link = event.target instanceof Element
        ? event.target.closest('.workspace-navigation a[href^="#"]') : null;
      // Ant Design updates anchors with replaceState, which has no hashchange event.
      if (link && workspaceHashes.has(link.getAttribute('href') ?? '')) notify('navigate');
    };
    const unsubscribe = useQuickAccessStore.subscribe((state, previous) => {
      if (state.isOpen && !previous.isOpen) notify('search');
    });
    const unsubscribeSettings = useSettingsStore.subscribe((state, previous) => {
      if (state.isOpen && !previous.isOpen) notify('settings');
    });
    document.addEventListener('input', input);
    document.addEventListener('compositionstart', cancelTyping);
    document.addEventListener('click', navigationClick);
    window.addEventListener('hashchange', navigate);
    return () => {
      cancelTyping();
      unsubscribe();
      unsubscribeSettings();
      document.removeEventListener('input', input);
      document.removeEventListener('compositionstart', cancelTyping);
      document.removeEventListener('click', navigationClick);
      window.removeEventListener('hashchange', navigate);
    };
  }, [disabled]);
}
