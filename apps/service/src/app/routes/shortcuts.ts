import type { TypeBoxTypeProvider } from '@fastify/type-provider-typebox';
import { Type } from '@sinclair/typebox';
import type { FastifyInstance } from 'fastify';
import { readSelectionAssistantConfig } from '../automation/selection-assistant/config';
import { readSelectionSpeakerConfig } from '../automation/selection-speaker/config';

export default async function (fastify: FastifyInstance) {
  const routes = fastify.withTypeProvider<TypeBoxTypeProvider>();
  const selectionAssistantShortcut = readSelectionAssistantConfig().shortcut;
  const selectionSpeakerShortcut = readSelectionSpeakerConfig().shortcut;

  routes.get('/shortcuts', {
    schema: {
      response: {
        200: Type.Object({
          selectionAssistantShortcut: Type.String(),
          selectionSpeakerShortcut: Type.String(),
        }, { additionalProperties: false }),
      },
    },
  }, async () => ({ selectionAssistantShortcut, selectionSpeakerShortcut }));
}
