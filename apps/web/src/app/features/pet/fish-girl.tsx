import { useEffect } from 'react';
import { Button, Dropdown, Modal, type MenuProps } from 'antd';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useSetState } from 'react-use';
import { PetVideo, type PetPlaybackRequest } from './pet-video';
import { usePetAnimation } from './use-pet-animation';
import { usePetPosition } from './use-pet-position';
import { usePetUserReactions } from './use-pet-user-reactions';
import { usePetCatalogStore } from './pet-catalog-store';
import { usePetSyncStore } from './pet-sync-store';
import { PetSyncDialog } from './pet-sync-dialog';
import { usePetSync } from './use-pet-sync';
import { PetStatusBubble } from './pet-status-bubble';
import './pet.css';

export const FishGirl = () => {
  usePetSync();
  const clipCount = usePetCatalogStore((state) => state.clips.length);
  const initialReducedMotion = Boolean(useReducedMotion());
  const [{ optionsOpen, creditsOpen, pageHidden, facing, reducedMotion }, setState] = useSetState({ optionsOpen: false, creditsOpen: false, pageHidden: document.hidden, facing: 'left' as 'left' | 'right', reducedMotion: initialReducedMotion });
  const position = usePetPosition((boundary) => animation.drop(boundary));
  const animation = usePetAnimation({
    dragging: position.dragging,
    hidden: position.placement.hidden || pageHidden || optionsOpen || creditsOpen,
    reducedMotion,
    pinned: position.placement.pinned,
  });
  usePetUserReactions(animation.notice, position.placement.hidden || pageHidden || reducedMotion || optionsOpen || creditsOpen || position.dragging);

  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const change = () => setState({ reducedMotion: preference.matches });
    change();
    preference.addEventListener('change', change);
    return () => preference.removeEventListener('change', change);
  }, [setState]);

  useEffect(() => {
    if (pageHidden || reducedMotion || position.placement.hidden || optionsOpen || creditsOpen) position.freeze();
    // Freeze reads current motion values, and runs only when these visibility flags change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pageHidden, reducedMotion, position.placement.hidden, optionsOpen, creditsOpen]);

  useEffect(() => {
    const visibility = () => setState({ pageHidden: document.hidden });
    const shortcut = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || event.repeat || !event.altKey || event.ctrlKey || event.metaKey || event.key.toLowerCase() !== 'm') return;
      const modal = document.querySelector<HTMLElement>('[role="dialog"][aria-modal="true"]');
      if (modal && modal.getBoundingClientRect().width > 0) return;
      event.preventDefault();
      if (position.placement.hidden) position.setHidden(false);
      else setState((state) => ({ optionsOpen: !state.optionsOpen }));
    };
    document.addEventListener('visibilitychange', visibility);
    document.addEventListener('keydown', shortcut);
    return () => { document.removeEventListener('visibilitychange', visibility); document.removeEventListener('keydown', shortcut); };
  }, [position, setState]);

  const runOption: MenuProps['onClick'] = ({ key }) => {
    setState({ optionsOpen: false });
    if (key === 'pin') position.setPinned(!position.placement.pinned);
    if (key === 'sleep') { if (animation.sleeping) animation.wake(); else animation.sleep(); }
    if (key === 'reset') position.reset();
    if (key === 'hide') position.setHidden(true);
    if (key === 'credits') setState({ creditsOpen: true });
    if (key === 'sync') usePetSyncStore.getState().open();
  };
  const items: MenuProps['items'] = [
    { key: 'pin', label: position.placement.pinned ? 'Unpin position' : 'Pin position' },
    { key: 'sleep', label: animation.sleeping ? 'Wake up' : 'Sleep' },
    { key: 'reset', label: 'Return to corner' },
    { key: 'hide', label: 'Hide companion' },
    { key: 'sync', label: 'Sync animations · Alt+U' },
    { type: 'divider' },
    { key: 'credits', label: `Character credits · ${clipCount} animations` },
  ];

  const started = (request: PetPlaybackRequest, duration: number) => {
    if (request.clip.category === 'move' && !reducedMotion && !pageHidden) {
      const nextFacing = position.roam(Number.isFinite(duration) && duration > 0 ? duration : 10, request.clip.id);
      if (nextFacing) setState({ facing: nextFacing });
    } else position.stopMotion();
  };

  return (
    <>
      <div className="pet-layer">
      {position.placement.hidden ? (
        <Button className="operation-button pet-restore" onClick={() => position.setHidden(false)}
          aria-keyshortcuts="Alt+M">Show companion</Button>
      ) : (
        <motion.div className="fish-girl" style={{ x: position.x, y: position.y }}
          data-pet-animation={animation.request.clip.id} data-pet-pinned={position.placement.pinned}
          data-pet-dragging={position.dragging} data-pet-sleeping={animation.sleeping}>
          <PetVideo request={animation.request} paused={pageHidden || reducedMotion || optionsOpen || creditsOpen} reducedMotion={reducedMotion} facing={facing}
            onEnded={(serial) => {
              if (serial === animation.request.serial && animation.request.clip.category === 'turn') setState({ facing: facing === 'left' ? 'right' : 'left' });
              animation.onEnded(serial);
            }} onStarted={started} />
          <AnimatePresence>
            {animation.status && <PetStatusBubble key={animation.status} status={animation.status} reducedMotion={reducedMotion} />}
          </AnimatePresence>
          <Dropdown menu={{ items, onClick: runOption }} trigger={['contextMenu']} open={optionsOpen}
            onOpenChange={(open) => setState({ optionsOpen: open })} autoFocus placement="topRight">
            <Button type="text" className="pet-hitbox" aria-label="Fish girl companion"
              aria-haspopup="menu" aria-expanded={optionsOpen} aria-keyshortcuts="Alt+M"
              aria-description={`${animation.request.clip.label} · ${position.placement.pinned ? 'Pinned in place' : 'Drag to move'} · Right-click or Alt+M for options`}
              {...position.dragHandlers}
              onClick={() => { if (!position.consumeDragClick()) animation.touch(); }}
              onKeyDown={(event) => {
                if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
                  event.preventDefault(); setState({ optionsOpen: true });
                }
                if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) {
                  event.preventDefault();
                  const amount = event.shiftKey ? 40 : 10;
                  position.moveBy(event.key === 'ArrowLeft' ? -amount : event.key === 'ArrowRight' ? amount : 0,
                    event.key === 'ArrowUp' ? -amount : event.key === 'ArrowDown' ? amount : 0);
                }
              }} />
          </Dropdown>
        </motion.div>
      )}
      </div>
      <PetSyncDialog />
      <Modal open={creditsOpen} title="BigFish character credits" footer={null} onCancel={() => setState({ creditsOpen: false })}>
        <div className="flex flex-col gap-2.5">
          <p>{clipCount} available animations from <a href="https://github.com/PC2005-cloud/dsh-pet" target="_blank" rel="noreferrer">PC2005-cloud/dsh-pet</a>.
            The bundled collection remains available offline. This is a community character.</p>
          <p>Original character: <a href="https://space.bilibili.com/4456176" target="_blank" rel="noreferrer">Mingyue's creator</a>.
            Whale-tail maid design: <a href="https://space.bilibili.com/4168597" target="_blank" rel="noreferrer">ZipZipPipe</a>.</p>
          <p>Artwork: <a href="https://creativecommons.org/licenses/by-nc-sa/4.0/" target="_blank" rel="noreferrer">CC BY-NC-SA 4.0</a>.
            Noncommercial use, attribution, and ShareAlike terms apply to the animation assets.</p>
          <p>CyberFish adds automatic reactions, dragging, and pinning. <a href="/assets/pets/bigfish/NOTICE.md" target="_blank" rel="noreferrer">Full asset notice</a>.</p>
        </div>
      </Modal>
    </>
  );
};
