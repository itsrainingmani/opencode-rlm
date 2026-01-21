import type { ContextInput, LlmRouter, Message, RlmConfig } from "./types";

import { ReplEnv } from "./repl-env";
import { buildContextInfo } from "./context-info";
import { LlmError } from "./errors";
import { Logger } from "../utils/logger";
import {
  addExecutionResultToMessages,
  findCodeBlocks,
  findFinalAnswer,
  formatExecutionResult,
} from "../utils/parser";
import { buildSystemPrompt, DEFAULT_QUERY, nextActionPrompt } from "../utils/prompts";
import { parseModelString } from "../utils/model";
import { withRetry } from "../utils/retry";

const DEFAULT_CONFIG: RlmConfig = {
  maxIterations: 20,
  maxOutputLength: 100000,
  enableLogging: false,
  maxRetries: 2,
  retryDelayMs: 500,
  retryBackoffFactor: 2,
};

export class RlmRepl {
  private config: RlmConfig;
  private logger: Logger;

  constructor(private router: LlmRouter, config?: Partial<RlmConfig>) {
    this.config = { ...DEFAULT_CONFIG, ...config };
    this.logger = new Logger(this.config.enableLogging ?? false);
  }

  async completion(context: ContextInput, query: string = DEFAULT_QUERY): Promise<string> {
    const rootModel = parseModelString(this.config.rootModel) ?? undefined;
    const recursiveModel = parseModelString(this.config.recursiveModel) ?? undefined;
    const contextInfo = buildContextInfo(context);

    const messages: Message[] = buildSystemPrompt(contextInfo);
    this.logger.logQueryStart(query);

    const subCompletion = async (prompt: string) =>
      this.callWithRetry(() => this.router.completion(prompt, { model: recursiveModel }));

    const replEnv = new ReplEnv(
      {
        maxOutputLength: this.config.maxOutputLength,
        enableLogging: this.config.enableLogging ?? false,
      },
      subCompletion,
    );

    await replEnv.init(context, contextInfo);

    try {
      for (let iteration = 0; iteration < this.config.maxIterations; iteration += 1) {
        const response = await this.callWithRetry(() =>
          this.router.completion([...messages, nextActionPrompt(query, iteration, false)], {
            model: rootModel,
          }),
        );

        const codeBlocks = findCodeBlocks(response);
        this.logger.logModelResponse(response, codeBlocks.length > 0);

        if (codeBlocks.length > 0) {
          for (const code of codeBlocks) {
            const result = await replEnv.execute(code);
            const formatted = formatExecutionResult(result, this.config.maxOutputLength);
            this.logger.logToolExecution("REPL_EXECUTION", formatted);
            addExecutionResultToMessages(messages, code, formatted, this.config.maxOutputLength);
          }
        } else {
          messages.push({ role: "assistant", content: response });
        }

        const final = findFinalAnswer(response);
        if (final?.type == "FINAL") {
          this.logger.logFinalResponse(final.content);
          return final.content;
        }

        if (final?.type == "FINAL_VAR") {
          const variableName = sanitizeVariable(final.content);
          const value = await tryResolveVariable(replEnv, variableName, this.logger);
          if (value != null) {
            this.logger.logFinalResponse(value);
            return value;
          }
        }
      }

      messages.push(nextActionPrompt(query, this.config.maxIterations, true));
      const finalResponse = await this.callWithRetry(() =>
        this.router.completion(messages, { model: rootModel }),
      );
      const final = findFinalAnswer(finalResponse);
      if (final?.type == "FINAL") {
        this.logger.logFinalResponse(final.content);
        return final.content;
      }
      if (final?.type == "FINAL_VAR") {
        const variableName = sanitizeVariable(final.content);
        const value = await tryResolveVariable(replEnv, variableName, this.logger);
        if (value != null) {
          this.logger.logFinalResponse(value);
          return value;
        }
      }

      this.logger.logFinalResponse(finalResponse);
      return finalResponse;
    } finally {
      await replEnv.dispose();
    }
  }

  private async callWithRetry(task: () => Promise<string>): Promise<string> {
    try {
      return await withRetry(task, {
        retries: this.config.maxRetries ?? 0,
        delayMs: this.config.retryDelayMs ?? 0,
        backoffFactor: this.config.retryBackoffFactor ?? 1,
        onRetry: (error, attempt) => {
          this.logger.logToolExecution(
            "LLM_RETRY",
            `Attempt ${attempt}: ${error.message}`,
          );
        },
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      throw new LlmError(message);
    }
  }
}

const sanitizeVariable = (value: string) =>
  value.trim().replace(/^['"]+|['"]+$/g, "");

const tryResolveVariable = async (
  replEnv: ReplEnv,
  name: string,
  logger: Logger,
): Promise<string | null> => {
  try {
    return await replEnv.getVariable(name);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    logger.logToolExecution("FINAL_VAR", message);
    return null;
  }
};
