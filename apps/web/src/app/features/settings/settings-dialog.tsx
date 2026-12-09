import { Alert, Button, Form, Spin, theme } from 'antd';
import { useEffect, useEffectEvent } from 'react';
import { useSetState } from 'react-use';
import { AnimatedModal } from '../../components/animation/animated-modal';
import { SettingsField } from './settings-field';
import { useSettingsStore } from './settings-store';
import { useSettingsConfiguration } from './use-settings-configuration';
import { PetSyncPanel } from '../pet/pet-sync-panel';

export const SettingsDialog = () => {
  const { token } = theme.useToken();
  const { isOpen, close } = useSettingsStore();
  const [{ entered, restarting, restartError }, setRestart] = useSetState({ entered: false, restarting: false, restartError: '' });
  // Mount the large form after the entrance, so field layout cannot block its frames.
  const settings = useSettingsConfiguration(isOpen && entered);
  const restart = (window.cyberfishDesktop ?? window.cybercat)?.settings?.restart;
  const saveFromKeyboard = useEffectEvent((event: KeyboardEvent) => {
    if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === 's') {
      event.preventDefault();
      if (!event.repeat && !event.isComposing) void settings.save();
    }
  });
  useEffect(() => {
    if (!isOpen) { setRestart({ entered: false }); return; }
    const listener = (event: KeyboardEvent) => saveFromKeyboard(event);
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, [isOpen, setRestart]);
  const groups = [...new Set(settings.document?.fields.map((field) => field.group))];
  const dismiss = () => { if (!settings.saving && !restarting) close(); };

  return (
    <AnimatedModal title="Settings" open={isOpen} onCancel={dismiss} closable={false}
      afterOpenChange={(visible) => setRestart({ entered: visible })}
      afterClose={settings.reset}
      width="min(720px, calc(100vw - 40px))"
      style={{ top: 20, paddingBottom: 0, maxWidth: 'calc(100vw - 40px)' }}
      styles={{
        container: { padding: 20, borderRadius: token.borderRadiusLG, height: 'calc(100dvh - 40px)', display: 'flex', flexDirection: 'column' },
        header: { marginBottom: 20 },
        body: { flex: 1, minHeight: 0, overflowY: 'auto', overscrollBehavior: 'contain' },
        footer: { marginTop: 20 },
      }}
      footer={
        <div className="flex flex-wrap justify-end gap-2.5">
          {settings.document?.restartRequired && restart && (
            <Button className="operation-button" disabled={!entered || settings.dirty || settings.saving} loading={restarting}
              onClick={() => {
                setRestart({ restarting: true, restartError: '' });
                void restart().catch(() => setRestart({ restarting: false, restartError: 'Could not restart CyberFish. Close and reopen the app to apply settings.' }));
              }}>Restart now</Button>
          )}
          <Button className="operation-button" onClick={dismiss} disabled={settings.saving || restarting}>{settings.dirty ? 'Cancel' : 'Close'}</Button>
          <Button className="operation-button" onClick={() => void settings.save()} loading={settings.saving}
            disabled={!entered || !settings.dirty || settings.loading || restarting} aria-keyshortcuts="Control+S Meta+S">Save changes</Button>
        </div>
      }
    >
      <Form layout="vertical" requiredMark={false} onFinish={() => void settings.save()} className="flex flex-col gap-5 text-sm">
        <p className="m-0 text-(--app-text-secondary)">Edit your CyberFish configuration here. Saved changes apply after restarting the app.</p>
        {settings.document && <p className="m-0 break-all text-(--app-text-secondary)">{settings.document.filePath}</p>}
        {((isOpen && !entered) || settings.loading) && <Spin aria-label="Loading settings" />}
        {(settings.error || restartError) && <Alert type="error" title={settings.error || restartError}
          action={<Button className="operation-button" onClick={settings.reload} disabled={!entered || settings.saving}>Reload settings</Button>} />}
        {settings.document?.restartRequired && <Alert type="success" title={settings.saved ? 'Settings saved. Restart CyberFish to apply them.' : 'Saved changes are waiting for a restart.'} />}
        <section aria-label="Companion animation updates" className="border-b pb-5"
          style={{ borderColor: token.colorBorderSecondary }}>
          <PetSyncPanel compact />
        </section>
        {groups.map((group, index) => (
          <section key={group} aria-labelledby={`settings-group-${index}`} className="flex flex-col gap-5">
            <h3 id={`settings-group-${index}`} className="m-0 text-base font-semibold">{group}</h3>
            {settings.document?.fields.filter((field) => field.group === group).map((field) => (
              <SettingsField key={field.key} field={field} value={settings.draft[field.key] ?? field.value}
                cleared={settings.cleared.includes(field.key)} disabled={(isOpen && !entered) || settings.saving || restarting}
                onChange={(value) => settings.change(field.key, value)} onClear={(clear) => settings.clearSecret(field.key, clear)} />
            ))}
          </section>
        ))}
      </Form>
    </AnimatedModal>
  );
};
