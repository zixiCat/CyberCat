import { Button, Tooltip } from 'antd';
import { Keyboard } from 'lucide-react';
import { useShortcutReferenceStore } from './shortcut-reference-store';

export const ShortcutReferenceTrigger = () => {
  const open = useShortcutReferenceStore((state) => state.open);
  return (
    <Tooltip title="Keyboard shortcuts · F1">
      <Button className="size-8! shrink-0" icon={<Keyboard size={16} aria-hidden="true" />}
        aria-label="Keyboard shortcuts" aria-keyshortcuts="F1" onClick={open} />
    </Tooltip>
  );
};
