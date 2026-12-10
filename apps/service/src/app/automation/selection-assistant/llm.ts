import OpenAI from 'openai';
import type { SelectionAssistantConfig } from './config';
import { withMinimumReasoning } from '../../services/openai-reasoning';

export const generateSelectionAssistantResponse = async (
  config: Pick<SelectionAssistantConfig, 'apiKey' | 'baseUrl' | 'model'>,
  prompts: {
    systemPrompt: string;
    userPrompt: string;
  },
  onDelta: (outputText: string) => void
): Promise<string> => {
  const client = new OpenAI({
    apiKey: config.apiKey,
    baseURL: config.baseUrl,
  });
  const stream = await withMinimumReasoning(config, (reasoning) => client.responses.create({
    model: config.model,
    reasoning,
    stream: true,
    store: false,
    instructions: prompts.systemPrompt,
    input: prompts.userPrompt,
  }));

  let outputText = '';
  let completed = false;

  for await (const event of stream) {
    if (event.type === 'error') {
      throw new Error(event.message);
    }
    if (event.type === 'response.failed') {
      throw new Error(event.response.error?.message || 'The selection assistant provider failed to generate a response.');
    }
    if (event.type === 'response.incomplete') {
      throw new Error('The selection assistant provider returned an incomplete response. Try again.');
    }
    if (event.type === 'response.completed') {
      completed = true;
    }
    if (event.type === 'response.output_text.delta' && event.delta) {
      outputText += event.delta;
      onDelta(outputText);
    }
  }

  if (!completed) {
    throw new Error('The selection assistant provider stopped before completing the response. Try again.');
  }
  if (!outputText.trim()) {
    throw new Error('The selection assistant provider returned no answer. Try again.');
  }
  return outputText.trim();
};
