import { theme } from 'antd';
import { motion, useReducedMotion } from 'motion/react';
import { useLayoutEffect, useRef, type CSSProperties, type HTMLAttributes, type ReactNode } from 'react';
import { useSetState } from 'react-use';
import { GLIDE_TRANSITION, HOVER_ENTER_TRANSITION, HOVER_EXIT_TRANSITION, notifyAnimationComplete } from './motion-settings';
import { getSelectionBox, type SelectionBox } from './selection-geometry';

export interface AnimatedListProps extends HTMLAttributes<HTMLDivElement> {
  activeKey?: string | number | null;
  activeSelector?: string;
  itemSelector?: string;
  followPointer?: boolean;
  highlightMode?: 'active' | 'hover';
  selectionContent?: ReactNode;
  selectionClassName?: string;
  selectionStyle?: CSSProperties;
}

const DEFAULT_ITEMS = '[data-animation-item], [data-animation-key], [role="option"]';
const DEFAULT_ACTIVE = '[aria-selected="true"], [aria-pressed="true"], [data-active="true"], ' +
  '.ant-segmented-item-selected, .ant-menu-item-selected, .ant-select-item-option-active, .ant-table-row-selected';
const DISABLED = ':disabled, [disabled], [aria-disabled="true"], .ant-segmented-item-disabled, ' +
  '.ant-menu-item-disabled, .ant-select-item-option-disabled';
const equalBoxes = (left: SelectionBox | null, right: SelectionBox) => left !== null &&
  Math.abs(left.x - right.x) < 0.1 && Math.abs(left.y - right.y) < 0.1 &&
  Math.abs(left.width - right.width) < 0.1 && Math.abs(left.height - right.height) < 0.1;

