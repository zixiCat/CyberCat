import { Tooltip } from 'antd';
import { Monitor, Moon, Sun } from 'lucide-react';
import { AnimatedSegmented } from './animation/animated-select';
import { useThemeStore } from '../theme-store';

const THEME_OPTIONS = [
  { value: 'system', label: 'System', icon: Monitor },
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'dark', label: 'Dark', icon: Moon },
] as const;

export function ThemeToggle() {
  const { preference, setPreference } = useThemeStore();

  return (
    <AnimatedSegmented<typeof preference>
      aria-label="Theme"
      aria-keyshortcuts="Alt+T"
      name="theme"
      size="middle"
      className="shrink-0"
      classNames={{ label: 'flex! size-7! items-center justify-center p-0!' }}
      value={preference}
      onChange={setPreference}
      options={THEME_OPTIONS.map(({ value, label, icon: Icon }) => ({
        value,
        label: (
          <Tooltip title={`${label} theme`}>
            <span className="flex size-full items-center justify-center">
              <Icon size={16} aria-hidden="true" />
              <span className="sr-only">{label}</span>
            </span>
          </Tooltip>
        ),
      }))}
    />
  );
}
