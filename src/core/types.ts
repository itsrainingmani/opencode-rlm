export type Role = "system" | "user" | "assistant";

export interface Message {
  role: Role;
  content: string;
}

export interface RlmConfig {
  maxIterations: number;
  maxOutputLength: number;
  rootModel?: string;
  recursiveModel?: string;
  enableLogging?: boolean;
}

export interface ReplResult {
  stdout: string;
  stderr: string;
  executionTime: number;
}

export interface LlmModel {
  providerID: string;
  modelID: string;
}

export interface LlmRequestOptions {
  model?: LlmModel;
}

export interface LlmRouter {
  completion(messages: Message[] | string, options?: LlmRequestOptions): Promise<string>;
}

export interface RlmClient {
  completion(context: ContextInput, query: string): Promise<string>;
}

export type ContextInput =
  | string
  | Record<string, unknown>
  | Array<string | Record<string, unknown> | { content?: string }>;

export interface ReplEnvOptions {
  maxOutputLength: number;
  enableLogging: boolean;
}
