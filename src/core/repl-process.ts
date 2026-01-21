import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import readline from "node:readline";
import path from "node:path";
import { fileURLToPath } from "node:url";

import type { ContextInfo, ReplEnvOptions, ReplResult } from "./types";
import type { ContextDescriptor } from "./context-store";
import { ReplProcessError, ReplTimeoutError } from "./errors";

type PendingRequest = {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
};

type LlmCallback = (prompt: string) => Promise<string>;

export class ReplProcess {
  private child: ReturnType<typeof spawn> | null = null;
  private pending = new Map<string, PendingRequest>();
  private runnerPath: string;
  private llmCallback: LlmCallback | null = null;
  private options: ReplEnvOptions;

  constructor(options: ReplEnvOptions) {
    this.options = options;
    this.runnerPath = fileURLToPath(new URL("./repl-runner.js", import.meta.url));
  }

  configure(options: ReplEnvOptions, llmCallback: LlmCallback) {
    this.options = options;
    this.llmCallback = llmCallback;
  }

  async init(descriptor: ContextDescriptor, contextInfo?: ContextInfo): Promise<void> {
    await this.ensureHealthy();
    await this.sendRequest("init", {
      contextPath: descriptor.path,
      contextType: descriptor.type,
      contextInfo,
    });
  }

  async execute(code: string): Promise<ReplResult> {
    const response = await this.sendRequest("execute", { code });
    return response as ReplResult;
  }

  async getVariable(name: string): Promise<string> {
    const response = await this.sendRequest("get_var", { name });
    const { value, error } = response as { value?: unknown; error?: string };
    if (error) {
      throw new ReplProcessError(error);
    }
    return value == null ? "" : String(value);
  }

  async ping(): Promise<void> {
    await this.sendRequest("ping", {});
  }

  async shutdown(): Promise<void> {
    if (this.child) {
      this.sendMessage({ type: "shutdown" });
      this.child.kill();
      this.child = null;
    }
    this.pending.clear();
  }

  private async ensureHealthy(): Promise<void> {
    if (!this.child) {
      await this.spawnRunner();
      return;
    }

    try {
      await this.ping();
    } catch (error) {
      await this.shutdown();
      await this.spawnRunner();
    }
  }

  private async spawnRunner(): Promise<void> {
    if (this.child) {
      return;
    }

    const runnerDir = path.dirname(this.runnerPath);
    this.child = spawn("bun", [this.runnerPath], {
      cwd: runnerDir,
      stdio: ["pipe", "pipe", "pipe"],
    });

    this.child.stderr?.on("data", (chunk) => {
      if (!this.options.enableLogging) {
        return;
      }
      console.warn(String(chunk));
    });

    const rl = readline.createInterface({
      input: this.child.stdout!,
      crlfDelay: Infinity,
    });
    rl.on("line", (line) => this.handleMessage(line));

    this.child.on("exit", () => {
      for (const entry of this.pending.values()) {
        entry.reject(new ReplProcessError("REPL process exited unexpectedly."));
      }
      this.pending.clear();
    });
  }

  private handleMessage(line: string) {
    if (!line.trim()) {
      return;
    }

    let message: { type?: string; id?: string; prompt?: string } | null = null;
    try {
      message = JSON.parse(line);
    } catch (error) {
      if (this.options.enableLogging) {
        console.warn("Failed to parse REPL message.");
      }
      return;
    }

    if (!message) {
      return;
    }

    if (message.type == "llm_request" && message.prompt && message.id) {
      this.handleLlmRequest(message.id, message.prompt);
      return;
    }

    if (message.id && this.pending.has(message.id)) {
      const entry = this.pending.get(message.id);
      this.pending.delete(message.id);
      entry?.resolve(message);
    }
  }

  private async handleLlmRequest(id: string, prompt: string) {
    try {
      const callback = this.llmCallback;
      if (!callback) {
        throw new ReplProcessError("LLM callback not configured.");
      }
      const result = await callback(prompt);
      this.sendMessage({ type: "llm_response", id, result });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.sendMessage({ type: "llm_response", id, error: message });
    }
  }

  private sendMessage(message: Record<string, unknown>) {
    if (!this.child?.stdin) {
      return;
    }
    this.child.stdin.write(`${JSON.stringify(message)}\n`);
  }

  private sendRequest(type: string, payload: Record<string, unknown>): Promise<unknown> {
    const id = randomUUID();
    const message = { type, id, ...payload };

    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        if (this.pending.has(id)) {
          this.pending.delete(id);
          reject(new ReplTimeoutError(`REPL request timed out: ${type}`));
        }
      }, 300_000);

      this.pending.set(id, {
        resolve: (value: unknown) => {
          clearTimeout(timeout);
          resolve(value);
        },
        reject: (error: Error) => {
          clearTimeout(timeout);
          reject(error);
        },
      });

      this.sendMessage(message);
    });
  }
}
