import { OAuthError, register } from "@/pipeline/oauth";
import { jsonResponse, preflight } from "@/pipeline/oauth-http";

// Dynamic client registration (pipeline/oauth.ts). Registering grants
// nothing: a client still needs the owner to approve it.
export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: "invalid_client_metadata", error_description: "Send JSON." }, 400);
  }
  if (!body || typeof body !== "object") return jsonResponse({ error: "invalid_client_metadata" }, 400);
  try {
    return jsonResponse(await register(body as Record<string, unknown>), 201);
  } catch (e) {
    if (e instanceof OAuthError) return jsonResponse({ error: e.code, error_description: e.message }, e.status);
    throw e;
  }
}

export const OPTIONS = preflight;
