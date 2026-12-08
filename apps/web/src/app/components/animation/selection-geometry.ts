export interface SelectionRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface SelectionRootMetrics {
  rect: SelectionRect;
  offsetWidth: number;
  offsetHeight: number;
  scrollLeft?: number;
  scrollTop?: number;
  clientLeft?: number;
  clientTop?: number;
}

export interface SelectionBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export const getSelectionBox = (target: SelectionRect, root: SelectionRootMetrics): SelectionBox | null => {
  const scrollLeft = root.scrollLeft ?? 0;
  const scrollTop = root.scrollTop ?? 0;
  const clientLeft = root.clientLeft ?? 0;
  const clientTop = root.clientTop ?? 0;
  if (![target.left, target.top, target.width, target.height, root.rect.left, root.rect.top,
    root.rect.width, root.rect.height, root.offsetWidth, root.offsetHeight,
    scrollLeft, scrollTop, clientLeft, clientTop].every(Number.isFinite)) return null;
  if (target.width <= 0 || target.height <= 0 || root.rect.width <= 0 || root.rect.height <= 0 ||
    root.offsetWidth <= 0 || root.offsetHeight <= 0) return null;
  const scaleX = root.rect.width / root.offsetWidth;
  const scaleY = root.rect.height / root.offsetHeight;
  if (!Number.isFinite(scaleX) || !Number.isFinite(scaleY) || scaleX <= 0 || scaleY <= 0) return null;
  const box = {
    x: (target.left - root.rect.left) / scaleX + scrollLeft - clientLeft,
    y: (target.top - root.rect.top) / scaleY + scrollTop - clientTop,
    width: target.width / scaleX,
    height: target.height / scaleY,
  };
  return Object.values(box).every(Number.isFinite) && box.width > 0 && box.height > 0 ? box : null;
};
