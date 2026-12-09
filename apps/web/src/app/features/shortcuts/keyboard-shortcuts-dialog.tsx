import { Button, Input, theme, type InputRef } from 'antd';
import { useMemo, useRef } from 'react';
import { useSetState } from 'react-use';
import { AnimatedModal } from '../../components/animation/animated-modal';
import { useQuickAccessStore } from '../quick-access/quick-access-store';
import { buildShortcutReferenceGroups, filterShortcutReferenceGroups, type ShortcutReferenceEntry } from './shortcut-reference-data';
import { useShortcutReferenceStore } from './shortcut-reference-store';
import { useShortcutConfiguration } from './use-shortcut-configuration';

interface ShortcutRowProps {
  entry: ShortcutReferenceEntry;
}

const ShortcutRow = ({ entry }: ShortcutRowProps) => {
  const { token } = theme.useToken();
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2.5 border-b py-2.5 last:border-b-0 max-[660px]:grid-cols-1"
      style={{ borderColor: token.colorBorderSecondary }}>
      <dt className="min-w-0">
        <span className="font-medium">{entry.action}</span>
        {entry.description && <p className="m-0 mt-1.25" style={{ color: token.colorTextSecondary }}>{entry.description}</p>}
      </dt>
      <dd className="m-0 flex max-w-70 flex-wrap justify-end gap-1.25 max-[660px]:max-w-none max-[660px]:justify-start">
        {entry.keys.map((key) => (
          <kbd key={key} className="inline-flex max-w-full items-center rounded border px-1.25 py-0.5 font-sans text-sm wrap-anywhere"
            style={{ borderColor: token.colorBorder, background: token.colorFillAlter, color: token.colorText }}>
            {key}
          </kbd>
        ))}
        {entry.status && <span className="w-full text-right max-[660px]:text-left" style={{ color: token.colorTextSecondary }}>{entry.status}</span>}
      </dd>
    </div>
  );
};

export const KeyboardShortcutsDialog = () => {
  const { token } = theme.useToken();
  const isOpen = useShortcutReferenceStore((state) => state.isOpen);
  const close = useShortcutReferenceStore((state) => state.close);
  const desktopShortcut = useQuickAccessStore((state) => state.desktopShortcut);
  const desktopShortcutAvailable = useQuickAccessStore((state) => state.desktopShortcutAvailable);
  const configuration = useShortcutConfiguration(isOpen);
  const [{ query }, setState] = useSetState({ query: '' });
  const searchRef = useRef<InputRef>(null);
  const desktopAvailable = !!(window.cyberfishDesktop ?? window.cybercat)?.quickAccess;
  const groups = useMemo(() => buildShortcutReferenceGroups({
    ...configuration, desktopShortcut, desktopShortcutAvailable, desktopAvailable,
  }), [configuration, desktopShortcut, desktopShortcutAvailable, desktopAvailable]);
  const visibleGroups = useMemo(() => filterShortcutReferenceGroups(groups, query), [groups, query]);
  const resultCount = visibleGroups.reduce((count, group) => count + group.shortcuts.length, 0);

  return (
    <AnimatedModal
      title="Keyboard shortcuts"
      open={isOpen}
      onCancel={close}
      afterOpenChange={(visible) => { if (visible) searchRef.current?.focus({ cursor: 'all' }); }}
      afterClose={() => setState({ query: '' })}
      width="min(720px, calc(100vw - 40px))"
      style={{ top: 20, paddingBottom: 0, maxWidth: 'calc(100vw - 40px)' }}
      styles={{
        container: { padding: 20, borderRadius: token.borderRadiusLG, maxHeight: 'calc(100dvh - 40px)', display: 'flex', flexDirection: 'column' },
        header: { marginBottom: 20 },
        body: { minHeight: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' },
        footer: { marginTop: 20 },
      }}
      closable={false}
      footer={<Button className="operation-button" onClick={close}>Close</Button>}
    >
      <div className="flex min-h-0 flex-col gap-5 text-sm">
        <p className="m-0" style={{ color: token.colorTextSecondary }}>
          Find a shortcut by action or key. F2 shows numbered hints directly on available controls.
        </p>
        <Input
          id="shortcut-reference-search"
          ref={searchRef}
          value={query}
          allowClear
          maxLength={200}
          placeholder="Search shortcuts by action or key…"
          aria-label="Search keyboard shortcuts"
          autoComplete="off"
          onChange={(event) => setState({ query: event.target.value })}
          className="shrink-0"
        />
        <span className="sr-only" role="status">{resultCount} shortcuts shown</span>
        <div className="min-h-0 overflow-y-auto overscroll-contain pr-1.25" aria-label="Keyboard shortcut reference">
          {visibleGroups.map((group) => (
            <section key={group.id} aria-labelledby={`shortcuts-${group.id}`} className="mb-5 last:mb-0">
              <h3 id={`shortcuts-${group.id}`} className="m-0 text-sm font-semibold">{group.title}</h3>
              {group.description && <p className="m-0 mt-1.25" style={{ color: token.colorTextSecondary }}>{group.description}</p>}
              <dl className="m-0 mt-2.5">{group.shortcuts.map((entry) => <ShortcutRow key={entry.id} entry={entry} />)}</dl>
            </section>
          ))}
          {!visibleGroups.length && <p className="m-0 py-5" style={{ color: token.colorTextSecondary }}>No shortcuts match your search.</p>}
        </div>
      </div>
    </AnimatedModal>
  );
};
