import type { ContextInfo, ContextInput } from "./types";

export const buildContextInfo = (context: ContextInput): ContextInfo => {
  if (typeof context == "string") {
    return {
      type: "text",
      size: context.length,
      lineCount: countLines(context),
    };
  }

  if (Array.isArray(context)) {
    return {
      type: "json",
      size: context.length,
      itemCount: context.length,
    };
  }

  if (context && typeof context == "object") {
    const keys = Object.keys(context);
    return {
      type: "json",
      size: keys.length,
      keyCount: keys.length,
    };
  }

  return {
    type: "unknown",
    size: 0,
  };
};

const countLines = (value: string) => {
  if (!value) {
    return 0;
  }
  let count = 1;
  for (let i = 0; i < value.length; i += 1) {
    if (value[i] == "\n") {
      count += 1;
    }
  }
  return count;
};
