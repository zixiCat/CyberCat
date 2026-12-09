# Shared UI motion

CyberFish's motion is inspired by [React Bits Glide Select](https://reactbits.dev/micro/glide-select).
This is an original `motion/react` implementation around the existing Antd
controls. No React Bits source or additional icon packages are included.
Selection highlights use the shared gray primary-background token. Table
overlays use a translucent neutral tint so row text stays readable.

- `AnimatedList` measures real item bounds and moves one decorative highlight.
  It supports scrolling, wrapping, filtered items, focus, and pointer previews.
  Put arrows or markers in `selectionContent` so they travel with the fill.
  `highlightMode="hover"` follows only the pointer, independently of a row's
  selected background. Hover feedback fades in over 140 ms and out over 180 ms,
  while position and size glide between rows. Crossing gaps retains the current hover
  target, preventing flashes. Leaving the list clears hover; disabled items never
  become hover targets.
- `AnimatedSelect` and `AnimatedSegmented` retain Antd selection, refs, and
  keyboard behavior while using the shared highlight and popup motion.
- `AnimatedModal` and `AnimatedPopup` provide a short corner-origin entrance
  and exit. Antd continues to own focus, positioning, and portals.
  Modals also fade their backdrop, use a 240 ms entrance and 200 ms exit,
  with Antd's smooth exit easing instead of a fast ease-out,
  and unmount hidden content by default so every reopening replays its entrance.
- `AnimatedTable` animates the entrance and glides a subtle overlay between
  hovered or focused data rows. The overlay is portaled into Antd's existing
  scroll viewport, so it remains clipped during body scrolling and virtual-row
  updates. Native selection backgrounds, row/cell renderers, fixed columns,
  sorting, and pagination remain under Antd's control; the decorative layer
  cannot receive pointer events. Native instant row-hover fill is disabled by
  default so it does not compete with the moving layer; callers can explicitly
  enable `rowHoverable` when needed.
- `AnimatedMarkdownTable` gives content-table rows a gliding pointer highlight
  while preserving native table markup.

The shared timing is 220 ms for highlight movement, 140/180 ms for hover fade
in/out, 180 ms for popup entrance, and 120 ms for popup exit. Reduced motion makes
selection positioning and hover visibility immediate and removes popup scaling.
Content and controls stay stationary while the
highlight moves, preserving keyboard focus and F2 target positions.

```tsx
<AnimatedList
  activeKey={selectedId}
  activeSelector='button[aria-pressed="true"]'
  itemSelector="button"
>
  {items.map((item) => (
    <Button
      key={item.id}
      aria-pressed={item.id === selectedId}
      className="relative z-10 bg-transparent! transition-none!"
      onClick={() => setSelectedId(item.id)}
    >
      {item.label}
    </Button>
  ))}
</AnimatedList>
```

Use `followPointer` for hover previews and action lists. Command rows keep a
darker selected background and use `highlightMode="hover"` for a separate, lighter
gliding preview; clicking a row or using Up/Down selects the Run target.
Hovering never changes that selection. An explicit `activeSelector` locates the current
element; `activeKey` also resets pointer priority after keyboard selection.
With no selector, `data-animation-key` can identify a controlled item.

Do not animate every streaming text update or turn static lists into selection
widgets. The assistant's copy targets and Markdown table rows use decorative
hover feedback; their content semantics remain unchanged.
