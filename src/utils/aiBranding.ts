/**
 * Maps internal backend AI model/provider identifiers to Sajjat Ai public branding.
 * Never exposes raw provider/model strings (e.g. "gemini-3.8-flash") in user-facing UI.
 * Real internal model/provider IDs remain available strictly inside the Admin Panel & server backend.
 */
export function formatPublicModelBrand(_modelId?: string | null): string {
  return "Sajjat Ai 3.8 Flash";
}

export function formatPublicProviderBrand(_providerId?: string | null): string {
  return "Powered by Sajjat Ai";
}

export const PUBLIC_AI_BRANDING = {
  modelDisplay: "Sajjat Ai 3.8 Flash",
  poweredBy: "Powered by Sajjat Ai",
  intelligence: "Sajjat Ai Intelligence",
  assistant: "Sajjat Ai Advanced Assistant",
  creator: "Sajjat Mia",
} as const;
