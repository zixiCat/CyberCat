import { Alert, Button, message } from 'antd';
import { AnimatedList } from '../../components/animation/animated-list';
import type { TranslationEntry, TranslationLanguage } from './translation-api';

const languages = {
  en: { label: 'English', locale: 'en-US' },
  zh: { label: 'Chinese', locale: 'zh-CN' },
};

interface TranslationResultProps {
  entry: TranslationEntry;
  onCorrection: (query: string) => void;
  onTranslateAsWritten: () => void;
}

export const TranslationResult = ({ entry: { query, result }, onCorrection, onTranslateAsWritten }: TranslationResultProps) => {
  const [feedback, feedbackHolder] = message.useMessage();
  const source = languages[result.sourceLanguage];
  const targetLanguage = result.sourceLanguage === 'en' ? 'zh' : 'en';
  const target = languages[targetLanguage];

  const speak = (text: string, language: TranslationLanguage) => {
    const synthesis = window.speechSynthesis;
    if (!synthesis) {
      void feedback.error('Speech playback is unavailable.');
      return;
    }
    const speech = new SpeechSynthesisUtterance(text);
    speech.lang = languages[language].locale;
    speech.onerror = (event) => {
      if (event.error !== 'canceled' && event.error !== 'interrupted') {
        void feedback.error(`Could not play audio. Check that a ${languages[language].label} voice is installed.`);
      }
    };
    synthesis.cancel();
    synthesis.speak(speech);
  };

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      void feedback.success('Copied to clipboard');
    } catch {
      void feedback.error('Could not copy to clipboard');
    }
  };

  return (
    <div className="flex flex-col gap-2.5">
      {feedbackHolder}
      <h3 className="text-xl font-semibold wrap-anywhere" lang={source.locale}>{query}</h3>
      {result.kind === 'unrecognized' ? (
        <>
          <Alert type="warning" showIcon title={result.suggestionSource === 'english-spelling'
            ? 'Not recognized by the English spelling dictionary.'
            : 'The translation provider could not interpret this text reliably.'}
            description={result.suggestionSource === 'english-spelling'
              ? 'Check the spelling or add context. Names and specialized terms may be missing from the dictionary.'
              : 'Add a sentence, surrounding code, or the intended language, then Search again.'} />
          {result.suggestions.length > 0 ? (
            <section aria-label="Spelling suggestions" className="flex flex-col gap-2.5">
              <h4 className="font-semibold">Did you mean?</h4>
              <AnimatedList className="flex flex-wrap gap-2.5" itemSelector="button" followPointer>
                {result.suggestions.map((suggestion) => (
                  <Button key={suggestion} className="relative z-10 bg-transparent! transition-none!" onClick={() => onCorrection(suggestion)}
                    aria-label={`Look up ${suggestion}`}>{suggestion}</Button>
                ))}
              </AnimatedList>
              <p className="text-(--app-text-secondary)">{result.suggestionSource === 'english-spelling'
                ? 'Spelling suggestions from English (US and UK) dictionaries.'
                : 'AI-generated spelling suggestions; not dictionary-verified.'}</p>
            </section>
          ) : result.suggestionSource === 'english-spelling'
            ? <p>No close spelling suggestions found. Try another spelling or a sentence for context.</p>
            : null}
          {result.suggestionSource === 'english-spelling' && (
            <Button type="default" className="operation-button self-start" aria-label="Translate as written with AI" onClick={onTranslateAsWritten}>Translate via AI</Button>
          )}
        </>
      ) : <p className="text-(--app-text-secondary)">{result.kind === 'interpretation'
        ? 'AI-generated interpretation · The exact meaning may depend on context.'
        : 'AI-generated translation · Meanings and pronunciation are not dictionary-verified.'}</p>}
      {result.kind === 'interpretation' && (
        <>
          {result.interpretedAs && <p className="wrap-anywhere text-(--app-text-secondary)" lang={source.locale}>
            Interpreted as: <strong>{result.interpretedAs}</strong>
          </p>}
          <section className="flex flex-col gap-2.5 border-t border-(--app-border) pt-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <h4 className="font-semibold">Translation</h4>
              <div className="flex flex-wrap items-center gap-2.5">
                <Button className="operation-button" aria-label="Copy interpretation translation"
                  onClick={() => void copy(result.translation)}>Copy text</Button>
                <Button className="operation-button" aria-label="Play interpretation translation"
                  onClick={() => speak(result.translation, targetLanguage)}>Play audio</Button>
              </div>
            </div>
            <p className="text-base wrap-anywhere" lang={target.locale}>{result.translation}</p>
            <h4 className="font-semibold">Possible meaning</h4>
            <p className="wrap-anywhere">{result.explanation}</p>
          </section>
        </>
      )}
      {result.kind === 'word' && (
        <>
          <div className="flex items-center gap-1">
            <Button className="operation-button" aria-label="Play synthesized word pronunciation"
              onClick={() => speak(query, result.sourceLanguage)}>Play audio</Button>
            <span className="text-base">{result.pronunciation}</span>
          </div>
          <p className="border-b border-(--app-border) pb-2 text-(--app-text-secondary)">
            {source.label} → {target.label}
          </p>
          {result.meanings.map(({ partOfSpeech, senses }, index) => (
            <div key={index}>
              <h4 className="font-semibold">{partOfSpeech}</h4>
              <ol className="mt-1 list-decimal space-y-1 pl-5 wrap-anywhere" lang={target.locale}>
                {senses.map((sense, senseIndex) => <li key={senseIndex}>{sense}</li>)}
              </ol>
            </div>
          ))}
        </>
      )}
      {result.kind === 'sentence' && (
        ([
          ['Casual', result.casual],
          ['Standard', result.standard],
        ] as const).map(([label, text]) => (
          <section key={label} className="border-t border-(--app-border) pt-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="rounded-(--app-radius-control) bg-(--app-color-primary-bg) px-2.5 py-1 font-semibold text-(--app-color-primary-text)">
                {label} translation
              </h4>
              <div className="flex flex-wrap items-center gap-2.5">
                <Button className="operation-button" aria-label={`Copy ${label.toLowerCase()} translation`}
                  onClick={() => void copy(text)}>Copy text</Button>
                <Button className="operation-button" aria-label={`Play ${label.toLowerCase()} translation`}
                  onClick={() => speak(text, targetLanguage)}>Play audio</Button>
              </div>
            </div>
            <p className="mt-2 text-base wrap-anywhere" lang={target.locale}>{text}</p>
          </section>
        ))
      )}
    </div>
  );
};
