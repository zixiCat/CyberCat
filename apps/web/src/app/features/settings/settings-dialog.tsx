import { Alert, Button, Form, Spin, theme } from 'antd';
import { useEffect, useEffectEvent } from 'react';
import { useSetState } from 'react-use';
import { AnimatedModal } from '../../components/animation/animated-modal';
import { SettingsField } from './settings-field';
import { useSettingsStore } from './settings-store';
import { useSettingsConfiguration } from './use-settings-configuration';
import { PetSyncPanel } from '../pet/pet-sync-panel';
import './settings-dialog.css';

const settingsSections = [
  { id: 'openai', title: 'OpenAI', keys: ['OPENAI_API_KEY', 'SELECTION_ASSISTANT_MODEL'] },
  { id: 'speech', title: 'Speech', keys: ['SELECTION_SPEAKER_MODEL', 'SELECTION_SPEAKER_VOICE'] },
  { id: 'shortcuts', title: 'Keyboard shortcuts', keys: [
    'SELECTION_ASSISTANT_SHORTCUT', 'SELECTION_SPEAKER_SHORTCUT', 'CYBERFISH_PALETTE_SHORTCUT',
  ] },
] as const;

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
    if (!isOpen) { setRestart({ entered: false, restarting: false, restartError: '' }); return; }
    const listener = (event: KeyboardEvent) => saveFromKeyboard(event);
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, [isOpen, setRestart]);
  useEffect(() => {
    if (!restarting) return;
    const timeout = window.setTimeout(() => setRestart({ restarting: false,
      restartError: 'CyberFish did not restart. You can try again or close and reopen the app to apply settings.' }), 10000);
    return () => window.clearTimeout(timeout);
  }, [restarting, setRestart]);
  const sections = settingsSections.map((section) => ({
    ...section,
    fields: settings.document?.fields.filter((field) => section.keys.some((key) => key === field.key)) ?? [],
  })).filter((section) => section.fields.length);
  const dismiss = () => { if (!settings.saving && !restarting) close(); };

  return (
    <AnimatedModal title="Settings" open={isOpen} onCancel={dismiss} closable={false}
      afterOpenChange={(visible) => setRestart({ entered: visible })}
      afterClose={settings.reset}
      width="min(720px, calc(100vw - 40px))"
      style={{ top: 20, paddingBottom: 0, maxWidth: 'calc(100vw - 40px)' }}
      styles={{
        container: { padding: 20, borderRadius: token.borderRadiusLG, height: 'min(860px, calc(100dvh - 40px))', display: 'flex', flexDirection: 'column' },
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
                void Promise.resolve().then(restart).then((accepted) => {
                  if (!accepted) throw new Error('Restart was not accepted.');
                }).catch(() => setRestart({ restarting: false, restartError: 'Could not restart CyberFish. Close and reopen the app to apply settings.' }));
              }}>Restart now</Button>
          )}
          <Button className="operation-button" onClick={dismiss} disabled={settings.saving || restarting}>{settings.dirty ? 'Cancel' : 'Close'}</Button>
          <Button className="operation-button" onClick={() => void settings.save()} loading={settings.saving}
            disabled={!entered || !settings.dirty || settings.loading || restarting} aria-keyshortcuts="Control+S Meta+S">Save changes</Button>
        </div>
      }
    >
      <Form layout="horizontal" labelAlign="left" labelWrap colon={false} requiredMark={false}
        onFinish={() => void settings.save()} className="settings-form flex flex-col gap-5 text-sm">
        <p className="m-0" style={{ color: token.colorTextSecondary }}>Changes apply after restarting CyberFish.</p>
        {((isOpen && !entered) || settings.loading) && <Spin aria-label="Loading settings" />}
        {(settings.error || restartError) && <Alert type="error" title={settings.error || restartError}
          action={<Button className="operation-button" onClick={settings.reload} disabled={!entered || settings.saving}>Reload settings</Button>} />}
        {settings.document?.restartRequired && <Alert type="success" title={settings.saved ? 'Settings saved. Restart CyberFish to apply them.' : 'Saved changes are waiting for a restart.'} />}
        {sections.map((section) => (
          <section key={section.id} aria-labelledby={`settings-group-${section.id}`} className="flex flex-col gap-5">
            <h3 id={`settings-group-${section.id}`} className="m-0 text-base font-semibold">{section.title}</h3>
            {section.fields.map((field) => (
              <SettingsField key={field.key} field={field} value={settings.draft[field.key] ?? field.value}
                cleared={settings.cleared.includes(field.key)} disabled={(isOpen && !entered) || settings.saving || restarting}
                onChange={(value) => settings.change(field.key, value)} onClear={(clear) => settings.clearSecret(field.key, clear)} />
            ))}
          </section>
        ))}
        <section aria-label="Companion animation updates" className="border-t pt-5"
          style={{ borderColor: token.colorBorderSecondary }}>
          <PetSyncPanel compact />
        </section>
      </Form>
    </AnimatedModal>
  );
};
