import OpenAI from 'openai';
import { createHash } from 'node:crypto';
import { OpenAIRealtimeWS } from 'openai/realtime/ws';
import type { SelectionSpeakerConfig } from './config';
import { streamRealtimeSpeech } from './realtime-speech';
import { streamLiveSpeech } from './live-speech';
import { createSpeechCache, MAX_CACHED_CLIP_BYTES } from './speech-cache';

const cache = createSpeechCache();

export const synthesizeSpeech = async (
  config: Pick<SelectionSpeakerConfig, 'apiKey' | 'baseUrl' | 'model' | 'voice'>,
  text: string,
  signal?: AbortSignal,
  onFirstAudio?: () => void,
): Promise<AsyncIterable<Buffer>> => {
  signal?.throwIfAborted();
  // Open the connection only when a consumer starts reading the audio.
  return (async function* () {
    signal?.throwIfAborted();
    const key = text.length <= 240 ? createHash('sha256')
      .update(JSON.stringify([config.baseUrl, config.apiKey, config.model, config.voice, text])).digest('hex') : null;
    const cached = key ? cache.read(key) : undefined;
    if (cached) { onFirstAudio?.(); yield cached; return; }
    let verifiedCompletion = !config.model.startsWith('gpt-live-');
    const generate = () => {
      if (config.model.startsWith('gpt-live-')) return streamLiveSpeech(config, text, signal, onFirstAudio,
        { onVerifiedReadout: () => { verifiedCompletion = true; } });
      const client = new OpenAI({ apiKey: config.apiKey, baseURL: config.baseUrl });
      return streamRealtimeSpeech(new OpenAIRealtimeWS({ model: config.model }, client), text, config.voice, signal, onFirstAudio);
    };
    const chunks: Buffer[] = [];
    let bytes = 0;
    for await (const chunk of generate()) {
      bytes += chunk.length;
      if (key && bytes <= MAX_CACHED_CLIP_BYTES) chunks.push(Buffer.from(chunk));
      else chunks.length = 0;
      yield chunk;
    }
    if (key && chunks.length && verifiedCompletion && !signal?.aborted) cache.write(key, Buffer.concat(chunks));
  })();
};
