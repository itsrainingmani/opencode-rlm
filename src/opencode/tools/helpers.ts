import type { LlmModel, RlmConfig } from "../../core/types";
import { parseModelString } from "../../utils/model";

export type RlmToolArgs = {
  maxIterations?: number;
  maxOutputLength?: number;
  rootModel?: string;
  recursiveModel?: string;
  enableLogging?: boolean;
  maxRetries?: number;
  retryDelayMs?: number;
  retryBackoffFactor?: number;
};

export const buildRlmConfig = (args: RlmToolArgs): RlmConfig => ({
  maxIterations: args.maxIterations ?? 20,
  maxOutputLength: args.maxOutputLength ?? 100000,
  rootModel: args.rootModel,
  recursiveModel: args.recursiveModel,
  enableLogging: args.enableLogging ?? false,
  maxRetries: args.maxRetries,
  retryDelayMs: args.retryDelayMs,
  retryBackoffFactor: args.retryBackoffFactor,
});

export const resolveDefaultModel = (ctx: Record<string, unknown>): LlmModel | undefined => {
  const agent = ctx.agent as { model?: unknown } | undefined;
  const model = agent?.model;

  if (typeof model == "string") {
    return parseModelString(model) ?? undefined;
  }

  if (model && typeof model == "object") {
    const candidate = model as { providerID?: string; modelID?: string };
    if (candidate.providerID && candidate.modelID) {
      return { providerID: candidate.providerID, modelID: candidate.modelID };
    }
  }

  return undefined;
};
