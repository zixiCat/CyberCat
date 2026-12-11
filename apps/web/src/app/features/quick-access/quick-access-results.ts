import { matchSorter } from 'match-sorter';
import type { CommandDefinition } from '../commands/types';

export type WorkspaceAnchor = 'command-library' | 'command-output' | 'learn' | 'selection-assistant' | 'translation';
export type QuickAccessAction =
  | { kind: 'pet-sync' }
  | { kind: 'settings' }
  | { kind: 'shortcuts' }
  | { kind: 'navigate'; anchor: WorkspaceAnchor }
  | { kind: 'command'; command: CommandDefinition }
  | { kind: 'learn' | 'assistant' | 'translation'; text: string };

export interface QuickAccessResult {
  id: string;
  group: 'Tools' | 'Saved commands' | 'Actions';
  title: string;
  description: string;
  icon: 'assistant' | 'translation' | 'library' | 'log' | 'command' | 'keyboard' | 'settings';
  action: QuickAccessAction;
  disabled?: boolean;
}

const tools = [
  { anchor: 'learn', title: 'Language Learning', description: 'Understand words, remember meanings, and improve sentences', icon: 'assistant', keywords: 'learn assistant selection translation translate dictionary meaning lookup language ask explain writing rewrite help memory' },
  { anchor: 'command-library', title: 'Command Library', description: 'Browse your saved commands', icon: 'library', keywords: 'run bash scripts' },
  { anchor: 'command-output', title: 'Command output', description: 'Show output inside Command Library', icon: 'log', keywords: 'execution terminal console logs' },
  { anchor: 'keyboard-shortcuts', title: 'Keyboard shortcuts', description: 'Browse app controls and configured global shortcuts · F1', icon: 'keyboard', keywords: 'keyboard hotkeys keybindings shortcuts reference help F1' },
  { anchor: 'settings', title: 'Settings', description: 'Edit API keys, models, learning GIFs, and shortcuts', icon: 'settings', keywords: 'preferences configuration config environment .env OpenAI API keys models voice image GIF quality complexity frames' },
  { anchor: 'pet-sync', title: 'Sync fish girl animations', description: 'Get new character actions and animated expressions · Alt+U', icon: 'settings', keywords: 'companion pet sync update animations emotions actions expressions fish girl' },
] satisfies { anchor: WorkspaceAnchor | 'keyboard-shortcuts' | 'settings' | 'pet-sync'; title: string; description: string; icon: QuickAccessResult['icon']; keywords: string }[];

export const buildQuickAccessResults = (query: string, commands: CommandDefinition[], isRunning = false): QuickAccessResult[] => {
  const text = query.trim();
  const words = text.split(/\s+/).filter(Boolean);
  const matchedTools = words.reduce((items, word) => matchSorter(items, word, {
    keys: ['title', 'description', 'keywords'], threshold: matchSorter.rankings.MATCHES,
  }), tools);
  const results: QuickAccessResult[] = matchedTools.map((tool): QuickAccessResult => ({
    id: tool.anchor, group: 'Tools', title: tool.title, description: tool.description, icon: tool.icon,
    action: tool.anchor === 'keyboard-shortcuts' ? { kind: 'shortcuts' }
      : tool.anchor === 'pet-sync' ? { kind: 'pet-sync' }
      : tool.anchor === 'settings' ? { kind: 'settings' } : { kind: 'navigate', anchor: tool.anchor },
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
    { id: 'learn-text', group: 'Actions', title: 'Language Learning for this text', description: 'Explore a word or improve a sentence', icon: 'assistant', action: { kind: 'learn', text } },
  );
  return results;
};
