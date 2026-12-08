import { Table, theme, type TableProps } from 'antd';
import type { TableRef } from 'antd/es/table';
import { motion, useReducedMotion } from 'motion/react';
import { useEffect, useRef, type Ref, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { useSetState } from 'react-use';
import { AnimatedPopup } from './animated-popup';
import { GLIDE_TRANSITION, HOVER_ENTER_TRANSITION, HOVER_EXIT_TRANSITION, notifyAnimationComplete } from './motion-settings';
import { getSelectionBox, type SelectionBox } from './selection-geometry';

export interface AnimatedTableProps<RecordType extends object> extends TableProps<RecordType> {
  ref?: Ref<TableRef>;
  containerClassName?: string;
}

interface TableHighlightState {
  viewport: HTMLElement | null;
  box: SelectionBox | null;
  instant: boolean;
  visible: boolean;
}

interface TableRowTarget {
  node: HTMLElement;
  key: string | null;
}

const sameBox = (left: SelectionBox | null, right: SelectionBox | null) => left === right ||
  (left !== null && right !== null && ['x', 'y', 'width', 'height'].every((key) =>
    Math.abs(left[key as keyof SelectionBox] - right[key as keyof SelectionBox]) < 0.1));

/** The portal stays inside the existing scroll viewport, including virtual bodies. */
const TableRowHighlight = ({ scopeRef }: { scopeRef: RefObject<HTMLDivElement | null> }) => {
  const { token } = theme.useToken();
  const reducedMotion = useReducedMotion();
  const overlayRef = useRef<HTMLDivElement>(null);
  const latest = useRef<TableHighlightState>({ viewport: null, box: null, instant: true, visible: false });
  const [{ viewport, box, instant, visible }, setHighlight] = useSetState(latest.current);

  useEffect(() => {
    const root = scopeRef.current;
    if (!root) return;
    let hovered: TableRowTarget | null = null;
    let focused: TableRowTarget | null = null;
    let retained: TableRowTarget | null = null;
    let frame = 0;
    let disposed = false;
    let observedRow: HTMLElement | null = null;
    let observedViewport: HTMLElement | null = null;
    const resize = new ResizeObserver(() => schedule());
    const usable = (row: TableRowTarget | null) => row && root.contains(row.node) &&
      row.node.getAttribute('data-row-key') === row.key && getComputedStyle(row.node).visibility !== 'hidden' &&
      row.node.getBoundingClientRect().height > 0 ? row : null;
    const findRow = (target: EventTarget | null) => {
      const node = target instanceof Element ? target.closest<HTMLElement>('[data-row-key]') : null;
      return node ? usable({ node, key: node.getAttribute('data-row-key') }) : null;
    };
    const commit = (next: TableHighlightState) => {
      if (latest.current.viewport === next.viewport && latest.current.visible === next.visible &&
        sameBox(latest.current.box, next.box)) return;
      latest.current = next;
      setHighlight(next);
    };
    const measure = () => {
      frame = 0;
      if (disposed) return;
      const active = usable(hovered) ?? usable(focused);
      if (active) retained = active;
      // Keep the last valid surface during exit so opacity can reverse on reentry.
      const row = usable(retained)?.node ?? null;
      const body = row?.closest<HTMLElement>('.ant-table-tbody-virtual-holder, .ant-table-body, .ant-table-content') ?? (row ? root : null);
      if (row !== observedRow || body !== observedViewport) {
        observedRow = row;
        observedViewport = body;
        resize.disconnect();
        resize.observe(root);
        if (row) resize.observe(row);
        if (body && body !== root) resize.observe(body);
      }
      const next = row && body && getSelectionBox(row.getBoundingClientRect(), {
        rect: body.getBoundingClientRect(), offsetWidth: body.offsetWidth, offsetHeight: body.offsetHeight,
        scrollLeft: body.scrollLeft, scrollTop: body.scrollTop, clientLeft: body.clientLeft, clientTop: body.clientTop,
      });
      if (!next) retained = null;
      const instant = latest.current.viewport !== body || (!!active && !latest.current.visible &&
        (!overlayRef.current || Number(getComputedStyle(overlayRef.current).opacity) <= 0.001));
      commit(next && body
        ? { viewport: body, box: next, instant, visible: !!active }
        : { viewport: null, box: null, instant: true, visible: false });
    };
    function schedule() {
      if (!disposed && !frame) frame = requestAnimationFrame(measure);
    }
    const move = (event: PointerEvent) => {
      if (event.pointerType === 'touch') return;
      const next = findRow(event.target);
      if (hovered?.node !== next?.node || hovered?.key !== next?.key) { hovered = next; schedule(); }
    };
    const leave = () => { hovered = null; schedule(); };
    const focus = (event: FocusEvent) => { hovered = null; focused = findRow(event.target); schedule(); };
    const blur = (event: FocusEvent) => { focused = findRow(event.relatedTarget); schedule(); };
    const mutations = new MutationObserver((records) => {
      if (records.some((record) => !overlayRef.current?.contains(record.target))) schedule();
    });
    resize.observe(root);
    mutations.observe(root, {
      childList: true, subtree: true, characterData: true, attributes: true,
      attributeFilter: ['class', 'style', 'hidden', 'data-row-key'],
    });
    root.addEventListener('pointermove', move, true);
    root.addEventListener('pointerleave', leave);
    root.addEventListener('focusin', focus, true);
    root.addEventListener('focusout', blur, true);
    root.addEventListener('scroll', schedule, true);
    window.addEventListener('resize', schedule);
    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      resize.disconnect();
      mutations.disconnect();
      root.removeEventListener('pointermove', move, true);
      root.removeEventListener('pointerleave', leave);
      root.removeEventListener('focusin', focus, true);
      root.removeEventListener('focusout', blur, true);
      root.removeEventListener('scroll', schedule, true);
      window.removeEventListener('resize', schedule);
    };
  }, [scopeRef, setHighlight]);

  return viewport && box ? createPortal(
    <motion.div
      ref={overlayRef}
      aria-hidden="true"
      data-animation-table-highlight="true"
      className="pointer-events-none absolute top-0 left-0 z-20"
      initial={reducedMotion ? false : { ...box, opacity: 0 }}
      animate={{ ...box, opacity: visible ? 1 : 0 }}
      transition={{
        ...(reducedMotion || instant ? { duration: 0 } : GLIDE_TRANSITION),
        opacity: reducedMotion ? { duration: 0 } : visible ? HOVER_ENTER_TRANSITION : HOVER_EXIT_TRANSITION,
      }}
      onAnimationComplete={notifyAnimationComplete}
      style={{ backgroundColor: `color-mix(in srgb, ${token.colorPrimary} 8%, transparent)`, borderRadius: token.borderRadiusSM }}
    />,
    viewport,
  ) : null;
};

/** Native table behavior stays intact; hover and focus move one decorative overlay. */
export function AnimatedTable<RecordType extends object>({
  ref, containerClassName, rowHoverable = false, ...props
}: AnimatedTableProps<RecordType>) {
  const scopeRef = useRef<HTMLDivElement>(null);
  return (
    <AnimatedPopup
      ref={scopeRef}
      origin="top center"
      className={`relative isolate [&_.ant-table-content]:relative [&_.ant-table-content]:isolate [&_.ant-table-body]:relative [&_.ant-table-body]:isolate [&_.ant-table-tbody-virtual-holder]:relative [&_.ant-table-tbody-virtual-holder]:isolate ${containerClassName ?? ''}`}
    >
      <Table<RecordType> {...props} ref={ref} rowHoverable={rowHoverable} />
      <TableRowHighlight scopeRef={scopeRef} />
    </AnimatedPopup>
  );
}