export const AnimatedList = ({
  activeKey, activeSelector, itemSelector = DEFAULT_ITEMS, followPointer = false, highlightMode = 'active',
  selectionContent, selectionClassName = '', selectionStyle, className = '', style, children, ...props
}: AnimatedListProps) => {
  const { token } = theme.useToken();
  const reducedMotion = useReducedMotion();
  const rootRef = useRef<HTMLDivElement>(null);
  const selectionRef = useRef<HTMLDivElement>(null);
  const hoveredRef = useRef<HTMLElement | null>(null);
  const focusedRef = useRef<HTMLElement | null>(null);
  const activeRef = useRef<HTMLElement | null>(null);
  const lastTargetRef = useRef<HTMLElement | null>(null);
  const previousKey = useRef(activeKey);
  const positioned = useRef(false);
  const pointer = useRef<{ x: number; y: number } | null>(null);
  const [{ box, visible, instant }, setMeasurement] = useSetState({
    box: null as SelectionBox | null, visible: false, instant: true,
  });
  const measurement = useRef({ box: null as SelectionBox | null, visible: false });

  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    if (highlightMode !== 'hover' && previousKey.current !== activeKey) {
      previousKey.current = activeKey;
      hoveredRef.current = null;
      focusedRef.current = null;
    }
    let frame = 0;
    let disposed = false;
    let observed: HTMLElement | null = null;
    const resize = new ResizeObserver(() => schedule());
    const usable = (element: HTMLElement | null) => element && root.contains(element) &&
      !element.matches(DISABLED) && getComputedStyle(element).visibility !== 'hidden' ? element : null;
    const activeElement = () => {
      if (activeKey === null) return null;
      if (activeSelector) return root.querySelector<HTMLElement>(activeSelector);
      if (activeKey !== undefined) {
        return Array.from(root.querySelectorAll<HTMLElement>(itemSelector))
          .find((element) => element.dataset.animationKey === String(activeKey)) ?? null;
      }
      return root.querySelector<HTMLElement>(DEFAULT_ACTIVE);
    };
    const measureItem = (target: HTMLElement | null) => target && getSelectionBox(target.getBoundingClientRect(), {
      rect: root.getBoundingClientRect(), offsetWidth: root.offsetWidth, offsetHeight: root.offsetHeight,
      scrollLeft: root.scrollLeft, scrollTop: root.scrollTop, clientLeft: root.clientLeft, clientTop: root.clientTop,
    });
    const measure = () => {
      if (disposed) return;
      frame = 0;
      const active = highlightMode === 'hover' ? null : usable(activeElement());
      if (activeRef.current !== active) {
        activeRef.current = active;
        hoveredRef.current = null;
        focusedRef.current = null;
      }
      const target = activeKey === null ? null
        : highlightMode === 'hover' ? usable(hoveredRef.current)
        : usable(hoveredRef.current) ?? usable(focusedRef.current) ?? active;
      if (target !== observed) {
        if (observed) resize.unobserve(observed);
        observed = target;
        if (observed) resize.observe(observed);
      }
      const next = measureItem(target);
      if (!next) {
        // Keep the last hover position on exit, while discarding bounds of removed rows.
        const retainedBox = followPointer && activeKey !== null ? measureItem(usable(lastTargetRef.current)) : null;
        const sameBox = retainedBox ? equalBoxes(measurement.current.box, retainedBox) : measurement.current.box === null;
        const wasVisible = measurement.current.visible;
        positioned.current = Boolean(retainedBox);
        if (wasVisible || !sameBox) {
          measurement.current = { box: retainedBox, visible: false };
          setMeasurement({ box: retainedBox, visible: false, instant: !retainedBox || !wasVisible });
        }
        return;
      }
      lastTargetRef.current = target;
      const first = !positioned.current || (!measurement.current.visible &&
        (!selectionRef.current || Number(getComputedStyle(selectionRef.current).opacity) <= 0.001));
      positioned.current = true;
      if (equalBoxes(measurement.current.box, next) && measurement.current.visible) return;
      measurement.current = { box: next, visible: true };
      setMeasurement({ box: next, visible: true, instant: first });
    };
    function schedule() {
      if (!disposed && !frame) frame = requestAnimationFrame(measure);
    }
    const findItem = (target: EventTarget | null) => target instanceof Element
      ? usable(target.closest<HTMLElement>(itemSelector)) : null;
    const move = (event: PointerEvent) => {
      if (!followPointer || event.pointerType === 'touch') return;
      if (pointer.current?.x === event.clientX && pointer.current.y === event.clientY) return;
      pointer.current = { x: event.clientX, y: event.clientY };
      const next = findItem(event.target);
      const disabled = event.target instanceof Element ? event.target.closest(DISABLED) : null;
      // Keep one continuous highlight across gaps without choosing disabled items.
      if (!next && !(disabled && root.contains(disabled))) return;
      if (hoveredRef.current !== next) {
        hoveredRef.current = next;
        schedule();
      }
    };
    const leave = () => { hoveredRef.current = null; pointer.current = null; schedule(); };
    const focus = (event: FocusEvent) => {
      if (!followPointer || highlightMode === 'hover') return;
      hoveredRef.current = null;
      focusedRef.current = findItem(event.target);
      schedule();
    };
    const blur = () => { focusedRef.current = null; schedule(); };
    const mutations = new MutationObserver((records) => {
      if (records.some((record) => !selectionRef.current?.contains(record.target))) schedule();
    });
    resize.observe(root);
    mutations.observe(root, {
      childList: true, subtree: true, characterData: true, attributes: true,
      attributeFilter: ['class', 'style', 'hidden', 'disabled', 'aria-selected', 'aria-pressed',
        'aria-disabled', 'aria-current', 'data-active', 'data-animation-key'],
    });
    root.addEventListener('pointermove', move, true);
    root.addEventListener('pointerleave', leave);
    root.addEventListener('focusin', focus, true);
    root.addEventListener('focusout', blur, true);
    window.addEventListener('resize', schedule);
    window.addEventListener('scroll', schedule, true);
    measure();
    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      resize.disconnect();
      mutations.disconnect();
      root.removeEventListener('pointermove', move, true);
      root.removeEventListener('pointerleave', leave);
      root.removeEventListener('focusin', focus, true);
      root.removeEventListener('focusout', blur, true);
      window.removeEventListener('resize', schedule);
      window.removeEventListener('scroll', schedule, true);
    };
  }, [activeKey, activeSelector, itemSelector, followPointer, highlightMode, setMeasurement]);

  return (
    <div {...props} ref={rootRef} className={`relative isolate ${className}`}
      style={{ ...style, position: style?.position ?? 'relative', isolation: 'isolate' }}>
      <motion.div
        ref={selectionRef}
        aria-hidden="true"
        data-animation-selection="true"
        className={`pointer-events-none absolute top-0 left-0 z-0 ${selectionClassName}`}
        style={{ backgroundColor: token.colorPrimaryBg, borderRadius: token.borderRadius,
          ...selectionStyle, pointerEvents: 'none' }}
        initial={false}
        animate={{ ...(box ?? { x: 0, y: 0, width: 0, height: 0 }), opacity: visible ? 1 : 0 }}
        transition={{
          ...(reducedMotion || instant ? { duration: 0 } : GLIDE_TRANSITION),
          opacity: reducedMotion || !followPointer || !box ? { duration: 0 }
            : visible ? HOVER_ENTER_TRANSITION : HOVER_EXIT_TRANSITION,
        }}
        onAnimationComplete={notifyAnimationComplete}
      >
        {selectionContent}
      </motion.div>
      {children}
    </div>
  );
};
