import { Button } from 'antd';
import { Search } from 'lucide-react';
import { useQuickAccessStore } from './quick-access-store';

export const QuickAccessTrigger = () => {
  const open = useQuickAccessStore((state) => state.open);
  return (
    <Button
      type="default"
      className="size-8! shrink-0"
      icon={<Search size={16} aria-hidden="true" />}
      onClick={open}
      aria-label="Search CyberFish (Ctrl+K)"
      aria-keyshortcuts="Control+K Meta+K"
    />
  );
};
