# OpenCode-RLM Specification

## Overview

This document specifies the TypeScript implementation of Recursive Language Models (RLMs)
as defined in https://arxiv.org/abs/2512.24601v1, designed as an OpenCode plugin.

---

## 1. Core Concept

### 1.1 What is an RLM?

A Recursive Language Model is an inference strategy where:

1. Context as Environment: long prompts are NOT fed directly into the LLM. Instead,
   they are loaded as a variable in an external REPL environment.
2. LLM-Driven Decomposition: the LLM writes code to peek, filter, chunk, and
   recursively query sub-LMs over the context. The system does NOT prescribe how
   to decompose. This emerges from the LLM's reasoning.
3. Same Interface as LLM: from the caller's perspective, rlm.completion(context, query)
   behaves like a standard LLM call but can handle arbitrarily long contexts.

### 1.2 Key Insight

"Long prompts should not be fed into the neural network directly but should instead
be treated as part of the environment that the LLM can symbolically interact with."

---

## 2. Architecture

### 2.1 Component Diagram

```
OpenCode
  RLM Plugin (tools)
    -> RlmRepl (orchestrates iteration loop, manages messages, detects FINAL)
      -> ReplEnv (acquires pooled subprocess, IPC protocol, routes llm_query)
        -> ReplProcessPool (reuses a Bun subprocess)
          -> repl-runner.js (Bun subprocess, vm sandbox, context + llm_query)
```

### 2.2 Data Flow

```
1. User calls rlm_query(context, query)
2. Context written to temp file
3. Subprocess spawned, loads context into VM
4. Root LLM receives system prompt + query
5. Loop:
   a. Root LLM generates response
   b. If contains ```repl``` blocks -> execute in subprocess
   c. If contains FINAL() -> return answer
   d. If contains FINAL_VAR(x) -> resolve variable, return
   e. Append results to messages, continue
6. After max iterations, force final answer
7. Cleanup subprocess and temp files
```

---

## 3. Module Specifications

### 3.1 Core Types (src/core/types.ts)

```typescript
interface RlmConfig {
  maxIterations: number;      // Default: 20
  maxOutputLength: number;    // Default: 100000 chars
  rootModel?: string;         // e.g., "openai/gpt-4"
  recursiveModel?: string;    // e.g., "openai/gpt-4o-mini"
  enableLogging?: boolean;    // Default: false
  maxRetries?: number;
  retryDelayMs?: number;
  retryBackoffFactor?: number;
}

interface ReplResult {
  stdout: string;
  stderr: string;
  executionTime: number;
}

interface LlmRouter {
  completion(messages: Message[] | string, options?: LlmRequestOptions): Promise<string>;
}

type ContextInput = string | object | Array<...>;
```

### 3.2 RlmRepl (src/core/rlm.ts)

Responsibilities:
- Initialize REPL environment with context
- Run iteration loop up to maxIterations
- Parse LLM responses for code blocks and final answers
- Manage message history
- Cleanup on completion

Key Behavior:
- Does NOT modify or summarize context
- Does NOT enforce token budgets
- Does NOT prescribe chunking strategies
- ONLY provides environment and observes LLM decisions

### 3.3 ReplEnv (src/core/repl-env.ts)

Responsibilities:
- Acquire and manage pooled Bun subprocess
- Serialize context to temp file
- Execute code blocks via IPC
- Route llm_query() calls back to parent
- Handle subprocess lifecycle

IPC Protocol (JSONL over stdin/stdout):

| Message Type | Direction | Purpose |
|--------------|-----------|---------|
| init | Parent -> Child | Load context from file |
| ready | Child -> Parent | Confirm initialization |
| execute | Parent -> Child | Run code block |
| result | Child -> Parent | Return stdout/stderr |
| llm_request | Child -> Parent | Sub-LM query |
| llm_response | Parent -> Child | Sub-LM result |
| get_var | Parent -> Child | Resolve FINAL_VAR |
| get_var_result | Child -> Parent | Variable value |
| ping | Parent -> Child | Health check |
| pong | Child -> Parent | Health check response |
| shutdown | Parent -> Child | Terminate process |

### 3.4 repl-runner.js (src/core/repl-runner.js)

Sandbox Environment:

```javascript
{
  context: <loaded from file>,
  context_info: <metadata object>,
  llm_query: async (prompt) => <IPC to parent>,
  console: { log, info, warn, error },
  // Safe JS builtins: Array, Object, String, Math, Date, RegExp,
  //                   Map, Set, Promise, JSON, Buffer, URL, etc.
}
```

