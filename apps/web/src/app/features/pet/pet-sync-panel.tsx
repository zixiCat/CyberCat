import { Alert, Button, Progress, theme } from 'antd';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useId, type CSSProperties } from 'react';
import { useSetState } from 'react-use';
import { usePetCatalogStore } from './pet-catalog-store';
import { petSyncBusy, usePetSyncStore } from './pet-sync-store';
import { PetAnimationLibrary } from './pet-animation-library';
import { petLibraryCategories } from './pet-library';

interface PetSyncPanelProps { compact?: boolean }

export const PetSyncPanel = ({ compact = false }: PetSyncPanelProps) => {
  const { token } = theme.useToken();
  const reducedMotion = useReducedMotion();
  const { status, error, connected, requestPending, start } = usePetSyncStore();
  const { clips, sourceCommit, checkedAt } = usePetCatalogStore();
  const [{ browsing }, setState] = useSetState({ browsing: false });
  const libraryId = useId();
  const busy = requestPending || petSyncBusy(status);
  const failure = error || (status.phase === 'error' ? status.message : '');
  const percent = status.total ? Math.min(100, Math.round(status.completed / status.total * 100)) : 0;
  const checked = checkedAt ? new Date(checkedAt).toLocaleString('en-US') : null;
  return (
    <div className="flex flex-col gap-2.5 text-sm" style={{
      '--app-text-secondary': token.colorTextSecondary,
      '--pet-library-muted': token.colorFillTertiary,
      '--pet-library-active': token.colorFillSecondary,
    } as CSSProperties}>
      <div className="flex flex-wrap items-center justify-between gap-5">
        <div className="min-w-0 flex-1">
          <p className="m-0 font-medium">Fish girl animations</p>
          <p className="m-0 mt-1.25 text-(--app-text-secondary)">{clips.length} animations · {petLibraryCategories(clips).length} categories{checked ? ` · Checked ${checked}` : ' · Bundled collection'}</p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <Button className="operation-button" aria-expanded={browsing} aria-controls={libraryId}
            onClick={() => setState({ browsing: !browsing })}>{browsing ? 'Hide library' : 'View library'}</Button>
          <Button className="operation-button" loading={busy} onClick={() => void start()}
            aria-keyshortcuts={compact ? undefined : 'Control+Enter Meta+Enter'}>
            {busy ? 'Syncing…' : 'Sync animations'}
          </Button>
        </div>
      </div>
      {!compact && <p className="m-0 text-(--app-text-secondary)">Check for new actions and animated expressions from the character’s source. Updates apply automatically. Sync continues if you close this window.</p>}
      {status.phase === 'downloading' && <Progress percent={percent} size="small" format={() => `${status.completed} / ${status.total}`} />}
      {status.message && !failure && <p className="m-0" role="status">{status.message}</p>}
      {status.phase === 'complete' && (status.added > 0 || status.updated > 0) && <p className="m-0 text-(--app-text-secondary)">{status.added} added · {status.updated} updated</p>}
      {failure && <Alert type="error" title={failure} description="Your current animations are still available. Try syncing again when the source is reachable." />}
      {!connected && busy && <p className="m-0 text-(--app-text-secondary)" role="status">Reconnecting to sync progress…</p>}
      <AnimatePresence initial={false}>
        {browsing && <motion.div id={libraryId} key="library" initial={{ height: 0, opacity: 0 }}
          animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}
          transition={{ duration: reducedMotion ? 0 : 0.2, ease: 'easeInOut' }} className="overflow-hidden">
          <PetAnimationLibrary />
        </motion.div>}
      </AnimatePresence>
      {!compact && <p className="m-0 text-(--app-text-secondary)">
        Source: <a href="https://github.com/PC2005-cloud/dsh-pet" target="_blank" rel="noreferrer">PC2005-cloud/dsh-pet</a>
        {sourceCommit && <span> · Revision {sourceCommit.slice(0, 7)}</span>}
      </p>}
    </div>
  );
};
