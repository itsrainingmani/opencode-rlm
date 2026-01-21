export class Logger {
  constructor(private enabled = false) {}

  logQueryStart(query: string) {
    if (!this.enabled) {
      return;
    }
    console.log("\n=== RLM QUERY START ===");
    console.log(`Query: ${query}`);
  }

  logModelResponse(response: string, hasToolCalls: boolean) {
    if (!this.enabled) {
      return;
    }
    const display = response.length > 500 ? `${response.slice(0, 500)}...` : response;
    console.log("\n--- MODEL RESPONSE ---");
    console.log(display);
    console.log(hasToolCalls ? "Contains REPL code blocks" : "No REPL code blocks");
  }

  logToolExecution(tool: string, result: string) {
    if (!this.enabled) {
      return;
    }
    const display = result.length > 300 ? `${result.slice(0, 300)}...` : result;
    console.log(`\n--- TOOL EXECUTION (${tool}) ---`);
    console.log(display);
  }

  logFinalResponse(response: string) {
    if (!this.enabled) {
      return;
    }
    console.log("\n=== FINAL RESPONSE ===");
    console.log(response);
  }
}
