import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { performance } from "node:perf_hooks";
import readline from "node:readline";
import vm from "node:vm";

const pending = new Map();
let contextData = null;
let vmContext = null;

const sendMessage = (message) => {
  process.stdout.write(`${JSON.stringify(message)}\n`);
};

const createConsole = (buffer) => ({
  log: (...args) => {
    buffer.stdout += `${args.map(stringify).join(" ")}\n`;
  },
  info: (...args) => {
    buffer.stdout += `${args.map(stringify).join(" ")}\n`;
  },
  warn: (...args) => {
    buffer.stderr += `${args.map(stringify).join(" ")}\n`;
  },
  error: (...args) => {
    buffer.stderr += `${args.map(stringify).join(" ")}\n`;
  },
});

const stringify = (value) => {
  if (typeof value == "string") {
    return value;
  }
  try {
    return JSON.stringify(value);
  } catch (error) {
    return String(value);
  }
};

const requestLlm = (prompt) => {
  const id = randomUUID();
  sendMessage({ type: "llm_request", id, prompt });
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
  });
};

const initialize = async (contextPath, contextType, contextInfo) => {
  const raw = await readFile(contextPath, "utf-8");
  contextData = contextType == "json" ? JSON.parse(raw) : raw;

  const metadata = contextInfo ?? buildContextInfo(contextData, contextType);

  const sandbox = {
    context: contextData,
    context_info: metadata,
    llm_query: async (prompt) => requestLlm(prompt),
    console: createConsole({ stdout: "", stderr: "" }),
    Array,
    Object,
    String,
    Number,
    Boolean,
    Math,
    Date,
    RegExp,
    Map,
    Set,
    Promise,
    JSON,
    BigInt,
    Buffer,
    TextDecoder,
    TextEncoder,
    URL,
    URLSearchParams,
  };

  vmContext = vm.createContext(sandbox);
};

const buildContextInfo = (data, contextType) => {
  if (contextType == "text") {
    return {
      type: "text",
      size: typeof data == "string" ? data.length : 0,
      lineCount: typeof data == "string" ? countLines(data) : 0,
    };
  }

  if (Array.isArray(data)) {
    return { type: "json", size: data.length, itemCount: data.length };
  }

  if (data && typeof data == "object") {
    const keys = Object.keys(data);
    return { type: "json", size: keys.length, keyCount: keys.length };
  }

  return { type: "unknown", size: 0 };
};

const countLines = (value) => {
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

const handleExecute = async (id, code) => {
  if (!vmContext) {
    sendMessage({
      type: "result",
      id,
      stdout: "",
      stderr: "REPL not initialized.",
      executionTime: 0,
    });
    return;
  }

  const buffer = { stdout: "", stderr: "" };
  vmContext.console = createConsole(buffer);
  const start = performance.now();

  try {
    const wrapped = `(async () => {\n${code}\n})()`;
    const script = new vm.Script(wrapped);
    const result = script.runInContext(vmContext);
    if (result && typeof result.then == "function") {
      await result;
    }
  } catch (error) {
    buffer.stderr += formatError(error);
  }

  const executionTime = (performance.now() - start) / 1000;
  sendMessage({
    type: "result",
    id,
    stdout: buffer.stdout,
    stderr: buffer.stderr,
    executionTime,
  });
};

const handleGetVariable = async (id, name) => {
  if (!vmContext) {
    sendMessage({ type: "get_var_result", id, error: "REPL not initialized." });
    return;
  }

  try {
    const script = new vm.Script(`typeof ${name} === "undefined" ? undefined : ${name}`);
    const value = script.runInContext(vmContext);
    sendMessage({ type: "get_var_result", id, value });
  } catch (error) {
    sendMessage({ type: "get_var_result", id, error: formatError(error) });
  }
};

const formatError = (error) => {
  if (error && typeof error == "object" && "stack" in error) {
    return String(error.stack);
  }
  return String(error ?? "Unknown error");
};

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
rl.on("line", async (line) => {
  if (!line.trim()) {
    return;
  }

  let message;
  try {
    message = JSON.parse(line);
  } catch (error) {
    sendMessage({ type: "error", error: "Invalid JSON message." });
    return;
  }

  if (message.type == "init") {
    await initialize(message.contextPath, message.contextType, message.contextInfo);
    sendMessage({ type: "ready", id: message.id });
    return;
  }

  if (message.type == "execute") {
    await handleExecute(message.id, message.code ?? "");
    return;
  }

  if (message.type == "get_var") {
    await handleGetVariable(message.id, message.name ?? "");
    return;
  }

  if (message.type == "llm_response") {
    const entry = pending.get(message.id);
    if (entry) {
      pending.delete(message.id);
      if (message.error) {
        entry.reject(new Error(message.error));
      } else {
        entry.resolve(message.result);
      }
    }
    return;
  }

  if (message.type == "shutdown") {
    process.exit(0);
  }

  if (message.type == "ping") {
    sendMessage({ type: "pong", id: message.id });
    return;
  }
});
