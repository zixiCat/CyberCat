import { AnimatedSegmented } from './animation/animated-select';
import { useThemeStore } from '../theme-store';

export function ThemeToggle() {
  const { preference, setPreference } = useThemeStore();

  return (
    <AnimatedSegmented<typeof preference>
      aria-label="Theme"
      aria-keyshortcuts="Alt+T"
      title="Theme · Alt+T, then Left/Right to choose"
      name="theme"
      size="middle"
      className="shrink-0"
      classNames={{ label: 'flex! items-center justify-center px-2.5! text-sm!' }}
      value={preference}
      onChange={setPreference}
      options={[
        { value: 'system', label: 'System' },
        { value: 'light', label: 'Light' },
        { value: 'dark', label: 'Dark' },
      ]}
    />
  );
}
