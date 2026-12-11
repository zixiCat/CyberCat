import { Button, Empty, Input } from 'antd';
import { useSetState } from 'react-use';
import type { KeyboardEvent } from 'react';
import { AnimatedList } from '../../components/animation/animated-list';
import { AnimatedSelect } from '../../components/animation/animated-select';
import { usePetCatalogStore } from './pet-catalog-store';
import { PetAnimationPreview } from './pet-animation-preview';
import { filterPetLibrary, petCategoryLabel, petLibraryCategories } from './pet-library';
import './pet-animation-library.css';

export const PetAnimationLibrary = () => {
  const clips = usePetCatalogStore((state) => state.clips);
  const [{ query, category, selectedId }, setState] = useSetState({ query: '', category: 'all', selectedId: '' });
  const categories = petLibraryCategories(clips);
  const currentCategory = category === 'all' || categories.some((group) => group.value === category) ? category : 'all';
  const visible = filterPetLibrary(clips, currentCategory, query);
  const selected = visible.find((clip) => clip.id === selectedId) ?? visible[0];
  const chooseFromKeyboard = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.nativeEvent.isComposing || !['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key) || !visible.length) return;
    event.preventDefault();
    const index = visible.findIndex((clip) => clip.id === selected?.id);
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? visible.length - 1
      : Math.max(0, Math.min(visible.length - 1, index + (event.key === 'ArrowDown' ? 1 : -1)));
    setState({ selectedId: visible[next].id });
    const target = event.currentTarget.querySelectorAll<HTMLElement>('[role="option"]')[next];
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: 'nearest' });
  };

  return (
    <section aria-label="Animation library" className="pet-animation-library flex flex-col gap-2.5">
      <p className="m-0 text-(--app-text-secondary)">Browse every available action and expression. Choose one to preview it here.</p>
      <div className="flex flex-wrap gap-2.5">
        <Input aria-label="Search animations" placeholder="Search animations" allowClear value={query}
          className="min-w-40! flex-1!" onChange={(event) => setState({ query: event.target.value })} />
        <AnimatedSelect<string> aria-label="Filter animation category" value={currentCategory} className="min-w-45! flex-1!"
          onChange={(value) => setState({ category: value })}
          options={[{ value: 'all', label: <span>All categories ({clips.length})</span> },
            ...categories.map((group) => ({ value: group.value, label: <span>{group.label} ({group.count})</span> }))]} />
      </div>
      <p className="m-0 text-(--app-text-secondary)" role="status">{visible.length} of {clips.length} animations · {categories.length} categories</p>
      {selected ? (
        <div className="pet-library-content">
          <PetAnimationPreview key={selected.src} clip={selected} />
          <div className="pet-library-options">
            <AnimatedList role="listbox" aria-label="Available animations" activeKey={selected.id}
              highlightMode="hover" followPointer className="flex flex-col gap-1.25"
              onKeyDown={chooseFromKeyboard}>
              {visible.map((clip) => (
                <Button key={clip.id} type="text" role="option" aria-selected={clip.id === selected.id}
                  tabIndex={clip.id === selected.id ? 0 : -1} data-animation-key={clip.id}
                  className="pet-library-option h-auto! w-full! justify-start! px-2.5! py-2.5! text-left! whitespace-normal!"
                  onClick={() => setState({ selectedId: clip.id })}>
                  <span className="flex min-w-0 flex-col gap-1.25">
                    <span className="wrap-anywhere">{clip.label}</span>
                    <span className="text-(--app-text-secondary)">{petCategoryLabel(clip.category)}</span>
                  </span>
                </Button>
              ))}
            </AnimatedList>
          </div>
        </div>
      ) : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="No matching animations" />}
    </section>
  );
};
