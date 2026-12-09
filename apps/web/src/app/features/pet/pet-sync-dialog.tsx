import { Button, theme } from 'antd';
import { useEffect, useEffectEvent } from 'react';
import { AnimatedModal } from '../../components/animation/animated-modal';
import { PetSyncPanel } from './pet-sync-panel';
import { usePetSyncStore } from './pet-sync-store';

export const PetSyncDialog = () => {
  const { token } = theme.useToken();
  const { isOpen, close, start } = usePetSyncStore();
  const syncFromKeyboard = useEffectEvent((event: KeyboardEvent) => {
    if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && event.key === 'Enter') {
      event.preventDefault();
      if (!event.repeat && !event.isComposing) void start();
    }
  });
  useEffect(() => {
    if (!isOpen) return;
    const listener = (event: KeyboardEvent) => syncFromKeyboard(event);
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, [isOpen]);
  return (
    <AnimatedModal title="Animation sync" open={isOpen} onCancel={close} closable={false}
      width="min(560px, calc(100vw - 40px))" style={{ top: 40, paddingBottom: 0 }}
      styles={{ container: { borderRadius: token.borderRadiusLG, maxHeight: 'calc(100dvh - 80px)', overflowY: 'auto', padding: 20 } }}
      footer={<Button className="operation-button" onClick={close}>Close</Button>}>
      <PetSyncPanel />
    </AnimatedModal>
  );
};
