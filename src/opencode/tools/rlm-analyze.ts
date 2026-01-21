import { tool } from "@opencode-ai/plugin";

import { RlmRepl } from "../../core/rlm";
import { createOpenCodeRouter } from "../router";
import { buildRlmConfig, resolveDefaultModel } from "./helpers";

type OpenCodeClient = {
  session?: {
    prompt?: (args: unknown) => Promise<unknown>;
  };
};

export const createRlmAnalyzeTool = (client: OpenCodeClient) =>
  tool({
    description: "Analyze a large file using a Recursive Language Model.",
    args: {
      filePath: tool.schema.string().describe("Path to the file to analyze."),
      query: tool.schema.string().describe("Question about the file."),
      maxIterations: tool.schema.number().optional().describe("Max reasoning iterations."),
      maxOutputLength: tool.schema
        .number()
        .optional()
        .describe("Max characters returned per REPL execution."),
      rootModel: tool.schema
        .string()
        .optional()
        .describe("Model to use for the root RLM call (provider/model)."),
      recursiveModel: tool.schema
        .string()
        .optional()
        .describe("Model to use for recursive sub-calls (provider/model)."),
      enableLogging: tool.schema.boolean().optional().describe("Enable RLM logging."),
      maxRetries: tool.schema.number().optional().describe("Max retry attempts per LLM call."),
      retryDelayMs: tool.schema.number().optional().describe("Initial retry delay in ms."),
      retryBackoffFactor: tool.schema
        .number()
        .optional()
        .describe("Backoff factor applied to retry delay."),
    },
    async execute(args, ctx) {
      if (!ctx.sessionID) {
        throw new Error("Missing sessionID for OpenCode routing.");
      }

      const file = Bun.file(args.filePath);
      const context = await file.text();

      const defaultModel = resolveDefaultModel(ctx as Record<string, unknown>);
      const router = createOpenCodeRouter(client, ctx.sessionID, defaultModel);
      const rlm = new RlmRepl(router, buildRlmConfig(args));

      return rlm.completion(context, args.query);
    },
  });
