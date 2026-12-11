import { Alert, Button, message } from 'antd';
import { Copy } from 'lucide-react';
import { AnimatedList } from '../../components/animation/animated-list';
import type { TranslationEntry } from './translation-api';
import { useSpeechPlayback } from '../speech/use-speech-playback';
import { SpeechPlaybackButton } from '../speech/speech-playback-button';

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
  const preloadText = result.kind === 'word' ? query : result.kind === 'sentence' ? result.standard
    : result.kind === 'interpretation' ? result.translation : undefined;
  const { speak, activeText, loading } = useSpeechPlayback(query, (error) => { void feedback.error(error); }, preloadText);
  const source = languages[result.sourceLanguage];
  const targetLanguage = result.sourceLanguage === 'en' ? 'zh' : 'en';
  const target = languages[targetLanguage];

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
                <SpeechPlaybackButton label="Play interpretation translation" active={activeText === result.translation}
                  loading={loading} onClick={() => speak(result.translation)} />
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
          <div className="flex items-center gap-1.25">
            <SpeechPlaybackButton label="Play synthesized word pronunciation" active={activeText === query}
              loading={loading} onClick={() => speak(query)} />
            <span className="min-w-0 text-base wrap-anywhere">{result.pronunciation}</span>
            <Button type="text" className="size-8! shrink-0" aria-label="Copy phonetic transcription"
              icon={<Copy size={16} aria-hidden="true" />} onClick={() => void copy(result.pronunciation)} />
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
                <SpeechPlaybackButton label={`Play ${label.toLowerCase()} translation`} active={activeText === text}
                  loading={loading} onClick={() => speak(text)} />
              </div>
            </div>
            <p className="mt-2 text-base wrap-anywhere" lang={target.locale}>{text}</p>
          </section>
        ))
      )}
      {result.kind !== 'unrecognized' && <p className="text-sm text-(--app-text-secondary)">AI-generated voice</p>}
    </div>
  );
};
