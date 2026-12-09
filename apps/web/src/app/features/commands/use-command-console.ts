import { useCallback, useEffect, useMemo, useRef } from 'react';
import { useSetState } from 'react-use';
import { SSE, type SSEvent } from 'sse.js';
import { matchSorter } from 'match-sorter';
import { useHotkeys } from 'react-hotkeys-hook';
import { apiBaseUrl } from '../../api-base-url';
import { petEvents } from '../pet/pet-activity';
import type { CommandConsoleState, CommandDefinition, TerminalLine } from './types';

const parseSseData = <T,>(event: SSEvent): T => JSON.parse(String(event.data)) as T;

const parseSseErrorMessage = (event: SSEvent, fallbackMessage: string): string => {
  if (!event.data) {
    return fallbackMessage;
  }

  try {
    const payload = JSON.parse(String(event.data)) as { message?: unknown };
    return typeof payload.message === 'string' && payload.message ? payload.message : fallbackMessage;
  } catch {
    return fallbackMessage;
  }
};

const initialState: CommandConsoleState = {
  commands: [],
  filter: '',
  isLoadingCommands: true,
  isRunning: false,
  selectedCommandName: '',
  terminalLines: [
    {
      id: 0,
      stream: 'system',
      text: 'Ready.',
    },
  ],
};

export interface UseCommandConsoleResult {
  commands: CommandDefinition[];
  filter: string;
  focusFilterInput: () => void;
  filterInputRef: (element: HTMLInputElement | null) => void;
  filteredCommands: CommandDefinition[];
  isLoadingCommands: boolean;
  isRunning: boolean;
  selectedCommand: CommandDefinition | undefined;
  selectedCommandName: string;
  terminalLines: TerminalLine[];
  runCommand: (commandToRun?: CommandDefinition) => void;
  selectCommand: (name: string) => void;
  setFilter: (value: string) => void;
}

