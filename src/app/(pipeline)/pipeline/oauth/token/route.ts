import { exchange, OAuthError } from "@/pipeline/oauth";
import { jsonResponse, preflight } from "@/pipeline/oauth-http";

// The token endpoint (pipeline/oauth.ts): a code or refresh token in, tokens out.
export async function POST(request: Request) {
  const form = new URLSearchParams(await request.text());
  try {
    return jsonResponse(await exchange(form, request.headers.get("authorization")));
  } catch (e) {
    if (e instanceof OAuthError) return jsonResponse({ error: e.code, error_description: e.message }, e.status);
    throw e;
  }
}

export const OPTIONS = preflight;
