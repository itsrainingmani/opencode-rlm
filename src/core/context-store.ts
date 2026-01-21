import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import type { ContextInput } from "./types";

export type ContextDescriptor = {
  path: string;
  type: "json" | "text";
};

export class ContextStore {
  private baseDir: string | null = null;

  async init(): Promise<void> {
    if (this.baseDir) {
      return;
    }

    const prefix = path.join(tmpdir(), "rlm-repl-");
    this.baseDir = await mkdtemp(prefix);
  }

  async writeContext(context: ContextInput): Promise<ContextDescriptor> {
    if (!this.baseDir) {
      await this.init();
    }

    const { payload, type } = normalizeContext(context);
    const filename = type == "json" ? "context.json" : "context.txt";
    const filePath = path.join(this.baseDir as string, filename);

    const serialized =
      type == "json" ? JSON.stringify(payload, null, 2) : String(payload ?? "");

    await writeFile(filePath, serialized, "utf-8");

    return { path: filePath, type };
  }

  async cleanup(): Promise<void> {
    if (!this.baseDir) {
      return;
    }

    await rm(this.baseDir, { recursive: true, force: true });
    this.baseDir = null;
  }
}

const normalizeContext = (
  context: ContextInput,
): { payload: unknown; type: "json" | "text" } => {
  if (typeof context == "string") {
    return { payload: context, type: "text" };
  }

  if (Array.isArray(context)) {
    if (context.length > 0 && typeof context[0] == "object" && context[0] != null) {
      const first = context[0] as { content?: string };
      if ("content" in first) {
        return {
          payload: context.map((item) => {
            if (typeof item == "string") {
              return item;
            }
            if (item && typeof item == "object" && "content" in item) {
              return (item as { content?: string }).content ?? "";
            }
            return item;
          }),
          type: "json",
        };
      }
    }

    return { payload: context, type: "json" };
  }

  if (typeof context == "object") {
    return { payload: context, type: "json" };
  }

  return { payload: String(context ?? ""), type: "text" };
};
