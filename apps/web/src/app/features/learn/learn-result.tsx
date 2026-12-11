import { Button, message } from 'antd';
import { Copy } from 'lucide-react';
import { useId } from 'react';
import { useSetState } from 'react-use';
import type { LearningResult } from './learning-result';
import { MemoryGif } from './memory-gif';
import { useSpeechPlayback } from '../speech/use-speech-playback';
import { SpeechPlaybackButton } from '../speech/speech-playback-button';

interface LearnResultProps { result: LearningResult; entryId: string; input: string }
export function LearnResult({ result, entryId, input }: LearnResultProps) {
  const [{ revealed }, setState] = useSetState({ revealed: false });
  const chineseId = useId();
  const [feedback, holder] = message.useMessage();
  const spoken = result.kind === 'word' ? result.headword : result.suggestion;
  const audio = useSpeechPlayback(entryId, error => { void feedback.error(error); }, spoken);
  const copy = async (text: string) => {
    try { await navigator.clipboard.writeText(text); void feedback.success('Copied to clipboard'); }
    catch { void feedback.error('Could not copy to clipboard'); }
  };
  const row = (label: string, text: string) => <div key={label} className="flex items-start gap-2.5">
    <div className="min-w-0 flex-1"><span className="font-medium">{label}: </span><span className="whitespace-pre-wrap wrap-anywhere">{text}</span></div>
    <Button type="text" size="small" className="shrink-0" aria-label={`Copy ${label.toLowerCase()}`} icon={<Copy size={14} />} onClick={() => void copy(text)} />
  </div>;
  return (
    <article className="flex flex-col gap-5 text-sm" aria-label="Learning result">
      {holder}
      <div className="flex flex-col items-start gap-5 min-[700px]:flex-row">
        <div className="flex min-w-0 flex-1 flex-col gap-2.5">
          <h2 className="m-0 text-xl font-semibold wrap-anywhere">{result.headword}</h2>
          <div className="flex flex-wrap items-center gap-2.5">
            <SpeechPlaybackButton active={audio.activeText === spoken} loading={audio.loading} label={`Read ${result.headword} aloud`} onClick={() => audio.speak(spoken)} />
            {result.ipa && <><span>{result.ipa}</span><Button type="text" size="small" aria-label="Copy IPA" icon={<Copy size={14} />} onClick={() => void copy(result.ipa!)} /></>}
          </div>
          {!/\p{Script=Han}/u.test(input) && row('Original', input)}
          {row('Corrected', result.correction || 'No correction needed.')}
          {row('Suggestion', result.suggestion)}
          {row('Casual', result.casual)}
          {result.similar.length > 0 && row('Similar', result.similar.join(' · '))}
          {row('Simple', result.simple)}
          {row('Explanation', result.explanation)}
        </div>
        {result.kind === 'word' && <MemoryGif entryId={entryId} word={result.headword} />}
      </div>
      <section className="flex flex-col gap-2.5 border-t border-(--app-border) pt-5" aria-label="Memory clues">
        {result.wordParts && row('Word parts', result.wordParts)}
        {row('Memory association', result.mnemonic)}
        <p className="m-0 text-(--app-text-secondary)">A memory association is a creative aid, not a claim about word origins.</p>
        {row('Everyday examples', result.examples.join('\n'))}
        {row('Contrast', result.contrast)}
      </section>
      <div className="flex flex-col items-start gap-2.5">
        <Button aria-expanded={revealed} aria-controls={chineseId} onClick={() => setState({ revealed: !revealed })}>
          {revealed ? 'Hide Chinese' : 'Reveal Chinese'}</Button>
        <div id={chineseId} hidden={!revealed} className="w-full">{revealed && <section lang="zh-Hans" className="flex w-full flex-col gap-2.5 rounded-lg bg-(--app-code-bg) p-5" aria-label="Chinese meaning and explanation">
          {row('Meaning', result.chinese.meaning)}{row('Explanation', result.chinese.explanation)}
        </section>}</div>
      </div>
    </article>
  );
}
