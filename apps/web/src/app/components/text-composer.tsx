import { Button } from 'antd';
import { LoadingIndicator } from './loading-indicator';
import { SubmitTextArea, textSubmitHint, type SubmitTextAreaProps } from './submit-text-area';

interface TextComposerProps extends Omit<SubmitTextAreaProps, 'variant' | 'className' | 'classNames' | 'submitDisabled' | 'aria-describedby'> {
  id: string;
  label: string;
  actionLabel: string;
  isBusy?: boolean;
  className?: string;
}

export const TextComposer = ({
  id, label, actionLabel, isBusy = false, className = '',
  value, onValueChange, onSubmit, disabled, readOnly, allowClear, ...textAreaProps
}: TextComposerProps) => {
  const helpId = `${id}-help`;
  const blocked = isBusy || disabled || readOnly || !value.trim();
  const submit = () => { if (!blocked) onSubmit(); };

  return (
    <form
      className={`overflow-hidden rounded-(--app-radius-surface) border border-(--app-border) bg-(--app-surface) focus-within:border-(--app-color-primary-border) ${className}`}
      onSubmit={(event) => { event.preventDefault(); submit(); }}
    >
      <label htmlFor={id} className="block px-5 pt-2.5 font-medium">{label}</label>
      <SubmitTextArea
        {...textAreaProps}
        id={id}
        value={value}
        disabled={disabled}
        readOnly={readOnly}
        allowClear={false}
        variant="borderless"
        classNames={{ root: 'rounded-none!', textarea: 'px-5! py-2.5!' }}
        aria-describedby={helpId}
        aria-keyshortcuts="Alt+I"
        onSubmit={submit}
        onValueChange={onValueChange}
        submitDisabled={blocked}
      />
      <div className="flex flex-wrap items-center justify-end gap-5 px-5 py-2.5">
        <span id={helpId} className="min-w-50 flex-1 text-sm text-(--app-text-secondary)">{textSubmitHint}</span>
        {allowClear && value && (
          <Button
            className="operation-button"
            data-shortcut="clear"
            aria-keyshortcuts="Alt+Backspace"
            disabled={isBusy || disabled || readOnly}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => {
              onValueChange('');
              document.getElementById(id)?.focus();
            }}
          >
            Clear text
          </Button>
        )}
        <Button
          type="default"
          htmlType="submit"
          size="middle"
          loading={isBusy ? { icon: <LoadingIndicator size={14} /> } : false}
          disabled={!!blocked}
          className="operation-button"
          data-shortcut="primary"
          aria-keyshortcuts="Enter Alt+Enter"
        >
          {actionLabel}
        </Button>
      </div>
    </form>
  );
};
