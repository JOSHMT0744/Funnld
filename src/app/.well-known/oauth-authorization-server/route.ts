import { origin, serverMetadata } from "@/pipeline/oauth";
import { jsonResponse, preflight } from "@/pipeline/oauth-http";

// Authorization server metadata (RFC 8414) for the pipeline (pipeline/oauth.ts).
export function GET(request: Request) {
  return jsonResponse(serverMetadata(origin(request)));
}

export const OPTIONS = preflight;
