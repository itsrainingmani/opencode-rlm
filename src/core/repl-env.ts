import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import readline from "node:readline";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { ContextStore, type ContextDescriptor } from "./context-store";
import type { ContextInput, ReplEnvOptions, ReplResult } from "./types";

type PendingRequest = {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
};

type LlmCallback = (prompt: string) => Promise<string>;

export class ReplEnv {
  private child: ReturnType<typeof spawn> | null = null;
  private pending = new Map<string, PendingRequest>();
  private store = new ContextStore();
  private initialized = false;
  private runnerPath: string;

  constructor(
    private options: ReplEnvOptions,
    private llmCallback: LlmCallback,
  ) {
    this.runnerPath = fileURLToPath(new URL("./repl-runner.js", import.meta.url));
  }

  async init(context: ContextInput): Promise<void> {
    const descriptor = await this.store.writeContext(context);
    await this.spawnRunner(descriptor);
    this.initialized = true;
  }

  async execute(code: string): Promise<ReplResult> {
    if (!this.child || !this.initialized) {
      throw new Error("REPL environment is not initialized.");
    }

    const response = await this.sendRequest("execute", { code });
    return response as ReplResult;
  }

  async getVariable(name: string): Promise<string> {
    if (!this.child || !this.initialized) {
      throw new Error("REPL environment is not initialized.");
    }

    const response = await this.sendRequest("get_var", { name });
    const { value, error } = response as { value?: unknown; error?: string };
    if (error) {
      throw new Error(error);
    }
    return value == null ? "" : String(value);
  }

  async dispose(): Promise<void> {
    if (this.child) {
      this.sendMessage({ type: "shutdown" });
      this.child.kill();
      this.child = null;
    }
    await this.store.cleanup();
    this.pending.clear();
    this.initialized = false;
  }

  private async spawnRunner(descriptor: ContextDescriptor): Promise<void> {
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
        entry.reject(new Error("REPL process exited unexpectedly."));
      }
      this.pending.clear();
    });

    await this.sendRequest("init", {
      contextPath: descriptor.path,
      contextType: descriptor.type,
    });
  }

  private handleMessage(line: string) {
    if (!line.trim()) {
      return;
    }

    let message: { type?: string; id?: string; prompt?: string; result?: string } | null = null;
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
      const result = await this.llmCallback(prompt);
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
          reject(new Error(`REPL request timed out: ${type}`));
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
