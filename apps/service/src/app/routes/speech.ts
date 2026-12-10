import { once } from 'node:events';
import type { TypeBoxTypeProvider } from '@fastify/type-provider-typebox';
import { Type } from '@sinclair/typebox';
import type { FastifyInstance } from 'fastify';
import { readSelectionSpeakerConfig } from '../automation/selection-speaker/config';
import { synthesizeSpeech } from '../automation/selection-speaker/tts';
import { closeSseStream, openSseStream, writeSseEvent } from '../services/commands/sse';

export default async function (fastify: FastifyInstance) {
  const routes = fastify.withTypeProvider<TypeBoxTypeProvider>();
  const config = readSelectionSpeakerConfig();

  routes.post('/speech/stream', {
    schema: {
      body: Type.Object({ text: Type.String({ minLength: 1, maxLength: 4000 }) }, { additionalProperties: false }),
      response: { 200: Type.String() },
    },
  }, async (request, reply) => {
    const text = request.body.text.trim();
    if (!text) return reply.badRequest('Enter some text to play.');
    if (!config.apiKey) return reply.serviceUnavailable('Audio playback needs a configured OpenAI API key.');

    const controller = new AbortController();
    const disconnect = () => controller.abort();
    reply.raw.on('close', disconnect);
    openSseStream(reply);
    try {
      const audio = await synthesizeSpeech(config, text, controller.signal);
      let receivedAudio = false;
      for await (const chunk of audio) {
        if (controller.signal.aborted) break;
        if (!chunk.length) continue;
        receivedAudio = true;
        const payload = JSON.stringify({ data: chunk.toString('base64') });
        if (!reply.raw.write(`event: audio\ndata: ${payload}\n\n`)) {
          await once(reply.raw, 'drain', { signal: controller.signal });
        }
      }
      if (!controller.signal.aborted) {
        if (!receivedAudio) throw new Error('Speech returned no audio.');
        writeSseEvent(reply, 'complete', {});
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        request.log.warn({ errorName: error instanceof Error ? error.name : 'UnknownError' }, 'Speech playback failed');
        const message = error instanceof Error && ['LiveVoiceAccessError', 'LiveAuthenticationError'].includes(error.name)
          ? error.message : 'Could not generate audio. Try again.';
        writeSseEvent(reply, 'error', { message });
      }
    } finally {
      controller.abort();
      reply.raw.off('close', disconnect);
      closeSseStream(reply);
    }
  });
}
