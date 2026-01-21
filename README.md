# OpenCode Recursive Language Models

This repository provides a TypeScript implementation of Recursive Language Models (RLMs)
designed to run as an OpenCode plugin. The RLM runtime uses a Bun subprocess with a
JavaScript REPL and recursive LLM calls, following the RLM paper's design principles.

## Quick Start

1. Install dependencies:

```bash
npm install
```

2. Start OpenCode from this repository:

```bash
opencode
```

OpenCode will auto-load `.opencode/opencode.json`, which registers the RLM plugin.

## Using the RLM Tools

### Query raw context

```
Use rlm_query with context:
<large context text>
And query:
"What are the key findings?"
```

### Query a file

```
Use rlm_analyze_file with filePath="path/to/file.md" and query="Summarize the key points"
```

### Optional tool parameters

- `maxIterations` (number)
- `maxOutputLength` (number)
- `rootModel` (string, provider/model)
- `recursiveModel` (string, provider/model)
- `enableLogging` (boolean)
- `maxRetries` (number)
- `retryDelayMs` (number)
- `retryBackoffFactor` (number)

## Using the RLM Agent

An RLM-focused agent is provided at `.opencode/agents/rlm.md`. In OpenCode, switch to it:

```
Use the rlm agent
```

Then ask long-context questions and the agent will prefer the RLM tools.

## Development

Build the TypeScript sources:

```bash
npm run build
```

## References

- Recursive Language Models (arXiv:2512.24601v1): https://arxiv.org/abs/2512.24601v1
- OpenCode docs: https://opencode.ai/docs
