import OpenAI from 'openai';
import { OpenAIRealtimeWS } from 'openai/realtime/ws';
import type { SelectionSpeakerConfig } from './config';
import { streamRealtimeSpeech } from './realtime-speech';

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
    const client = new OpenAI({ apiKey: config.apiKey, baseURL: config.baseUrl });
    const realtime = new OpenAIRealtimeWS({ model: config.model }, client);
    yield* streamRealtimeSpeech(realtime, text, config.voice, signal, onFirstAudio);
  })();
};
