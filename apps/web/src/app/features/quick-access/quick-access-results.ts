import { matchSorter } from 'match-sorter';
import type { CommandDefinition } from '../commands/types';

export type WorkspaceAnchor = 'command-library' | 'command-output' | 'selection-assistant' | 'translation';
export type QuickAccessAction =
  | { kind: 'shortcuts' }
  | { kind: 'navigate'; anchor: WorkspaceAnchor }
  | { kind: 'command'; command: CommandDefinition }
  | { kind: 'assistant' | 'translation'; text: string };

export interface QuickAccessResult {
  id: string;
  group: 'Tools' | 'Saved commands' | 'Actions';
  title: string;
  description: string;
  icon: 'assistant' | 'translation' | 'library' | 'log' | 'command' | 'keyboard';
  action: QuickAccessAction;
  disabled?: boolean;
}

const tools = [
  { anchor: 'selection-assistant', title: 'Selection Assistant', description: 'Ask about text, improve wording, or explain something', icon: 'assistant', keywords: 'ask explain writing rewrite help selection' },
  { anchor: 'translation', title: 'Translation', description: 'Look up a word or translate a sentence', icon: 'translation', keywords: 'translate dictionary meaning lookup language' },
  { anchor: 'command-library', title: 'Command Library', description: 'Browse your saved commands', icon: 'library', keywords: 'run bash scripts' },
  { anchor: 'command-output', title: 'Command output', description: 'Show output inside Command Library', icon: 'log', keywords: 'execution terminal console logs' },
  { anchor: 'keyboard-shortcuts', title: 'Keyboard shortcuts', description: 'Browse app controls and configured global shortcuts · F1', icon: 'keyboard', keywords: 'keyboard hotkeys keybindings shortcuts reference help F1' },
] satisfies { anchor: WorkspaceAnchor | 'keyboard-shortcuts'; title: string; description: string; icon: QuickAccessResult['icon']; keywords: string }[];

export const buildQuickAccessResults = (query: string, commands: CommandDefinition[], isRunning = false): QuickAccessResult[] => {
  const text = query.trim();
  const words = text.split(/\s+/).filter(Boolean);
  const matchedTools = words.reduce((items, word) => matchSorter(items, word, {
    keys: ['title', 'description', 'keywords'], threshold: matchSorter.rankings.MATCHES,
  }), tools);
  const results: QuickAccessResult[] = matchedTools.map((tool): QuickAccessResult => ({
    id: tool.anchor, group: 'Tools', title: tool.title, description: tool.description, icon: tool.icon,
    action: tool.anchor === 'keyboard-shortcuts' ? { kind: 'shortcuts' } : { kind: 'navigate', anchor: tool.anchor },
  }));
  if (!text) return results;

  const matchedCommands = words.reduce((items, word) => matchSorter(items, word, {
    keys: ['name', 'command', 'folder'], threshold: matchSorter.rankings.MATCHES,
  }), commands);
  results.push(...matchedCommands.map((command): QuickAccessResult => ({
    id: `command:${command.name}`, group: 'Saved commands', title: command.name, description: command.command,
    icon: 'command', action: { kind: 'command', command }, disabled: isRunning,
  })));
  results.push(
    { id: 'ask', group: 'Actions', title: 'Ask assistant', description: 'Explain, rewrite, or improve this text', icon: 'assistant', action: { kind: 'assistant', text } },
    { id: 'lookup', group: 'Actions', title: 'Look up or translate', description: 'Translate a sentence or check a word', icon: 'translation', action: { kind: 'translation', text } },
  );
  return results;
};
