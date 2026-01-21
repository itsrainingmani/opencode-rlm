import type { Plugin } from "@opencode-ai/plugin";

import { createRlmAnalyzeTool } from "./tools/rlm-analyze";
import { createRlmQueryTool } from "./tools/rlm-query";

export const RlmPlugin: Plugin = async ({ client }) => ({
  tool: {
    rlm_query: createRlmQueryTool(client),
    rlm_analyze_file: createRlmAnalyzeTool(client),
  },
});

export default RlmPlugin;