Security:
- Uses vm.createContext() for isolation
- No file system access from sandbox
- No network access from sandbox
- No eval, exec, require in sandbox

### 3.5 ContextStore (src/core/context-store.ts)

Responsibilities:
- Create temp directory per session
- Serialize context (JSON or text)
- Cleanup on dispose

Context Normalization:
- String -> write as text file
- Object/Array -> write as JSON file
- Message array with content -> extract content strings

---

## 4. Prompt Design

### 4.1 System Prompt

The system prompt:
1. Explains the REPL environment exists
2. Documents available variables/functions (context, context_info, llm_query, console.log)
3. Shows syntax for code blocks (```repl)
4. Explains FINAL() and FINAL_VAR() for answers
5. Encourages step-by-step exploration

Critically, it does NOT:
- Prescribe chunking strategies
- Suggest specific patterns (grep, summarize, etc.)
- Reveal context structure or content

### 4.2 Iteration Prompts

- Iteration 0: remind the LLM to explore before answering
- Iteration N: reference previous interactions
- Final: request conclusive answer

---

## 5. OpenCode Integration

### 5.1 Plugin Registration

Location: .opencode/plugins/rlm-plugin.ts

Exports:
- rlm_query tool: query arbitrary context string
- rlm_analyze_file tool: query file contents

### 5.2 Tool Schemas

rlm_query:

```typescript
{
  context: string,        // Required: The context to analyze
  query: string,          // Required: The question
  maxIterations?: number,
  maxOutputLength?: number,
  rootModel?: string,
  recursiveModel?: string,
  enableLogging?: boolean,
  maxRetries?: number,
  retryDelayMs?: number,
  retryBackoffFactor?: number
}
```

rlm_analyze_file:

```typescript
{
  filePath: string,       // Required: Path to file
  query: string,          // Required: The question
  // ... same optional params
}
```

### 5.3 LLM Routing

All LLM calls route through OpenCode's session prompt API:
- Inherits model configuration from OpenCode session
- Can override via rootModel/recursiveModel params
- No direct API keys needed in RLM

---

## 6. Design Principles

### 6.1 LLM Autonomy (from paper)

"RLMs are designed based on the principle that fundamentally, LMs should decide
how to break down a problem to be digestible for an LM."

Implications:
- No auto-summarization of context or history
- No prescribed chunking patterns
- No token budget enforcement
- No dynamic prompt modification based on context type

### 6.2 Minimal Scaffolding

The implementation provides:
- Environment (REPL with context variable)
- Tools (llm_query, console.log)
- Termination (FINAL, FINAL_VAR, max iterations)

The implementation does NOT provide:
- Retrieval tools (BM25, embeddings)
- Summarization tools
- Structured decomposition frameworks

### 6.3 Emergent Behavior

The following patterns should emerge from LLM reasoning, not be built-in:
- Peeking at context structure
- Grepping/filtering with regex
- Chunking and mapping over pieces
- Summarizing sections
- Recursive sub-queries

---

## 7. File Structure

```
opencode-rlm/
  src/
    core/
      types.ts
      errors.ts
      context-info.ts
      rlm.ts
      repl-env.ts
      repl-process.ts
      repl-pool.ts
      repl-runner.js
      context-store.ts
    utils/
      prompts.ts
      parser.ts
      logger.ts
      model.ts
      retry.ts
    opencode/
      plugin.ts
      router.ts
      tools/
        helpers.ts
        rlm-query.ts
        rlm-analyze.ts
    index.ts
  .opencode/
    plugins/
      rlm-plugin.ts
    agents/
      rlm.md
    opencode.json
  package.json
  tsconfig.json
  tasks.md
  spec.md
```

---

## 8. Implemented RLM-Aligned Optimizations

Implemented:
- Context metadata in system prompt
- Head + tail truncation
- Retry logic with exponential backoff
- Subprocess pooling
- Health checks for subprocess
- Error classification
- Expose context_info object for observability

Not Implementing (Violates RLM Philosophy):
- Auto message compaction
- Dynamic prompts by context type
- Streaming context API
- Batch sub-call API
- Token budget enforcement

---

## 9. References

- Recursive Language Models (arXiv:2512.24601v1): https://arxiv.org/abs/2512.24601v1
- Minimal Python Implementation: https://github.com/alexzhang13/rlm-minimal
- OpenCode Documentation: https://opencode.ai/docs
