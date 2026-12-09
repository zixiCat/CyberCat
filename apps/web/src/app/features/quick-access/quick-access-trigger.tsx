import { Button, Tooltip } from 'antd';
import { Search } from 'lucide-react';
import { useQuickAccessStore } from './quick-access-store';

export const QuickAccessTrigger = () => {
  const open = useQuickAccessStore((state) => state.open);
  const shortcut = useQuickAccessStore((state) => state.desktopShortcut);
  const available = useQuickAccessStore((state) => state.desktopShortcutAvailable);
  const description = shortcut
    ? available ? `Search CyberFish · Ctrl+K · ${shortcut} from any app` : 'Search CyberFish · Ctrl+K (desktop shortcut unavailable)'
    : 'Search CyberFish · Ctrl+K';

  return (
    <Tooltip title={`${description} · F2 shows shortcuts for every control`}>
      <Button
        type="default"
        className="size-8! shrink-0"
        icon={<Search size={16} aria-hidden="true" />}
        onClick={open}
        aria-label="Search CyberFish (Ctrl+K)"
        aria-keyshortcuts="Control+K Meta+K"
      />
    </Tooltip>
  );
};