export const useCommandConsole = (): UseCommandConsoleResult => {
  const nextLineIdRef = useRef(1);
  const activeRunRef = useRef<SSE | null>(null);
  const petRunRef = useRef<number | null>(null);
  const filterInputElementRef = useRef<HTMLInputElement | null>(null);
  const [state, setState] = useSetState<CommandConsoleState>(initialState);

  const appendLine = useCallback(
    (stream: TerminalLine['stream'], text: string) => {
      setState((previousState) => ({
        terminalLines: [
          ...previousState.terminalLines,
          {
            id: nextLineIdRef.current++,
            stream,
            text,
          },
        ],
      }));
    },
    [setState]
  );

  useEffect(() => {
    const commandSource = new SSE(`${apiBaseUrl}/commands/stream`);

    commandSource.addEventListener('commands', (event: SSEvent) => {
      const { commands } = parseSseData<{ commands: CommandDefinition[] }>(event);
      setState((previousState) => ({
        commands,
        isLoadingCommands: false,
        selectedCommandName: commands.some((command) => command.name === previousState.selectedCommandName)
          ? previousState.selectedCommandName
          : commands[0]?.name ?? '',
      }));
    });

    commandSource.addEventListener('error', (event: SSEvent) => {
      const fallbackMessage = 'Unable to load commands.';
      const message = parseSseErrorMessage(event, fallbackMessage);
      setState({ isLoadingCommands: false });
      appendLine('stderr', message);
    });

    commandSource.stream();

    return () => {
      commandSource.close();
      const activeRun = activeRunRef.current;
      activeRunRef.current = null;
      activeRun?.close();
      if (petRunRef.current !== null) petEvents.finish('command', petRunRef.current, 'cancelled');
      petRunRef.current = null;
    };
  }, [appendLine, setState]);

  const filteredCommands = useMemo(() => {
    const filter = state.filter.trim();

    if (!filter) {
      return state.commands;
    }

    return matchSorter(state.commands, filter, {
      keys: ['name', 'command', 'folder'],
      threshold: matchSorter.rankings.MATCHES,
    });
  }, [state.commands, state.filter]);

  const selectedCommand = useMemo(
    () => state.commands.find((command) => command.name === state.selectedCommandName),
    [state.commands, state.selectedCommandName]
  );

  const selectCommand = useCallback(
    (name: string) => {
      setState({ selectedCommandName: name });
    },
    [setState]
  );

  const setFilter = useCallback(
    (value: string) => {
      setState((prevState) => {
        const filter = value.trim();
        const filtered = filter
          ? matchSorter(prevState.commands, filter, {
              keys: ['name', 'command', 'folder'],
              threshold: matchSorter.rankings.MATCHES,
            })
          : prevState.commands;

        return {
          filter: value,
          selectedCommandName: filter && filtered[0] ? filtered[0].name : prevState.selectedCommandName,
        };
      });
    },
    [setState]
  );

  const runCommand = useCallback(
    (commandToRun: CommandDefinition | undefined = selectedCommand) => {
      if (!commandToRun || state.isRunning || activeRunRef.current) {
        return;
      }

      setState({
        isRunning: true,
        terminalLines: [
          {
            id: nextLineIdRef.current++,
            stream: 'system',
            text: `$ ${commandToRun.command}`,
          },
        ],
      });

      const runSource = new SSE(`${apiBaseUrl}/commands/${encodeURIComponent(commandToRun.name)}/run`, {
        method: 'POST',
      });

      activeRunRef.current = runSource;
      const activityId = petEvents.start('command', 'working');
      petRunRef.current = activityId;

      runSource.addEventListener('stdout', (event: SSEvent) => {
        if (activeRunRef.current !== runSource) return;
        appendLine('stdout', parseSseData<{ text: string }>(event).text);
      });

      runSource.addEventListener('stderr', (event: SSEvent) => {
        if (activeRunRef.current !== runSource) return;
        appendLine('stderr', parseSseData<{ text: string }>(event).text);
      });

      runSource.addEventListener('error', (event: SSEvent) => {
        if (activeRunRef.current !== runSource) return;
        activeRunRef.current = null;
        petEvents.finish('command', activityId, 'error');
        petRunRef.current = null;
        const fallbackMessage = 'Command failed.';
        const message = parseSseErrorMessage(event, fallbackMessage);
        appendLine('stderr', message);
        setState({ isRunning: false });
        runSource.close();
      });

      runSource.addEventListener('exit', (event: SSEvent) => {
        if (activeRunRef.current !== runSource) return;
        activeRunRef.current = null;
        const { code, signal } = parseSseData<{ code: number | null; signal: string | null }>(event);
        petEvents.finish('command', activityId, code === 0 && !signal ? 'success' : 'error');
        petRunRef.current = null;
        appendLine('system', signal ? `Process stopped by ${signal}.` : `Process exited with code ${code ?? 0}.`);
        setState({ isRunning: false });
        runSource.close();
      });

      runSource.stream();
    },
    [appendLine, selectedCommand, setState, state.isRunning]
  );

  const runSelectedFilteredCommand = useCallback(() => {
    const commandToRun =
      filteredCommands.find((command) => command.name === state.selectedCommandName) ??
      filteredCommands[0] ??
      selectedCommand;

    if (commandToRun) {
      selectCommand(commandToRun.name);
    }

    runCommand(commandToRun);
  }, [filteredCommands, runCommand, selectCommand, selectedCommand, state.selectedCommandName]);

  const moveSelection = useCallback(
    (direction: 'up' | 'down') => {
      const currentIndex = filteredCommands.findIndex((c) => c.name === state.selectedCommandName);
      if (currentIndex === -1 && filteredCommands.length > 0) {
        setState({ selectedCommandName: filteredCommands[0].name });
        return;
      }

      let nextIndex = currentIndex + (direction === 'down' ? 1 : -1);
      if (nextIndex < 0) {
        nextIndex = filteredCommands.length - 1;
      } else if (nextIndex >= filteredCommands.length) {
        nextIndex = 0;
      }

      if (filteredCommands[nextIndex]) {
        setState({ selectedCommandName: filteredCommands[nextIndex].name });
      }
    },
    [filteredCommands, state.selectedCommandName, setState]
  );

  const filterInputRef = useHotkeys<HTMLInputElement>(
    ['enter', 'down', 'up'],
    (event) => {
      if (event.defaultPrevented || event.isComposing || event.keyCode === 229 || event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.key === 'Enter' && event.repeat) { event.preventDefault(); return; }
      switch (event.key) {
        case 'Enter':
          runSelectedFilteredCommand();
          break;
        case 'ArrowDown':
          moveSelection('down');
          break;
        case 'ArrowUp':
          moveSelection('up');
          break;
        default:
          return;
      }

      event.preventDefault();
    },
    { enableOnFormTags: ['INPUT'] },
    [moveSelection, runSelectedFilteredCommand]
  );

  const focusFilterInput = useCallback(() => {
    filterInputElementRef.current?.focus({ preventScroll: true });
  }, []);

  const setFilterInputRef = useCallback(
    (element: HTMLInputElement | null) => {
      filterInputElementRef.current = element;
      filterInputRef(element);
    },
    [filterInputRef]
  );

  return {
    commands: state.commands,
    filter: state.filter,
    focusFilterInput,
    filterInputRef: setFilterInputRef,
    filteredCommands,
    isLoadingCommands: state.isLoadingCommands,
    isRunning: state.isRunning,
    selectedCommand,
    selectedCommandName: state.selectedCommandName,
    terminalLines: state.terminalLines,
    runCommand,
    selectCommand,
    setFilter,
  };
};
