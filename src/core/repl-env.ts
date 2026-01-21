import { ContextStore } from "./context-store";
import type { ContextInfo, ContextInput, ReplEnvOptions, ReplResult } from "./types";
import { replPool } from "./repl-pool";
import type { ReplProcess } from "./repl-process";
import { ReplProcessError } from "./errors";

type LlmCallback = (prompt: string) => Promise<string>;

export class ReplEnv {
  private store = new ContextStore();
  private initialized = false;
  private process: ReplProcess | null = null;

  constructor(
    private options: ReplEnvOptions,
    private llmCallback: LlmCallback,
  ) {}

  async init(context: ContextInput, contextInfo?: ContextInfo): Promise<void> {
    const descriptor = await this.store.writeContext(context);
    this.process = await replPool.acquire(this.options, this.llmCallback);
    await this.process.init(descriptor, contextInfo);
    this.initialized = true;
  }

  async execute(code: string): Promise<ReplResult> {
    if (!this.process || !this.initialized) {
      throw new ReplProcessError("REPL environment is not initialized.");
    }

    return this.process.execute(code);
  }

  async getVariable(name: string): Promise<string> {
    if (!this.process || !this.initialized) {
      throw new ReplProcessError("REPL environment is not initialized.");
    }

    return this.process.getVariable(name);
  }

  async dispose(): Promise<void> {
    if (this.process) {
      replPool.release();
      this.process = null;
    }
    await this.store.cleanup();
    this.initialized = false;
  }
}
