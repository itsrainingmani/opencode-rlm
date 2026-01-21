import type { Message, ReplResult } from "../core/types";

export type FinalAnswer = { type: "FINAL" | "FINAL_VAR"; content: string };

export const findCodeBlocks = (text: string): string[] => {
  const pattern = /```repl\s*\n([\s\S]*?)\n```/g;
  const results: string[] = [];

  for (const match of text.matchAll(pattern)) {
    if (match[1]) {
      results.push(match[1].trim());
    }
  }

  return results;
};

export const findFinalAnswer = (text: string): FinalAnswer | null => {
  const finalVarPattern = /^\s*FINAL_VAR\(([\s\S]*?)\)/m;
  const finalVarMatch = text.match(finalVarPattern);
  if (finalVarMatch) {
    return { type: "FINAL_VAR", content: finalVarMatch[1].trim() };
  }

  const finalPattern = /^\s*FINAL\(([\s\S]*?)\)/m;
  const finalMatch = text.match(finalPattern);
  if (finalMatch) {
    return { type: "FINAL", content: finalMatch[1].trim() };
  }

  return null;
};

export const addExecutionResultToMessages = (
  messages: Message[],
  code: string,
  result: string,
  maxCharacterLength: number,
): Message[] => {
  const trimmed = truncate(result, maxCharacterLength);
  const executionMessage: Message = {
    role: "user",
    content: `Code executed:\n\n\`\`\`js\n${code}\n\`\`\`\n\nREPL output:\n${trimmed}`,
  };

  messages.push(executionMessage);
  return messages;
};

export const formatExecutionResult = (
  result: ReplResult,
  maxLength: number,
): string => {
  const stdout = result.stdout ? `\n${result.stdout}` : "";
  const stderr = result.stderr ? `\n${result.stderr}` : "";
  const combined = [stdout, stderr].filter(Boolean).join("\n");
  if (!combined) {
    return "No output";
  }

  return truncate(combined, maxLength);
};

export const truncate = (value: string, maxLength: number): string => {
  if (value.length <= maxLength) {
    return value;
  }

  const marker = `\n...[TRUNCATED ${value.length - maxLength} chars]...\n`;
  const available = maxLength - marker.length;
  if (available <= 0) {
    return value.slice(0, maxLength);
  }

  const headLength = Math.max(0, Math.floor(available * 0.6));
  const tailLength = Math.max(0, available - headLength);
  const head = value.slice(0, headLength);
  const tail = tailLength > 0 ? value.slice(value.length - tailLength) : "";
  return `${head}${marker}${tail}`;
};
