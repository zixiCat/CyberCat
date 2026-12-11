import type { Reasoning, ReasoningEffort } from 'openai/resources/shared';

const efforts = ['none', 'minimal', 'low'] as const;
const acceptedEfforts = new Map<string, ReasoningEffort | undefined>();
const reasoningModel = (model: string) => /^(?:gpt-(?:[5-9]|[1-9]\d)|o[134](?:-|$))/i.test(model);
const incompatibleEffort = () => new Error('This model does not accept reasoning effort none, minimal, or low. Choose a model that supports low-effort responses.');

export const withMinimumReasoning = async <T>(
  config: { baseUrl: string; model: string },
  create: (reasoning: Reasoning | undefined) => PromiseLike<T>,
): Promise<T> => {
  const key = JSON.stringify([config.baseUrl.replace(/\/+$/, ''), config.model]);
  let effort = acceptedEfforts.has(key) ? acceptedEfforts.get(key) : 'none';
  const attempted = new Set<ReasoningEffort | undefined>();
  while (true) {
    attempted.add(effort);
    try {
      const response = await create(effort === undefined ? undefined : { effort });
      if (acceptedEfforts.size >= 64) acceptedEfforts.clear();
      acceptedEfforts.set(key, effort);
      return response;
    } catch (error) {
      const failure = error as { status?: number; param?: string; code?: string; message?: string } | null;
      const message = failure?.message ?? '';
      const reasoningError = failure?.param
        ? /^(reasoning(?:\.effort)?|reasoning_effort)$/.test(failure.param)
        : /reasoning(?:\.effort|_effort)?/i.test(message);
      // Only retry rejected settings, before generation starts. Never replay a failed answer.
      if (failure?.status !== 400 || !reasoningError ||
        (!/^unsupported_(value|parameter)$/.test(failure.code ?? '') && !/unsupported|not supported|does not support/i.test(message))) throw error;
      if (failure.code === 'unsupported_parameter' || /unsupported parameter/i.test(message)) {
        // Non-reasoning models have no effort setting.
        // Never omit it on a reasoning model: that could restore its medium default.
        if (reasoningModel(config.model)) throw incompatibleEffort();
        if (effort === undefined) throw error;
        effort = undefined;
        continue;
      }
      const supported = message.match(/supported values(?: are)?\s*:\s*([\s\S]*)/i)?.[1];
      const allowed = supported?.match(/\b(?:none|minimal|low|medium|high|xhigh)\b/g);
      const next = efforts.find((value) => !attempted.has(value) && (!allowed || allowed.includes(value)));
      if (!next) throw incompatibleEffort();
      effort = next;
    }
  }
};
