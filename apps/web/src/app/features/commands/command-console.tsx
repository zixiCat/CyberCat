import { useCallback, useEffect, useRef } from 'react';
import { useSetState } from 'react-use';
import { KeyboardShortcuts } from '../../components/keyboard-shortcuts';
import { CommandListPanel } from './command-list-panel';
import { CommandTerminalPanel } from './command-terminal-panel';
import { useCommandConsole } from './use-command-console';
import { SelectionAssistantPanel, type SelectionAssistantHandle } from '../selection-assistant/selection-assistant-panel';
import { TranslationPanel, type TranslationHandle } from '../translation/translation-panel';
import { WorkspaceNavigation, type WorkspaceNavigationHandle } from '../workspace/workspace-navigation';
import { QuickAccessPalette } from '../quick-access/quick-access-palette';
import type { QuickAccessAction, WorkspaceAnchor } from '../quick-access/quick-access-results';
import { KeyboardShortcutsDialog } from '../shortcuts/keyboard-shortcuts-dialog';
import { useShortcutReferenceStore } from '../shortcuts/shortcut-reference-store';
import { SettingsDialog } from '../settings/settings-dialog';
import { useSettingsStore } from '../settings/settings-store';
import { usePetSyncStore } from '../pet/pet-sync-store';

const COMMAND_LIBRARY_ANCHOR = 'command-library';
const SELECTION_ASSISTANT_ANCHOR = 'selection-assistant';
export const CommandConsole = () => {
  const [{ outputOpen }, setOutputState] = useSetState({ outputOpen: false });
  const workspaceNavigationRef = useRef<WorkspaceNavigationHandle>(null);
  const assistantRef = useRef<SelectionAssistantHandle>(null);
  const translationRef = useRef<TranslationHandle>(null);
  const paletteDestination = useRef<WorkspaceAnchor | null>(null);
  const {
    commands,
    filter,
    focusFilterInput,
    filterInputRef,
    filteredCommands,
    isLoadingCommands,
    isRunning,
    selectedCommandName,
    terminalLines,
    runCommand,
    selectCommand,
    setFilter,
  } = useCommandConsole();

  const showSelectionAssistant = useCallback(() => {
    workspaceNavigationRef.current?.navigateTo(SELECTION_ASSISTANT_ANCHOR);
  }, []);

  const handleQuickAccess = (action: QuickAccessAction): boolean => {
    if (action.kind === 'pet-sync') {
      paletteDestination.current = null;
      usePetSyncStore.getState().open();
      return true;
    }
    if (action.kind === 'settings') {
      paletteDestination.current = null;
      useSettingsStore.getState().open();
      return true;
    }
    if (action.kind === 'shortcuts') {
      paletteDestination.current = null;
      useShortcutReferenceStore.getState().open();
      return true;
    }
    let anchor: WorkspaceAnchor;
    if (action.kind === 'navigate') {
      anchor = action.anchor === 'command-output' ? COMMAND_LIBRARY_ANCHOR : action.anchor;
    } else if (action.kind === 'command') {
      if (isRunning) return false;
      selectCommand(action.command.name);
      runCommand(action.command);
      anchor = COMMAND_LIBRARY_ANCHOR;
    } else if (action.kind === 'assistant') {
      if (!assistantRef.current?.submitText(action.text)) return false;
      anchor = SELECTION_ASSISTANT_ANCHOR;
    } else {
      translationRef.current?.searchText(action.text);
      anchor = 'translation';
    }
    paletteDestination.current = action.kind === 'navigate' && action.anchor === 'command-output'
      ? 'command-output' : anchor;
    workspaceNavigationRef.current?.navigateTo(anchor);
    return true;
  };

  const focusPaletteDestination = () => {
    if (!paletteDestination.current) return;
    const section = document.getElementById(paletteDestination.current);
    const target = section?.querySelector<HTMLElement>(paletteDestination.current === 'command-output' ? 'button' : 'textarea, input') ?? section;
    target?.focus({ preventScroll: true });
    paletteDestination.current = null;
  };

  const focusWorkspaceInput = useCallback(
    (anchor: string) => {
      if (anchor === COMMAND_LIBRARY_ANCHOR) {
        focusFilterInput();
      } else {
        document.getElementById(anchor)?.querySelector<HTMLElement>('textarea, input')?.focus({ preventScroll: true });
      }
    },
    [focusFilterInput]
  );

  useEffect(() => {
    if (window.location.hash === '#execution-log') {
      setOutputState({ outputOpen: true });
      workspaceNavigationRef.current?.navigateTo(COMMAND_LIBRARY_ANCHOR);
    }
  }, [setOutputState]);

  useEffect(() => {
    const focusFilterWhenCommandLibraryIsActive = () => {
      if (window.location.hash.slice(1) === COMMAND_LIBRARY_ANCHOR) {
        requestAnimationFrame(focusFilterInput);
      }
    };

    return () => {
      window.removeEventListener('focus', focusFilterWhenCommandLibraryIsActive);
    };
  }, [focusFilterInput]);

  return (
    <>
      <KeyboardShortcuts />
      <KeyboardShortcutsDialog />
      <SettingsDialog />
      <WorkspaceNavigation ref={workspaceNavigationRef} onNavigate={focusWorkspaceInput} />
      <QuickAccessPalette
        commands={commands}
        isLoadingCommands={isLoadingCommands}
        isRunning={isRunning}
        onAction={handleQuickAccess}
        onAfterClose={focusPaletteDestination}
      />
      <main className="workspace-content">
        <div id={COMMAND_LIBRARY_ANCHOR} className="workspace-section">
          <CommandListPanel
            filter={filter}
            filterInputRef={filterInputRef}
            isLoadingCommands={isLoadingCommands}
            isRunning={isRunning}
            commands={filteredCommands}
            selectedCommandName={selectedCommandName}
            onFilterChange={setFilter}
            onRun={runCommand}
            onSelectCommand={selectCommand}
            outputControl={
              <CommandTerminalPanel
                terminalLines={terminalLines}
                isRunning={isRunning}
                open={outputOpen}
                onOpenChange={(open) => setOutputState({ outputOpen: open })}
              />
            }
          />
        </div>
        <div id={SELECTION_ASSISTANT_ANCHOR} className="workspace-section">
          <SelectionAssistantPanel ref={assistantRef} onEntry={showSelectionAssistant} />
        </div>
        <div id="translation" className="workspace-section">
          <TranslationPanel ref={translationRef} />
        </div>
      </main>
    </>
  );
};
