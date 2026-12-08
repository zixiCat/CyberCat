import { Modal, type ModalProps } from 'antd';
import { animate } from 'motion/react';
import { useEffect, useLayoutEffect, useRef } from 'react';
import { useSetState } from 'react-use';
import { AnimatedPopup } from './animated-popup';
import { MODAL_CLOSE_TRANSITION, MODAL_OPEN_TRANSITION } from './motion-settings';

export interface AnimatedModalProps extends ModalProps {
  origin?: string;
  onOpenStart?: () => void;
}

/** Antd owns focus and the portal; Motion owns the surface's entrance and exit. */
export const AnimatedModal = ({
  open = false, origin = 'top center', modalRender, afterOpenChange, onOpenStart,
  destroyOnHidden = true, styles, ...props
}: AnimatedModalProps) => {
  const [{ rendered }, setPresence] = useSetState({ rendered: open });
  const surfaceRef = useRef<HTMLDivElement>(null);
  const requestedOpen = useRef(open);
  const maskAnimation = useRef<{ stop: () => void } | null>(null);
  requestedOpen.current = open;
  useLayoutEffect(() => {
    if (open) setPresence({ rendered: true });
  }, [open, setPresence]);
  useEffect(() => () => maskAnimation.current?.stop(), []);

  return (
    <Modal
      {...props}
      open={open || rendered}
      destroyOnHidden={destroyOnHidden}
      transitionName=""
      maskTransitionName=""
      styles={(info) => {
        const provided = typeof styles === 'function' ? styles(info) : styles;
        return { ...provided, mask: { ...provided?.mask, opacity: 0 } };
      }}
      afterOpenChange={(visible) => { if (!visible) afterOpenChange?.(false); }}
      modalRender={(node) => (
        <AnimatedPopup
          ref={surfaceRef}
          open={open}
          origin={origin}
          offsetY={-8}
          transition={open ? MODAL_OPEN_TRANSITION : MODAL_CLOSE_TRANSITION}
          onAnimationStart={() => {
            if (open) onOpenStart?.();
            const mask = surfaceRef.current?.closest('.ant-modal-root')?.querySelector<HTMLElement>('.ant-modal-mask');
            maskAnimation.current?.stop();
            if (mask) maskAnimation.current = animate(mask, { opacity: open ? 1 : 0 },
              open ? MODAL_OPEN_TRANSITION : MODAL_CLOSE_TRANSITION);
          }}
          onAnimationComplete={(definition) => {
            if (requestedOpen.current !== open || typeof definition !== 'object' || Array.isArray(definition) ||
              definition.opacity !== (open ? 1 : 0)) return;
            if (open) afterOpenChange?.(true);
            else setPresence({ rendered: false });
          }}
        >
          {modalRender ? modalRender(node) : node}
        </AnimatedPopup>
      )}
    />
  );
};
