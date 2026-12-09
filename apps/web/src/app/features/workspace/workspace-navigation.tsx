import { ThemeToggle } from '../../components/theme-toggle';
import { QuickAccessTrigger } from '../quick-access/quick-access-trigger';
import { Anchor } from 'antd';
import { BookOpen, Languages, Library } from 'lucide-react';
import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef } from 'react';

const WORKSPACE_ANCHORS = ['command-library', 'selection-assistant', 'translation'] as const;
const WORKSPACE_LABELS = ['Command Library', 'Selection Assistant', 'Translation'] as const;

export interface WorkspaceNavigationHandle {
  navigateTo: (anchor: string) => void;
}

interface WorkspaceNavigationProps {
  onNavigate?: (anchor: string) => void;
}

const navigationItems = [
  {
    key: 'command-library',
    href: '#command-library',
    title: (
      <span className="navigation-label" title="Command Library · Alt+1">
        <Library aria-hidden="true" />
        <span className="sr-only lg:not-sr-only">Command Library</span>
        <span className="lg:hidden" aria-hidden="true">Commands</span>
      </span>
    ),
  },
  {
    key: 'selection-assistant',
    href: '#selection-assistant',
    title: (
      <span className="navigation-label" title="Selection Assistant · Alt+2">
        <Languages aria-hidden="true" />
        <span className="sr-only lg:not-sr-only">Selection Assistant</span>
        <span className="lg:hidden" aria-hidden="true">Assistant</span>
      </span>
    ),
  },
  {
    key: 'translation',
    href: '#translation',
    title: (
      <span className="navigation-label" title="Translation · Alt+3">
        <BookOpen aria-hidden="true" />
        Translation
      </span>
    ),
  },
];

export const WorkspaceNavigation = forwardRef<WorkspaceNavigationHandle, WorkspaceNavigationProps>(
  ({ onNavigate }, ref) => {
  const anchorRef = useRef<HTMLDivElement>(null);

  const clickAnchor = useCallback(
    (anchor: string) => {
      const link = Array.from(anchorRef.current?.querySelectorAll('a') ?? []).find(
        (element) => element.getAttribute('href') === `#${anchor}`
      );

      link?.click();
    },
    []
  );

  useImperativeHandle(ref, () => ({
    navigateTo: clickAnchor,
  }));

  useEffect(() => {
    // Anchor does not forward native link accessibility attributes from items.
    WORKSPACE_ANCHORS.forEach((anchor, index) => {
      const link = anchorRef.current?.querySelector<HTMLAnchorElement>(`a[href="#${anchor}"]`);
      link?.setAttribute('aria-keyshortcuts', `Alt+${index + 1}`);
      link?.setAttribute('title', `${WORKSPACE_LABELS[index]} · Alt+${index + 1} · Ctrl+Tab switches tabs`);
    });
  }, []);

  useEffect(() => {
    const moveWorkspaceTab = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || event.keyCode === 229 || event.metaKey) {
        return;
      }

      const directIndex = event.altKey && !event.ctrlKey && !event.shiftKey
        ? ['1', '2', '3'].indexOf(event.key)
        : -1;
      const cycleTabs = event.ctrlKey && !event.altKey && event.key === 'Tab';
      if (directIndex === -1 && !cycleTabs) return;
      event.preventDefault();
      if (event.repeat) return;

      const dialogOpen = Array.from(document.querySelectorAll<HTMLElement>('[role="dialog"], dialog[open]')).some((dialog) => {
        const bounds = dialog.getBoundingClientRect();
        const style = getComputedStyle(dialog);
        return bounds.width > 0 && bounds.height > 0 && style.display !== 'none' && style.visibility !== 'hidden';
      });
      if (dialogOpen) return;

      if (directIndex !== -1) {
        clickAnchor(WORKSPACE_ANCHORS[directIndex]);
        return;
      }

      const currentAnchor = window.location.hash.slice(1);
      const currentIndex = WORKSPACE_ANCHORS.indexOf(currentAnchor as (typeof WORKSPACE_ANCHORS)[number]);
      const startIndex = currentIndex === -1 ? 0 : currentIndex;
      const direction = event.shiftKey ? -1 : 1;
      const nextIndex = (startIndex + direction + WORKSPACE_ANCHORS.length) % WORKSPACE_ANCHORS.length;

      clickAnchor(WORKSPACE_ANCHORS[nextIndex]);
    };

    window.addEventListener('keydown', moveWorkspaceTab);

    return () => {
      window.removeEventListener('keydown', moveWorkspaceTab);
    };
  }, [clickAnchor]);

  return (
    <nav className="workspace-navigation" aria-label="CyberFish workspace">
      <div className="mx-auto flex min-h-12.5 w-full max-w-[1600px] items-center gap-2.5">
      <div className="workspace-navigation-inner" ref={anchorRef}>
        <Anchor
          affix={false}
          direction="horizontal"
          items={navigationItems}
          replace
          offsetTop={52}
          className="workspace-anchor [&_.ant-anchor-ink]:hidden! [&_.ant-anchor-link-title-active]:font-semibold"
          onClick={(_, link) => onNavigate?.(link.href.slice(1))}
        />
      </div>
      <div role="group" aria-label="Workspace tools" className="flex shrink-0 items-center gap-2.5">
        <QuickAccessTrigger />
        <ThemeToggle />
      </div>
      </div>
    </nav>
    );
  }
);
