import { Anchor } from 'antd';
import { useCallback, useRef, type ReactNode } from 'react';
import { useMedia } from 'react-use';

interface SettingsSectionLink {
  id: string;
  title: string;
}

interface SettingsLayoutProps {
  sections: SettingsSectionLink[];
  children: ReactNode;
}

export const SettingsLayout = ({ sections, children }: SettingsLayoutProps) => {
  const wide = useMedia('(min-width: 780px)', false);
  const scrollContainer = useRef<HTMLDivElement>(null);
  const getContainer = useCallback(() => scrollContainer.current ?? window, []);
  const firstLink = sections[0] ? `#settings-section-${sections[0].id}` : '';

  return (
    <div className="flex h-full min-h-0 flex-col gap-5 pl-5 min-[780px]:flex-row">
      <nav aria-label="Settings sections" className="min-w-0 shrink-0 pr-5 min-[780px]:w-35 min-[780px]:pr-0">
        <Anchor affix={false} showInkInFixed direction={wide ? 'vertical' : 'horizontal'}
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
