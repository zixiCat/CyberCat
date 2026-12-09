import { useEffect, useRef } from 'react';
import { Button, Popover, type GetRef } from 'antd';
import clsx from 'clsx';
import type { TerminalLine } from './types';

interface CommandTerminalPanelProps {
  terminalLines: TerminalLine[];
  open: boolean;
  isRunning: boolean;
  onOpenChange: (open: boolean) => void;
}

export const CommandTerminalPanel = ({ terminalLines, open, isRunning, onOpenChange }: CommandTerminalPanelProps) => {
  const outputRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLSpanElement>(null);
  const popoverRef = useRef<GetRef<typeof Popover>>(null);

  useEffect(() => {
    outputRef.current?.scrollTo({
      top: outputRef.current.scrollHeight,
    });
  }, [terminalLines, open]);

  useEffect(() => {
    if (!open) return;
    const dismiss = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onOpenChange(false);
    };
    const dismissOutside = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (!triggerRef.current?.contains(target) && !popoverRef.current?.popupElement?.contains(target)) {
        onOpenChange(false);
      }
    };
    document.addEventListener('keydown', dismiss);
    document.addEventListener('pointerdown', dismissOutside);
    return () => {
      document.removeEventListener('keydown', dismiss);
      document.removeEventListener('pointerdown', dismissOutside);
    };
  }, [open, onOpenChange]);

  return (
    <span id="command-output" ref={triggerRef} className="inline-flex shrink-0">
      <Popover
        ref={popoverRef}
        open={open}
        onOpenChange={onOpenChange}
        trigger="hover"
        getPopupContainer={(trigger) => trigger.closest<HTMLElement>('.app-shell') ?? document.body}
        placement="bottomRight"
        align={{
          overflow: {
            adjustX: false,
            adjustY: true,
            shiftX: true,
            shiftY: true,
          },
        }}
        zIndex={50}
        arrow={false}
        title={<div className="flex items-center justify-between gap-5"><span>Command output</span><span className="font-normal opacity-60">{isRunning ? 'Running…' : 'Latest output'}</span></div>}
        styles={{ root: { width: 560, maxWidth: 'calc(100vw - 40px)' } }}
        content={
          <div
            ref={outputRef}
            id="command-output-log"
            className="terminal-output"
            role="region"
            aria-label="Command output"
            aria-busy={isRunning}
            tabIndex={0}
            onBlur={(event) => {
              if (!triggerRef.current?.contains(event.relatedTarget) && !popoverRef.current?.popupElement?.contains(event.relatedTarget)) {
                onOpenChange(false);
              }
            }}
          >
            {terminalLines.map((line) => (
              <pre className={clsx('terminal-line', `terminal-line-${line.stream}`)} key={line.id}>
                {line.text}
              </pre>
            ))}
          </div>
        }
      >
        <Button
          className="operation-button"
          aria-expanded={open}
          aria-controls="command-output-log"
          aria-keyshortcuts="Alt+O"
          title="View output · Alt+O · Escape closes the preview"
          onClick={() => onOpenChange(true)}
          onFocus={() => onOpenChange(true)}
          onBlur={(event) => {
            if (!popoverRef.current?.popupElement?.contains(event.relatedTarget)) onOpenChange(false);
          }}
        >
          View output
        </Button>
      </Popover>
    </span>
  );
};
