import { origin, resourceMetadata } from "@/pipeline/oauth";
import { jsonResponse, preflight } from "@/pipeline/oauth-http";

// Protected resource metadata (RFC 9728) for the pipeline's MCP endpoint:
// which server hands out its tokens (pipeline/oauth.ts).
export function GET(request: Request) {
  return jsonResponse(resourceMetadata(origin(request)));
}

export const OPTIONS = preflight;
