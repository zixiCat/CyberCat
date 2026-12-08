import { Button, Tooltip } from 'antd';
import { useQuickAccessStore } from './quick-access-store';

export const QuickAccessTrigger = () => {
  const open = useQuickAccessStore((state) => state.open);
  const shortcut = useQuickAccessStore((state) => state.desktopShortcut);
  const available = useQuickAccessStore((state) => state.desktopShortcutAvailable);
  const description = shortcut
    ? available ? `Search CyberCat · Ctrl+K · ${shortcut} from any app` : 'Search CyberCat · Ctrl+K (desktop shortcut unavailable)'
    : 'Search CyberCat · Ctrl+K';

  return (
    <Tooltip title={`${description} · F2 shows shortcuts for every control`}>
      <Button type="default" className="operation-button" onClick={open} aria-label="Search CyberCat (Ctrl+K)" aria-keyshortcuts="Control+K Meta+K">
        Quick search
      </Button>
    </Tooltip>
  );
};
