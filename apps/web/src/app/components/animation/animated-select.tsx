import { Select, Segmented, theme, type SegmentedProps, type SelectProps } from 'antd';
import type { BaseOptionType, DefaultOptionType, RefSelectProps } from 'antd/es/select';
import { useLayoutEffect, useRef, type CSSProperties, type Ref } from 'react';
import { useSetState } from 'react-use';
import { AnimatedList } from './animated-list';
import { AnimatedPopup } from './animated-popup';

export interface AnimatedSelectProps<
  ValueType = unknown,
  OptionType extends BaseOptionType | DefaultOptionType = DefaultOptionType,
> extends SelectProps<ValueType, OptionType> {
  ref?: Ref<RefSelectProps>;
  popupSurfaceClassName?: string;
  popupSurfaceStyle?: CSSProperties;
}

/** Adds a gliding option highlight without replacing Antd's selection behavior. */
export function AnimatedSelect<
  ValueType = unknown,
  OptionType extends BaseOptionType | DefaultOptionType = DefaultOptionType,
>({
  ref, popupRender, popupSurfaceClassName, popupSurfaceStyle, classNames, styles,
  onOpenChange, onInputKeyDown, open, defaultOpen, transitionName = '', ...props
}: AnimatedSelectProps<ValueType, OptionType>) {
  const { token } = theme.useToken();
  const [{ popupOpen, renderedOpen, keyboardVersion }, setState] = useSetState({
    popupOpen: open ?? defaultOpen ?? false,
    renderedOpen: open ?? defaultOpen ?? false,
    keyboardVersion: 0,
  });
  const visible = open ?? popupOpen;
  const requestedOpen = useRef(visible);
  requestedOpen.current = visible;
  const origin = `${props.placement?.startsWith('top') ? 'bottom' : 'top'} ${props.placement?.endsWith('Right') ? 'right' : 'left'}`;

  useLayoutEffect(() => {
    if (visible) setState({ renderedOpen: true });
  }, [visible, setState]);

  return (
    <Select<ValueType, OptionType>
      {...props}
      ref={ref}
      open={renderedOpen}
      defaultOpen={defaultOpen}
      transitionName={transitionName}
      classNames={(info) => {
        const provided = typeof classNames === 'function' ? classNames(info) : classNames;
        return {
          ...provided,
          popup: {
            ...provided?.popup,
            root: `${provided?.popup?.root ?? ''} bg-transparent! p-0! shadow-none! overflow-visible!`,
          },
        };
      }}
      styles={(info) => {
        const provided = typeof styles === 'function' ? styles(info) : styles;
        return {
          ...provided,
          popup: {
            ...provided?.popup,
            root: {
              ...provided?.popup?.root,
              background: 'transparent', padding: 0, boxShadow: 'none', borderRadius: 0, overflow: 'visible',
            },
          },
        };
      }}
      onOpenChange={(next) => {
        setState({ popupOpen: next });
        onOpenChange?.(next);
      }}
      onInputKeyDown={(event) => {
        if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
          setState((previous) => ({ keyboardVersion: previous.keyboardVersion + 1 }));
        }
        onInputKeyDown?.(event);
      }}
      popupRender={(menu) => (
        <AnimatedPopup
          open={visible}
          origin={origin}
          className={popupSurfaceClassName}
          style={{
            background: token.colorBgElevated,
            borderRadius: token.borderRadiusLG,
            boxShadow: token.boxShadowSecondary,
            padding: token.paddingXXS,
            overflow: 'hidden',
            ...popupSurfaceStyle,
          }}
          onAnimationComplete={() => {
            if (!requestedOpen.current) setState({ renderedOpen: false });
          }}
        >
          <AnimatedList
            activeKey={keyboardVersion}
            activeSelector=".ant-select-item-option-active"
            itemSelector=".ant-select-item-option:not(.ant-select-item-option-disabled)"
            followPointer
            className="overflow-hidden [&_.ant-select-item-option]:relative [&_.ant-select-item-option]:z-10 [&_.ant-select-item-option]:bg-transparent! [&_.ant-select-item-option]:transition-none!"
          >
            {popupRender ? popupRender(menu) : menu}
          </AnimatedList>
        </AnimatedPopup>
      )}
    />
  );
}

export interface AnimatedSegmentedProps<ValueType extends string | number = string | number> extends SegmentedProps<ValueType> {
  ref?: Ref<HTMLDivElement>;
  containerClassName?: string;
}

/** Keeps native radio semantics while sharing the same moving selection layer. */
export function AnimatedSegmented<ValueType extends string | number = string | number>({
  ref, className = '', containerClassName = '', classNames, ...props
}: AnimatedSegmentedProps<ValueType>) {
  const { token } = theme.useToken();
  return (
    <AnimatedList
      activeKey={props.value}
      activeSelector=".ant-segmented-item:has(input:checked)"
      selectionStyle={{ backgroundColor: token.colorBgContainer, borderRadius: token.borderRadiusSM }}
      className={`${props.block ? 'block w-full' : 'inline-block'} shrink-0 ${containerClassName}`}
      style={{ background: token.colorBgLayout, borderRadius: token.borderRadius }}
    >
      <Segmented<ValueType>
        {...props}
        ref={ref}
        motionName=""
        className={`relative z-10 bg-transparent! transition-none! [&_.ant-segmented-thumb]:hidden! ${className}`}
        classNames={(info) => {
          const provided = typeof classNames === 'function' ? classNames(info) : classNames;
          return {
            ...provided,
            item: `bg-transparent! shadow-none! transition-none! after:hidden! ${provided?.item ?? ''}`,
          };
        }}
      />
    </AnimatedList>
  );
}
