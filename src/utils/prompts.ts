import type { ContextInfo } from "../core/types";

export const DEFAULT_QUERY =
  "Please read through the context and answer any queries or respond to any instructions contained within it.";

export const REPL_SYSTEM_PROMPT = `You are tasked with answering a query with associated context. You can access, transform, and analyze this context interactively in a JavaScript REPL environment that can recursively query sub-LLMs. You will be queried iteratively until you provide a final answer.

The REPL environment is initialized with:
1. A \`context\` variable that contains extremely important information about your query. Inspect it carefully.
2. A \`context_info\` object with basic metadata (type, size, and counts where available).
3. An async \`llm_query(prompt)\` function that can query a sub-LLM.
4. The ability to use \`console.log()\` statements to view output.

You will only see truncated output from the REPL environment, so you should use the llm_query function on variables you want to analyze. Use variables as buffers to build up your final answer. Variables defined in the REPL persist across iterations.

When you want to execute JavaScript code, wrap it in triple backticks with the 'repl' language identifier. For example:
\`\`\`repl
const chunk = context.slice(0, 10000)
const answer = await llm_query(`What is the magic number? Here is the chunk: \${chunk}`)
console.log(answer)
\`\`\`

Remember to explicitly answer the original query in your final answer. When you are done, you MUST provide a final answer using one of these formats (not inside a code block):
1. FINAL(your final answer here)
2. FINAL_VAR(variableName)

Think step by step, plan, and execute your plan immediately in your response. Use the REPL environment and recursive LLM calls as much as possible.`;

export const buildSystemPrompt = (contextInfo?: ContextInfo) => {
  const suffix = contextInfo ? `\n\nContext info:\n${formatContextInfo(contextInfo)}` : "";
  return [{ role: "system", content: `${REPL_SYSTEM_PROMPT}${suffix}` }];
};

const USER_PROMPT =
  "Think step-by-step about how to use the REPL environment (which contains the context) to answer the original query: \"{query}\".\n\nContinue using the REPL environment, which has the `context` variable, and querying sub-LLMs by writing to ```repl``` blocks, and determine your answer. Your next action:";

export const nextActionPrompt = (
  query: string,
  iteration: number,
  finalAnswer = false,
) => {
  if (finalAnswer) {
    return {
      role: "user",
      content: "Based on all the information you have, provide a final answer to the user's query.",
    };
  }

  if (iteration == 0) {
    const safeguard =
      "You have not interacted with the REPL environment or seen your context yet. Your next action should be to look through it, not provide a final answer yet.\n\n";
    return { role: "user", content: safeguard + USER_PROMPT.replace("{query}", query) };
  }

  return {
    role: "user",
    content:
      "The history before is your previous interactions with the REPL environment. " +
      USER_PROMPT.replace("{query}", query),
  };
};

const formatContextInfo = (info: ContextInfo) => {
  const parts = [`type=${info.type}`];
  if (info.type == "text") {
    parts.push(`chars=${info.size}`);
  } else {
    parts.push(`size=${info.size}`);
  }
  if (info.lineCount != null) {
    parts.push(`lines=${info.lineCount}`);
  }
  if (info.itemCount != null) {
    parts.push(`items=${info.itemCount}`);
  }
  if (info.keyCount != null) {
    parts.push(`keys=${info.keyCount}`);
  }
  return parts.join(" ");
};
