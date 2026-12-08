import { Alert } from 'antd';
import { TextComposer } from '../../components/text-composer';

interface SelectionAssistantInputProps {
  isBusy: boolean;
  error: string;
  onSubmit: (text: string) => void;
  text: string;
  onTextChange: (text: string) => void;
}

export const SelectionAssistantInput = ({ isBusy, error, onSubmit, text, onTextChange }: SelectionAssistantInputProps) => {
  const submit = () => {
    if (text.trim() && !isBusy) onSubmit(text.trim());
  };

  return (
    <div className="mb-5 flex flex-col gap-2.5">
      <TextComposer
        id="selection-assistant-input"
        label="Ask about text"
        value={text}
        placeholder="Type or paste text for the assistant…"
        autoSize={{ minRows: 3, maxRows: 10 }}
        onValueChange={onTextChange}
        onSubmit={submit}
        isBusy={isBusy}
        actionLabel="Ask assistant"
      />
      {error ? <Alert type="error" showIcon title={error} /> : null}
    </div>
  );
};
