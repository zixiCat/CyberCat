import { Button, Tooltip } from 'antd';
import { Settings } from 'lucide-react';
import { useSettingsStore } from './settings-store';

export const SettingsTrigger = () => {
  const open = useSettingsStore((state) => state.open);
  return (
    <Tooltip title="Settings · Ctrl+,">
      <Button className="size-8! shrink-0" icon={<Settings size={16} aria-hidden="true" />}
        aria-label="Settings" aria-keyshortcuts="Control+, Meta+," onClick={open} />
    </Tooltip>
  );
};
