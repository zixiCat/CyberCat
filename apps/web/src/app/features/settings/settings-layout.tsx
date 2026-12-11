import { Anchor } from 'antd';
import { useCallback, useRef, type ReactNode } from 'react';

interface SettingsSectionLink {
  id: string;
  title: string;
}

interface SettingsLayoutProps {
  sections: SettingsSectionLink[];
  children: ReactNode;
}

export const SettingsLayout = ({ sections, children }: SettingsLayoutProps) => {
  const scrollContainer = useRef<HTMLDivElement>(null);
  const getContainer = useCallback(() => scrollContainer.current ?? window, []);
  const firstLink = sections[0] ? `#settings-section-${sections[0].id}` : '';

  return (
    <div className="flex h-full min-h-0 gap-5 pl-5">
      <nav aria-label="Settings sections" className="w-25 min-w-0 shrink-0 min-[600px]:w-35">
        <Anchor affix={false} showInkInFixed direction="vertical"
          getContainer={getContainer} targetOffset={5} bounds={10}
          onClick={(event) => event.preventDefault()}
          getCurrentAnchor={(link) => link || firstLink}
          classNames={{ itemTitle: 'rounded-md outline-offset-2 [&.ant-anchor-link-title-active]:font-semibold' }}
          styles={{ root: { maxHeight: 'none' } }}
          items={sections.map(({ id, title }) => ({ key: id,
            href: `#settings-section-${id}`, title: <span>{title}</span> }))} />
      </nav>
      <div ref={scrollContainer} className="min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain pr-5"
        role="region" aria-label="Settings content" tabIndex={0}>
        {children}
      </div>
    </div>
  );
};
