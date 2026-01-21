import type { LlmModel } from "../core/types";

export const parseModelString = (value?: string): LlmModel | null => {
  if (!value) {
    return null;
  }

  const normalized = value.trim();
  if (!normalized) {
    return null;
  }

  if (normalized.includes("/")) {
    const [providerID, ...rest] = normalized.split("/");
    const modelID = rest.join("/");
    if (!providerID || !modelID) {
      return null;
    }
    return { providerID, modelID };
  }

  if (normalized.includes(":")) {
    const [providerID, modelID] = normalized.split(":");
    if (!providerID || !modelID) {
      return null;
    }
    return { providerID, modelID };
  }

  return null;
};
