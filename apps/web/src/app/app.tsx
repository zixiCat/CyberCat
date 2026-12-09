import type { CSSProperties } from 'react';
import { theme } from 'antd';
import { CommandConsole } from './features/commands/command-console';
import { brandPalette } from '../brand-theme';
import { FishGirl } from './features/pet/fish-girl';

export function App() {
  const { token } = theme.useToken();
  const themeVariables = {
    '--app-bg': token.colorBgLayout,
    '--app-surface': token.colorBgContainer,
    '--app-text': token.colorText,
    '--app-text-secondary': token.colorTextSecondary,
    '--app-border': token.colorBorderSecondary,
    '--app-radius-control': `${token.borderRadius}px`,
    '--app-radius-surface': `${token.borderRadiusLG}px`,
    '--app-radius-detail': `${token.borderRadiusXS}px`,
    '--app-selected': token.colorPrimaryBg,
    '--app-code-bg': token.colorFillTertiary,
    '--app-color-primary': token.colorPrimaryText,
    '--app-color-terminal-accent': brandPalette.terminalAccent,
    '--app-color-primary-bg': token.colorPrimaryBg,
    '--app-color-primary-border': token.colorPrimaryBorder,
    '--app-color-primary-text': token.colorPrimaryText,
  } as CSSProperties;

  return (
    <div className="app-shell" style={themeVariables}>
      <CommandConsole />
      <FishGirl />
    </div>
  );
}

export default App;


