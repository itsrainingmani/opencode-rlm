import type { LlmModel, LlmRouter, Message } from "../core/types";

type OpenCodeClient = {
  session?: {
    prompt?: (args: unknown) => Promise<unknown>;
  };
};

type PromptArgs = {
  path: { id: string };
  body: {
    model?: LlmModel;
    parts: Array<{ type: "text"; text: string }>;
  };
};

export const createOpenCodeRouter = (
  client: OpenCodeClient,
  sessionID: string,
  defaultModel?: LlmModel,
): LlmRouter => ({
  completion: async (messages, options) => {
    if (!client.session?.prompt) {
      throw new Error("OpenCode client does not support session.prompt().");
    }

    const prompt = Array.isArray(messages) ? formatMessages(messages) : messages;
    const model = options?.model ?? defaultModel;

    const args: PromptArgs = {
      path: { id: sessionID },
      body: {
        parts: [{ type: "text", text: prompt }],
      },
    };

    if (model) {
      args.body.model = model;
    }

    const response = await client.session.prompt(args);
    return extractText(response);
  },
});

const formatMessages = (messages: Message[]): string =>
  messages
    .map((message) => `${message.role.toUpperCase()}: ${message.content}`)
    .join("\n\n");

const extractText = (response: unknown): string => {
  if (typeof response == "string") {
    return response;
  }

  if (!response || typeof response != "object") {
    return "";
  }

  const anyResponse = response as Record<string, unknown>;
  const message = (anyResponse.message ?? anyResponse) as Record<string, unknown>;
  const parts = (message.parts ?? anyResponse.parts) as Array<Record<string, unknown>> | undefined;

  if (Array.isArray(parts)) {
    return parts
      .map((part) => (typeof part.text == "string" ? part.text : ""))
      .join("");
  }

  if (typeof message.content == "string") {
    return message.content;
  }

  if (typeof anyResponse.content == "string") {
    return anyResponse.content as string;
  }

  return "";
};
