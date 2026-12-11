import { useCallback, type ReactNode } from 'react';
import { Button, Input, theme } from 'antd';
import type { InputRef } from 'antd';
import { Search } from 'lucide-react';
import { AnimatedList } from '../../components/animation/animated-list';
import type { CommandDefinition } from './types';

interface CommandListPanelProps {
  filter: string;
  filterInputRef: (element: HTMLInputElement | null) => void;
  isLoadingCommands: boolean;
  isRunning: boolean;
  commands: CommandDefinition[];
  selectedCommandName: string;
  onFilterChange: (value: string) => void;
  onRun: (command?: CommandDefinition) => void;
  onSelectCommand: (name: string) => void;
  outputControl?: ReactNode;
}

export const CommandListPanel = ({
  filter,
  filterInputRef,
  isLoadingCommands,
  isRunning,
  commands,
  selectedCommandName,
  onFilterChange,
  onRun,
  onSelectCommand,
  outputControl,
}: CommandListPanelProps) => {
  const { token } = theme.useToken();
  const setInputRef = useCallback(
    (node: InputRef | null) => {
      filterInputRef(node?.input ?? null);
    },
    [filterInputRef]
  );

  return (
    <section className="panel command-list-panel" aria-label="Command Library">
      <div className="command-filter flex flex-wrap items-start gap-2.5">
        <Input
          className="min-w-0 flex-[1_1_160px]"
          classNames={{ root: 'h-8! px-0! py-0!', prefix: 'me-2.5!' }}
          ref={setInputRef}
          prefix={<Search aria-hidden="true" />}
          placeholder="Filter commands"
          aria-label="Filter commands"
          aria-keyshortcuts="Alt+I"
          value={filter}
          size="middle"
          variant="borderless"
          onChange={(event) => onFilterChange(event.target.value)}
        />
        <div className="ml-auto flex flex-wrap items-center gap-2.5">
          {outputControl}
          <Button
            type="default"
            size="middle"
            loading={isRunning}
            aria-label={isRunning ? 'Running command' : 'Run command'}
            disabled={!selectedCommandName || isRunning}
            onClick={() => onRun()}
            className="operation-button"
            data-shortcut="primary"
            aria-keyshortcuts="Alt+Enter"
          >
            {isRunning ? 'Running…' : 'Run'}
          </Button>
        </div>
      </div>

      <div className="command-list-scroll">
        {isLoadingCommands ? (
          <div className="panel-muted">Loading commands...</div>
        ) : (
          <AnimatedList
            className="command-list"
            highlightMode="hover"
            itemSelector=".command-option"
            followPointer
          >
            {commands.map((command) => {
              const isSelected = command.name === selectedCommandName;

              return (
                <Button
                  className="command-option relative z-10 transition-none!"
                  style={{ backgroundColor: isSelected ? token.colorPrimaryBgHover : 'transparent' }}
                  key={command.name}
                  type="text"
                  aria-pressed={isSelected}
                  block
                  onClick={() => onSelectCommand(command.name)}
                  onDoubleClick={() => onRun(command)}
                >
                  <span className="command-name">{command.name}</span>
                  <span className="command-value">
                    {command.command}
                  </span>
                </Button>
              );
            })}
          </AnimatedList>
        )}
      </div>
    </section>
  );
};
