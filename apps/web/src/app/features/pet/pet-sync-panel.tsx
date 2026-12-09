import { Alert, Button, Progress } from 'antd';
import { usePetCatalogStore } from './pet-catalog-store';
import { petSyncBusy, usePetSyncStore } from './pet-sync-store';

interface PetSyncPanelProps { compact?: boolean }

export const PetSyncPanel = ({ compact = false }: PetSyncPanelProps) => {
  const { status, error, connected, requestPending, start } = usePetSyncStore();
  const { clips, sourceCommit, checkedAt } = usePetCatalogStore();
  const busy = requestPending || petSyncBusy(status);
  const failure = error || (status.phase === 'error' ? status.message : '');
  const percent = status.total ? Math.min(100, Math.round(status.completed / status.total * 100)) : 0;
  const checked = checkedAt ? new Date(checkedAt).toLocaleString('en-US') : null;
  return (
    <div className="flex flex-col gap-2.5 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-5">
        <div className="min-w-0 flex-1">
          <p className="m-0 font-medium">Fish girl animations</p>
          <p className="m-0 mt-1.25 text-(--app-text-secondary)">{clips.length} animations available{checked ? ` · Checked ${checked}` : ' · Bundled collection'}</p>
        </div>
        <Button className="operation-button" loading={busy} onClick={() => void start()}
          aria-keyshortcuts={compact ? undefined : 'Control+Enter Meta+Enter'}>
          {busy ? 'Syncing…' : 'Sync animations'}
        </Button>
      </div>
      {!compact && <p className="m-0 text-(--app-text-secondary)">Check for new actions and animated expressions from the character’s source. Updates apply automatically. Sync continues if you close this window.</p>}
      {status.phase === 'downloading' && <Progress percent={percent} size="small" format={() => `${status.completed} / ${status.total}`} />}
      {status.message && !failure && <p className="m-0" role="status">{status.message}</p>}
      {status.phase === 'complete' && (status.added > 0 || status.updated > 0) && <p className="m-0 text-(--app-text-secondary)">{status.added} added · {status.updated} updated</p>}
      {failure && <Alert type="error" title={failure} description="Your current animations are still available. Try syncing again when the source is reachable." />}
      {!connected && busy && <p className="m-0 text-(--app-text-secondary)" role="status">Reconnecting to sync progress…</p>}
      {!compact && <p className="m-0 text-(--app-text-secondary)">
        Source: <a href="https://github.com/PC2005-cloud/dsh-pet" target="_blank" rel="noreferrer">PC2005-cloud/dsh-pet</a>
        {sourceCommit && <span> · Revision {sourceCommit.slice(0, 7)}</span>}
      </p>}
    </div>
  );
};
