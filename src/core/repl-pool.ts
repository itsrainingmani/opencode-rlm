import type { ReplEnvOptions } from "./types";
import { ReplProcess } from "./repl-process";

type LlmCallback = (prompt: string) => Promise<string>;

class ReplPool {
  private process: ReplProcess | null = null;
  private inUse = false;
  private queue: Array<() => void> = [];

  async acquire(options: ReplEnvOptions, llmCallback: LlmCallback): Promise<ReplProcess> {
    await this.lock();

    if (!this.process) {
      this.process = new ReplProcess(options);
    }

    this.process.configure(options, llmCallback);
    return this.process;
  }

  release() {
    this.inUse = false;
    const next = this.queue.shift();
    if (next) {
      this.inUse = true;
      next();
    }
  }

  async shutdown(): Promise<void> {
    if (this.process) {
      await this.process.shutdown();
      this.process = null;
    }
    this.queue = [];
    this.inUse = false;
  }

  private async lock() {
    if (!this.inUse) {
      this.inUse = true;
      return;
    }

    await new Promise<void>((resolve) => {
      this.queue.push(resolve);
    });
  }
}

export const replPool = new ReplPool();
